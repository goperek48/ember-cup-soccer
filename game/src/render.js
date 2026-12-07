// Ember Cup — everything the eye sees, drawn on one canvas.
// One file, one job: the night pitch, the crowd, the players, the ball,
// the scoreboard and every screen. No game logic lives here.

import { PITCH, TEAMS, PLAYER, BALL, MATCH } from './config.js';
import { pitchBounds } from './physics.js';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.crowd = [];
    // A fixed crowd: same faces every frame, seeded once.
    let seed = 1234567;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 340; i++) {
      const top = rnd() < 0.5;
      this.crowd.push({
        x: 20 + rnd() * (PITCH.width - 40),
        y: top ? 8 + rnd() * 52 : PITCH.height - 34 + rnd() * 26,
        c: ['#f5d76e', '#e67e22', '#ecf0f1', '#9b59b6', '#1abc9c', '#e74c3c'][Math.floor(rnd() * 6)],
        ph: rnd() * Math.PI * 2,
        amp: 1 + rnd() * 2.5,
      });
    }
    this.particles = [];
  }

  burst(x, y, colors, n = 90, power = 320) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = power * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
        life: 0.9 + Math.random() * 0.7, age: 0,
        c: colors[Math.floor(Math.random() * colors.length)],
        size: 2 + Math.random() * 3.5,
      });
    }
  }

  stepParticles(dt) {
    for (const p of this.particles) {
      p.age += dt;
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  draw(game) {
    const ctx = this.ctx;
    const t = game.time;
    ctx.save();
    // Goal shake: the whole frame jumps for a beat after a goal.
    if (game.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    }
    this._drawStands(ctx, game);
    this._drawPitch(ctx);
    this._drawGoals(ctx);
    this._drawPlayers(ctx, game);
    this._drawBall(ctx, game);
    this._drawParticles(ctx);
    ctx.restore();
    this._drawScoreboard(ctx, game);
    if (game.phase === 'title') this._drawTitle(ctx, game);
    if (game.phase === 'countdown') this._drawCountdown(ctx, game);
    if (game.goalBanner > 0) this._drawGoalBanner(ctx, game);
    if (game.phase === 'fulltime') this._drawFullTime(ctx, game);
    if (game.phase === 'paused') this._drawPaused(ctx);
  }

  _drawStands(ctx, game) {
    // Night stands: dark blue surround, floodlight glow at the corners.
    const g = ctx.createLinearGradient(0, 0, 0, PITCH.height);
    g.addColorStop(0, '#0d1530');
    g.addColorStop(1, '#0a0f24');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, PITCH.width, PITCH.height);
    for (const [x, y] of [[30, 18], [PITCH.width - 30, 18], [30, PITCH.height - 18], [PITCH.width - 30, PITCH.height - 18]]) {
      const glow = ctx.createRadialGradient(x, y, 4, x, y, 90);
      glow.addColorStop(0, 'rgba(255,244,200,0.28)');
      glow.addColorStop(1, 'rgba(255,244,200,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 90, y - 90, 180, 180);
    }
    // The crowd: dots that hop when the game excites them.
    const excite = game.excitement;
    for (const c of this.crowd) {
      const hop = Math.abs(Math.sin(c.ph + game.time * (2 + excite * 7))) * c.amp * (0.4 + excite);
      ctx.fillStyle = c.c;
      ctx.beginPath();
      ctx.arc(c.x, c.y - hop, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hoardings with the cup's name.
    ctx.fillStyle = '#101a3a';
    ctx.fillRect(0, PITCH.marginTop - 14, PITCH.width, 10);
    ctx.fillRect(0, PITCH.height - PITCH.marginBottom + 4, PITCH.width, 10);
    ctx.fillStyle = '#e8b64c';
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★ EMBER CUP ★ NIGHT LEAGUE ★ EMBER CUP ★ NIGHT LEAGUE ★', PITCH.width / 2, PITCH.marginTop - 6);
  }

  _drawPitch(ctx) {
    const b = pitchBounds();
    // Mowing stripes.
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2a9d4a' : '#238a3f';
      ctx.fillRect(b.left + (i * (b.right - b.left)) / 12, b.top, (b.right - b.left) / 12 + 1, b.bottom - b.top);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH.width / 2, b.top);
    ctx.lineTo(PITCH.width / 2, b.bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.width / 2, PITCH.height / 2, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(PITCH.width / 2, PITCH.height / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes and spots, both ends.
    for (const side of [1, -1]) {
      const x0 = side === 1 ? b.left : b.right;
      const dir = side === 1 ? 1 : -1;
      ctx.strokeRect(x0, PITCH.height / 2 - 96, 118 * dir, 192);
      ctx.strokeRect(x0, PITCH.height / 2 - 52, 52 * dir, 104);
      ctx.beginPath();
      ctx.arc(x0 + 108 * dir, PITCH.height / 2, 58, side === 1 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 1 ? Math.PI / 3 : Math.PI * 4 / 3);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x0 + 84 * dir, PITCH.height / 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Corner arcs.
    for (const [cx, cy] of [[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _drawGoals(ctx) {
    const b = pitchBounds();
    const cy = PITCH.height / 2;
    for (const [gx, dir] of [[b.left, -1], [b.right, 1]]) {
      const gx0 = gx + dir * PITCH.goalDepth;
      // Net: white mesh on a dark frame.
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(Math.min(gx, gx0), cy - PITCH.goalHalf, PITCH.goalDepth, PITCH.goalHalf * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(gx + dir * (PITCH.goalDepth * i) / 5, cy - PITCH.goalHalf);
        ctx.lineTo(gx + dir * (PITCH.goalDepth * i) / 5, cy + PITCH.goalHalf);
        ctx.stroke();
      }
      for (let i = 1; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(Math.min(gx, gx0), cy - PITCH.goalHalf + (PITCH.goalHalf * 2 * i) / 8);
        ctx.lineTo(Math.max(gx, gx0), cy - PITCH.goalHalf + (PITCH.goalHalf * 2 * i) / 8);
        ctx.stroke();
      }
      // Posts and crossbar.
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, cy - PITCH.goalHalf);
      ctx.lineTo(gx, cy + PITCH.goalHalf);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gx, cy - PITCH.goalHalf, 4, 0, Math.PI * 2);
      ctx.arc(gx, cy + PITCH.goalHalf, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
  }

  _drawPlayers(ctx, game) {
    for (const p of game.players) {
      const team = TEAMS[p.team];
      // Shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + PLAYER.radius * 0.85, PLAYER.radius * 0.9, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ring under the player you control; a small dot under the ball carrier.
      if (p.controlled) {
        ctx.strokeStyle = '#ffd94d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, PLAYER.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Body: shirt circle, head, number.
      ctx.fillStyle = team.shirt;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = team.shirtDark;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = team.skin;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 3, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.slot + 1), p.x, p.y + 7);
      // Stamina bar under the controlled player.
      if (p.controlled) {
        const w = 34;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        rr(ctx, p.x - w / 2, p.y + PLAYER.radius + 8, w, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = p.stamina < 25 ? '#ff5a4d' : '#7ee081';
        rr(ctx, p.x - w / 2, p.y + PLAYER.radius + 8, (w * p.stamina) / 100, 5, 2.5);
        ctx.fill();
      }
    }
  }

  _drawBall(ctx, game) {
    const ball = game.ball;
    // The shadow stays on the grass while the ball climbs: that is what
    // makes a rising shot read.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 4, BALL.radius * (1 - ball.z / 300), 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const bx = ball.x;
    const by = ball.y - ball.z * 0.55;
    const spin = game.time * (ball.speed / 40);
    ctx.fillStyle = '#f8f8f8';
    ctx.beginPath();
    ctx.arc(bx, by, BALL.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Pentagons: a few dark patches that rotate with the roll.
    ctx.fillStyle = '#222';
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * 4.5, by + Math.sin(a) * 4.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(bx, by, 2, 0, Math.PI * 2);
    ctx.fill();
    // Speed trail.
    if (ball.speed > 420) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx - (ball.vx / ball.speed) * 26, by - (ball.vy / ball.speed) * 26);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }

  _drawParticles(ctx) {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  _drawScoreboard(ctx, game) {
    const w = 340;
    const h = 40;
    const x = (PITCH.width - w) / 2;
    const y = 10;
    ctx.fillStyle = 'rgba(8,12,28,0.88)';
    rr(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home block.
    ctx.fillStyle = TEAMS.home.shirt;
    rr(ctx, x + 6, y + 6, 74, h - 12, 5);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EMB', x + 43, y + h / 2 + 1);
    // Away block.
    ctx.fillStyle = TEAMS.away.shirt;
    rr(ctx, x + w - 80, y + 6, 74, h - 12, 5);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText('TID', x + w - 43, y + h / 2 + 1);
    // Score and clock.
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`${game.score.home} — ${game.score.away}`, PITCH.width / 2, y + h / 2 - 6);
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = game.overtime ? '#ffb84d' : '#cfe3ff';
    ctx.fillText(game.overtime ? `GOLDEN GOAL · ${fmtClock(game.clock)}` : fmtClock(game.clock), PITCH.width / 2, y + h - 10);
    // Shot-charge meter, only while the player winds one up.
    if (game.charge > 0) {
      const mw = 180;
      const mx = (PITCH.width - mw) / 2;
      const my = y + h + 8;
      ctx.fillStyle = 'rgba(8,12,28,0.85)';
      rr(ctx, mx - 6, my - 6, mw + 12, 20, 6);
      ctx.fill();
      ctx.fillStyle = game.charge > 0.75 ? '#ff5a4d' : '#ffd94d';
      rr(ctx, mx, my, mw * game.charge, 8, 4);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText('SHOT POWER', PITCH.width / 2, my + 14);
    }
  }

  _drawTitle(ctx, game) {
    ctx.fillStyle = 'rgba(6,10,26,0.72)';
    ctx.fillRect(0, 0, PITCH.width, PITCH.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8b64c';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('★ NIGHT LEAGUE ★', PITCH.width / 2, 132);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 74px system-ui, sans-serif';
    ctx.fillText('EMBER CUP', PITCH.width / 2, 205);
    ctx.fillStyle = '#ffb84d';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('EMBER FC  vs  TIDE UNITED', PITCH.width / 2, 248);
    ctx.fillStyle = '#dfe8ff';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('2:00 on the clock. Tied at the whistle? Golden goal decides it.', PITCH.width / 2, 296);
    ctx.fillText('First to the ball wins it — sprint, pass, and shoot while you can.', PITCH.width / 2, 322);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('WASD / ARROWS move · SPACE hold to shoot · X pass · SHIFT sprint · CLICK shoot at point', PITCH.width / 2, 372);
    const pulse = 0.65 + Math.sin(game.time * 4) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER OR CLICK TO KICK OFF', PITCH.width / 2, 440);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('M mute · P pause · R restart after full time', PITCH.width / 2, 480);
  }

  _drawCountdown(ctx, game) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,10,26,0.45)';
    ctx.fillRect(0, 0, PITCH.width, PITCH.height);
    const n = Math.ceil(game.countdown);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 110px system-ui, sans-serif';
    ctx.fillText(n > 0 ? String(n) : 'GO!', PITCH.width / 2, PITCH.height / 2 + 10);
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(n > 0 ? 'KICK-OFF IN' : '', PITCH.width / 2, PITCH.height / 2 - 90);
  }

  _drawGoalBanner(ctx, game) {
    const t = 1 - game.goalBanner / MATCH.goalCelebrationSec;
    const pop = t < 0.15 ? t / 0.15 : 1;
    ctx.save();
    ctx.translate(PITCH.width / 2, 190);
    ctx.scale(pop, pop);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,12,28,0.85)';
    rr(ctx, -230, -52, 460, 104, 14);
    ctx.fill();
    ctx.strokeStyle = '#e8b64c';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('GOAL!', 0, -2);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(game.lastGoalText, 0, 32);
    ctx.restore();
  }

  _drawFullTime(ctx, game) {
    ctx.fillStyle = 'rgba(6,10,26,0.78)';
    ctx.fillRect(0, 0, PITCH.width, PITCH.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8b64c';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('FULL TIME', PITCH.width / 2, 120);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(game.resultText, PITCH.width / 2, 175);
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText(`EMBER ${game.score.home} — ${game.score.away} TIDE`, PITCH.width / 2, 232);
    ctx.fillStyle = '#dfe8ff';
    ctx.font = '17px system-ui, sans-serif';
    const s = game.stats;
    ctx.fillText(`Shots   ${s.shotsHome} — ${s.shotsAway}      Passes   ${s.passesHome} — ${s.passesAway}`, PITCH.width / 2, 288);
    ctx.fillText(`Possession   ${s.possHome}% — ${s.possAway}%      Fouls   none, it is a friendly cup`, PITCH.width / 2, 316);
    const pulse = 0.65 + Math.sin(game.time * 4) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('PRESS R TO PLAY AGAIN', PITCH.width / 2, 392);
    ctx.globalAlpha = 1;
  }

  _drawPaused(ctx) {
    ctx.fillStyle = 'rgba(6,10,26,0.6)';
    ctx.fillRect(0, 0, PITCH.width, PITCH.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText('PAUSED', PITCH.width / 2, PITCH.height / 2);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#dfe8ff';
    ctx.fillText('Press P to resume', PITCH.width / 2, PITCH.height / 2 + 36);
  }
}
