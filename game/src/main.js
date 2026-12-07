// Ember Cup — the match itself: state machine, input, kick-offs, goals.
// One file, one job: it wires config, physics, AI, sound and rendering
// into a match you can start, play, win, lose and restart.

import { PITCH, MATCH, TEAMS, FORMATION, PLAYER, BALL } from './config.js';
import {
  makeBall, makePlayer, stepPlayer, stepBall,
  collidePlayerBall, separatePlayers, pitchBounds,
} from './physics.js';
import { decideAI, ballOwner, nearestToBall, aimAtGoal, bestPassTarget } from './ai.js';
import { SoundBank } from './audio.js';
import { Renderer } from './render.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');           // title | play | goal | end (screenshots)
const AUTO = params.get('auto') === '1';   // both teams AI-driven (demo / tests)
const SELFTEST = params.get('selftest') === '1';

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.sounds = new SoundBank();
    this.time = 0;
    this.phase = 'title';
    this.prevPhase = 'play';
    this.countdown = MATCH.kickoffCountdownSec;
    this.clock = MATCH.durationSec;
    this.overtime = false;
    this.score = { home: 0, away: 0 };
    this.goalBanner = 0;
    this.lastGoalText = '';
    this.resultText = '';
    this.shake = 0;
    this.excitement = 0;
    this.charge = 0;
    this.charging = false;
    this.stats = { shotsHome: 0, shotsAway: 0, passesHome: 0, passesAway: 0, possHome: 0, possAway: 0 };
    this.keys = {};
    this.mouse = { x: 0, y: 0, clicked: false };
    this.controlled = null;
    this.switchTimer = 0;
    this.kickoffTeam = 'home';
    this.buildTeams();
    this.resetPositions('home');
    this.ball = makeBall(PITCH.width / 2, PITCH.height / 2);
    window.__ember = this; // playtest hook: headless runs read this
    this._bindInput();
    this._applyShotParam();
  }

  buildTeams() {
    this.players = [];
    for (const [teamKey, team] of Object.entries(TEAMS)) {
      FORMATION.forEach((slot, i) => {
        const p = makePlayer(teamKey, slot, 0, 0);
        p.slot = i;
        this.players.push(p);
      });
    }
  }

  resetPositions(kickoffTeam) {
    const b = pitchBounds();
    for (const p of this.players) {
      const slot = FORMATION[p.slot];
      const fx = b.left + (b.right - b.left) * slot.x;
      const fy = b.top + (b.bottom - b.top) * slot.y;
      // Away mirrors home across the halfway line.
      p.x = p.team === 'home' ? fx : b.right - (fx - b.left);
      p.y = fy;
      p.vx = 0; p.vy = 0;
      p.stamina = PLAYER.staminaMax;
      p.controlled = false;
    }
    // Kick-off: the kicking team's forwards stand beside the ball.
    const kickers = this.players.filter((p) => p.team === kickoffTeam && p.role !== 'keeper');
    const fwd = kickers.reduce((a, q) => (Math.abs(q.x - PITCH.width / 2) < Math.abs(a.x - PITCH.width / 2) ? q : a), kickers[0]);
    fwd.x = PITCH.width / 2 + (kickoffTeam === 'home' ? -22 : 22);
    fwd.y = PITCH.height / 2;
    const mate = kickers.find((q) => q !== fwd);
    if (mate) { mate.x = PITCH.width / 2 + (kickoffTeam === 'home' ? -22 : 22); mate.y = PITCH.height / 2 + 26; }
    this.ball = makeBall(PITCH.width / 2, PITCH.height / 2);
    this.controlled = null;
    this.charge = 0;
    this.charging = false;
  }

  _bindInput() {
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.sounds.unlock();
      if (e.repeat) return;
      this.keys[e.key.toLowerCase()] = true;
      if (e.key === 'm' || e.key === 'M') this.sounds.toggleMute();
      if (e.key === 'p' || e.key === 'P') this.togglePause();
      if (e.key === 'r' || e.key === 'R') {
        if (this.phase === 'fulltime') this.startMatch();
      }
      if (e.key === 'Enter') {
        if (this.phase === 'title') this.startMatch();
        else if (this.phase === 'fulltime') this.startMatch();
      }
      if (e.key === ' ') this.charging = true;
      if (e.key === 'x' || e.key === 'X') this.tryPass();
    });
    addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
      if (e.key === ' ') {
        if (this.charging) this.releaseShot();
        this.charging = false;
        this.charge = 0;
      }
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      this.sounds.unlock();
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * PITCH.width;
      this.mouse.y = ((e.clientY - rect.top) / rect.height) * PITCH.height;
      if (this.phase === 'title') { this.startMatch(); return; }
      if (this.phase === 'fulltime') { this.startMatch(); return; }
      if (this.phase === 'play') this.mouseShoot();
    });
  }

  togglePause() {
    if (this.phase === 'play') { this.prevPhase = 'play'; this.phase = 'paused'; }
    else if (this.phase === 'paused') { this.phase = this.prevPhase; }
  }

  startMatch() {
    this.score = { home: 0, away: 0 };
    this.clock = MATCH.durationSec;
    this.overtime = false;
    this.stats = { shotsHome: 0, shotsAway: 0, passesHome: 0, passesAway: 0, possHome: 0, possAway: 0 };
    this.kickoffTeam = 'home';
    this.resetPositions('home');
    this.phase = 'countdown';
    this.countdown = MATCH.kickoffCountdownSec;
    this.sounds.click();
  }

  kickoff(team) {
    this.kickoffTeam = team;
    this.resetPositions(team);
    this.phase = 'countdown';
    this.countdown = MATCH.kickoffCountdownSec;
  }

  // ---- shooting and passing ----

  _controlledNearBall() {
    return this.controlled && Math.hypot(this.controlled.x - this.ball.x, this.controlled.y - this.ball.y) < PLAYER.kickReach + 8;
  }

  releaseShot() {
    if (this.phase !== 'play' || !this._controlledNearBall()) return;
    this.shoot(this.controlled, this.charge);
    this.charge = 0;
  }

  mouseShoot() {
    if (!this._controlledNearBall()) return;
    const p = this.controlled;
    const dx = this.mouse.x - this.ball.x;
    const dy = this.mouse.y - this.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const power = Math.min(1, 0.35 + d / 700);
    this.shootAt(p, dx / d, dy / d, power);
  }

  tryPass() {
    if (this.phase !== 'play' || !this._controlledNearBall()) return;
    const me = this.controlled;
    const mates = this.players.filter((q) => q.team === me.team);
    const foes = this.players.filter((q) => q.team !== me.team);
    const target = bestPassTarget(me, mates, this.ball, foes);
    if (!target) return;
    this.passTo(me, target);
  }

  shoot(p, power) {
    const keeper = this.players.find((q) => q.team !== p.team && q.role === 'keeper');
    const aim = aimAtGoal(p, this.ball, keeper);
    const dx = aim.x - this.ball.x;
    const dy = aim.y - this.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    this.shootAt(p, dx / d, dy / d, power);
  }

  shootAt(p, nx, ny, power) {
    if (p.kickCooldown > 0) return;
    p.kickCooldown = 0.25;
    const speed = BALL.minShotSpeed + (BALL.shotSpeed - BALL.minShotSpeed) * power;
    this.ball.vx = nx * speed;
    this.ball.vy = ny * speed;
    // A hard shot climbs: the harder the strike, the higher it flies.
    this.ball.vz = power > 0.5 ? 260 * (power - 0.5) * 2 : 0;
    this.ball.lastTouch = p.team;
    if (power >= 0.45) {
      if (p.team === 'home') this.stats.shotsHome++;
      else this.stats.shotsAway++;
    }
    this.sounds.kick(power);
  }

  passTo(p, target) {
    if (p.kickCooldown > 0) return;
    p.kickCooldown = 0.3;
    // Lead the runner: aim where they will be, not where they stand.
    const lead = 0.25;
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    const dx = tx - this.ball.x;
    const dy = ty - this.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    this.ball.vx = (dx / d) * BALL.passSpeed;
    this.ball.vy = (dy / d) * BALL.passSpeed;
    this.ball.vz = 0;
    this.ball.lastTouch = p.team;
    if (p.team === 'home') this.stats.passesHome++;
    else this.stats.passesAway++;
    this.sounds.pass();
  }

  // ---- the loop ----

  _pickControlled() {
    const mates = this.players.filter((p) => p.team === 'home' && p.role !== 'keeper');
    const { player } = nearestToBall(mates, this.ball);
    if (player !== this.controlled) {
      if (this.controlled) this.controlled.controlled = false;
      this.controlled = player;
      if (player) player.controlled = true;
    }
  }

  _humanMove() {
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k['a'] || k['arrowleft']) x -= 1;
    if (k['d'] || k['arrowright']) x += 1;
    if (k['w'] || k['arrowup']) y -= 1;
    if (k['s'] || k['arrowdown']) y += 1;
    const sprint = !!(k['shift']);
    return { x, y, sprint };
  }

  step(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 14);
    this.excitement = Math.max(0, this.excitement - dt * 0.25);
    this.renderer.stepParticles(dt);
    if (this.goalBanner > 0) this.goalBanner -= dt;

    if (this.phase === 'countdown') {
      const prev = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (Math.ceil(this.countdown) !== prev && this.countdown > 0) this.sounds.tick();
      if (this.countdown <= 0) {
        this.phase = 'play';
        this.sounds.whistle(1);
      }
      return;
    }
    if (this.phase !== 'play') return;

    // Clock: regulation counts down; overtime waits for the golden goal.
    if (!this.overtime) {
      this.clock -= dt;
      if (this.clock <= 0) {
        this.clock = 0;
        if (this.score.home === this.score.away) {
          this.overtime = true;
          this.excitement = 1;
        } else {
          this.endMatch();
          return;
        }
      }
    }

    // Possession: whoever touched it last owns the clock.
    if (this.ball.lastTouch === 'home') this.stats.possHome += dt;
    else if (this.ball.lastTouch === 'away') this.stats.possAway += dt;

    this.switchTimer -= dt;
    if (this.switchTimer <= 0) {
      this._pickControlled();
      this.switchTimer = 0.25;
    }

    // Shot charge builds while Space is held near the ball.
    if (this.charging && this._controlledNearBall()) {
      this.charge = Math.min(1, this.charge + dt / 0.8);
    } else if (this.charging) {
      this.charge = 0;
    }

    const world = { players: this.players, ball: this.ball };
    for (const p of this.players) {
      let mv;
      const isHuman = p === this.controlled && !AUTO;
      if (isHuman) {
        mv = this._humanMove();
      } else {
        const d = decideAI(p, world);
        mv = { x: d.mx, y: d.my, sprint: d.sprint };
        if (d.action && Math.hypot(p.x - this.ball.x, p.y - this.ball.y) < PLAYER.kickReach + 8 && p.kickCooldown <= 0) {
          if (d.action.type === 'pass') this.passTo(p, d.action.target);
          else this.shoot(p, d.action.power);
        }
      }
      stepPlayer(p, dt, mv.x, mv.y, mv.sprint);
      collidePlayerBall(p, this.ball);
    }
    // Keep the pack apart.
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        separatePlayers(this.players[i], this.players[j]);
      }
    }
    stepBall(this.ball, dt, () => this.sounds.post());

    // Near either goal, the crowd leans in.
    const nearGoal = Math.min(Math.abs(this.ball.x - pitchBounds().left), Math.abs(this.ball.x - pitchBounds().right));
    if (nearGoal < 150) this.excitement = Math.max(this.excitement, 0.55);

    this._checkGoal();
  }

  _checkGoal() {
    const b = pitchBounds();
    const cy = PITCH.height / 2;
    const inMouth = Math.abs(this.ball.y - cy) < PITCH.goalHalf;
    if (!inMouth) return;
    if (this.ball.x < b.left - 2) this._goal('away');
    else if (this.ball.x > b.right + 2) this._goal('home');
  }

  _goal(team) {
    this.score[team]++;
    const name = TEAMS[team].name;
    this.lastGoalText = `${name} ${this.score.home} — ${this.score.away} · ${fmtMini(this.clock)}`;
    this.goalBanner = MATCH.goalCelebrationSec;
    this.excitement = 1;
    this.shake = 9;
    const b = pitchBounds();
    const gx = team === 'home' ? b.right : b.left;
    this.renderer.burst(gx, PITCH.height / 2, [TEAMS[team].shirt, '#ffd94d', '#ffffff', '#e8b64c'], 110, 380);
    this.sounds.cheer(true);
    this.sounds.whistle(1);
    if (this.overtime) {
      // Golden goal: the next goal ends the match on the spot.
      this.endMatch();
      return;
    }
    this.phase = 'goal';
    setTimeout(() => {
      if (this.phase === 'goal') this.kickoff(team === 'home' ? 'away' : 'home');
    }, MATCH.goalCelebrationSec * 1000);
  }

  endMatch() {
    this.phase = 'fulltime';
    this.goalBanner = 0;
    const { home, away } = this.score;
    this.resultText = home > away ? 'EMBER FC WIN THE CUP!' : away > home ? 'TIDE UNITED WIN THE CUP!' : 'DEAD LEVEL — SHARED GLORY';
    const total = this.stats.possHome + this.stats.possAway || 1;
    this.stats.possHome = Math.round((this.stats.possHome / total) * 100);
    this.stats.possAway = 100 - this.stats.possHome;
    this.sounds.whistle(3);
    this.sounds.cheer(home !== away);
  }

  frame(now) {
    const dt = Math.min(0.05, (now - this._last) / 1000 || 0.016);
    this._last = now;
    this.step(dt);
    this.renderer.draw(this);
    if (SELFTEST) {
      document.title = JSON.stringify({
        phase: this.phase, score: this.score,
        clock: Math.round(this.clock), ball: { x: Math.round(this.ball.x), y: Math.round(this.ball.y) },
        players: this.players.length, time: Math.round(this.time),
      });
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  // Screenshot staging: put the game in a photogenic state on load.
  _applyShotParam() {
    if (!SHOT) return;
    if (SHOT === 'title') { this.phase = 'title'; return; }
    if (SHOT === 'play') {
      this.phase = 'play';
      this.score = { home: 1, away: 0 };
      this.clock = 72;
      this._stagePlay();
      return;
    }
    if (SHOT === 'goal') {
      this.phase = 'play';
      this.score = { home: 0, away: 0 };
      this.clock = 64;
      this._stagePlay();
      this._goal('home');
      // Keep the banner up for the screenshot instead of kicking off.
      this.phase = 'play';
      this.goalBanner = MATCH.goalCelebrationSec;
      return;
    }
    if (SHOT === 'end') {
      this.phase = 'fulltime';
      this.score = { home: 2, away: 1 };
      this.clock = 0;
      this.stats = { shotsHome: 9, shotsAway: 6, passesHome: 41, passesAway: 33, possHome: 57, possAway: 43 };
      this.resultText = 'EMBER FC WIN THE CUP!';
      this._stagePlay();
    }
  }

  // A lively mid-match tableau: ball at a forward's feet, both teams set.
  _stagePlay() {
    this.resetPositions('home');
    const fwd = this.players.find((p) => p.team === 'home' && p.role === 'forward');
    fwd.x = PITCH.width / 2 + 90;
    fwd.y = PITCH.height / 2 - 30;
    this.ball.x = fwd.x + 20;
    this.ball.y = fwd.y + 6;
    this.ball.vx = 120;
    this.ball.vy = 40;
    const foe = this.players.find((p) => p.team === 'away' && p.role === 'midfield');
    foe.x = fwd.x + 70;
    foe.y = fwd.y + 40;
    this._pickControlled();
  }
}

function fmtMini(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
requestAnimationFrame((t) => game.frame(t));
