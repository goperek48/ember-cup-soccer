// Ember Cup — the brains: pressing, support runs, keepers and shooting.
// One file, one job: given the world, decide where each AI player runs and
// when it passes or shoots. The human's team uses the same keeper logic.

import { PITCH, PLAYER, FORMATION } from './config.js';
import { pitchBounds } from './physics.js';

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

export function nearestToBall(players, ball) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const d = dist(p, ball);
    if (d < bestD) { bestD = d; best = p; }
  }
  return { player: best, distance: bestD };
}

// Which team, if any, has a foot on the ball right now.
export function ballOwner(players, ball) {
  const { player, distance } = nearestToBall(players, ball);
  if (!player || distance > PLAYER.kickReach + 6) return null;
  return player.team;
}

function goalX(team, attackDir) {
  const b = pitchBounds();
  return attackDir === 1 ? b.right : b.left;
}

function supportSpot(p, ball) {
  // Formation slot, pulled toward the ball: the team shapes itself around
  // the play instead of standing on painted dots.
  const b = pitchBounds();
  const slot = FORMATION[p.slot];
  const dir = p.team === 'home' ? 1 : -1;
  const fx = b.left + (b.right - b.left) * slot.x;
  const fy = b.top + (b.bottom - b.top) * slot.y;
  const x = p.team === 'home' ? fx : b.right - (fx - b.left);
  const pull = 0.35;
  const sx = x + (ball.x - x) * pull * (slot.role === 'forward' ? 0.5 : 0.3);
  const sy = fy + (ball.y - fy) * pull * 0.45;
  return { x: sx, y: sy };
}

export function bestPassTarget(me, mates, ball, foes) {
  // The mate furthest up the pitch who is not standing next to a defender.
  let best = null;
  let bestScore = -Infinity;
  const dir = me.team === 'home' ? 1 : -1;
  for (const m of mates) {
    if (m === me || m.role === 'keeper') continue;
    const upfield = (m.x - me.x) * dir;
    let nearestFoe = Infinity;
    for (const f of foes) nearestFoe = Math.min(nearestFoe, dist(m, f));
    const score = upfield * 0.8 + nearestFoe * 1.4 - dist(me, m) * 0.3;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

// One AI decision per frame: where to run, whether to sprint, and whether
// to pass or shoot. Returns { mx, my, sprint, action } where action is
// null or { type: 'pass', target } / { type: 'shoot', power }.
export function decideAI(p, world) {
  const { players, ball } = world;
  const mates = players.filter((q) => q.team === p.team);
  const foes = players.filter((q) => q.team !== p.team);
  const owner = ballOwner(players, ball);
  const b = pitchBounds();
  const dir = p.team === 'home' ? 1 : -1;
  const gx = goalX(p.team, dir);
  const myGoalX = goalX(p.team, -dir);
  const toBall = dist(p, ball);

  // ---- Keeper: guard the line, track the ball, rush a slow ball close in.
  if (p.role === 'keeper') {
    const kx = myGoalX + (p.team === 'home' ? 16 : -16);
    let tx = kx;
    let ty = PITCH.height / 2 + (ball.y - PITCH.height / 2) * 0.55;
    const danger = ball.speed < 260 && Math.abs(ball.x - myGoalX) < 190;
    if (danger) { tx = ball.x; ty = ball.y; }
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const arrive = d < 6 ? 0 : 1;
    // A keeper with the ball at his feet clears it upfield at once.
    const action = owner === p.team && toBall < PLAYER.kickReach
      ? { type: 'shoot', power: 0.55 }
      : null;
    return { mx: (dx / d) * arrive, my: (dy / d) * arrive, sprint: danger, action };
  }

  const myTeamHasIt = owner === p.team;
  const iAmClosestMate = nearestToBall(mates, ball).player === p;
  const iAmClosestFoe = nearestToBall(foes, ball).player === p;

  // ---- I have the ball: dribble upfield, shoot in range, pass if crowded.
  if (owner === p.team && toBall < PLAYER.kickReach + 6) {
    const goalDist = Math.hypot(gx - ball.x, PITCH.height / 2 - ball.y);
    const presser = nearestToBall(foes, ball);
    const crowded = presser.distance < 46;
    if (goalDist < 300) {
      return { mx: 0, my: 0, sprint: false, action: { type: 'shoot', power: Math.min(1, 0.55 + (300 - goalDist) / 500) } };
    }
    if (crowded) {
      const target = bestPassTarget(p, mates, ball, foes);
      if (target) return { mx: 0, my: 0, sprint: false, action: { type: 'pass', target } };
    }
    // Dribble: toward the goal, steering around the nearest defender.
    let tx = gx;
    let ty = PITCH.height / 2;
    const near = nearestToBall(foes, ball).player;
    if (near && dist(ball, near) < 90) ty += ball.y < near.y ? -70 : 70;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy) || 1;
    return { mx: dx / d, my: dy / d, sprint: goalDist < 420, action: null };
  }

  // ---- My team has it: get open upfield.
  if (myTeamHasIt) {
    const spot = supportSpot(p, ball);
    const dx = spot.x - p.x;
    const dy = spot.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    return { mx: d < 8 ? 0 : dx / d, my: d < 8 ? 0 : dy / d, sprint: false, action: null };
  }

  // ---- They have it: closest man presses, the rest fall back goal-side.
  if (iAmClosestMate) {
    const dx = ball.x - p.x;
    const dy = ball.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    return { mx: dx / d, my: dy / d, sprint: true, action: null };
  }
  const spot = supportSpot(p, ball);
  // Fall back between the ball and our own goal.
  const gxBack = myGoalX;
  const bx = spot.x + (gxBack - spot.x) * 0.25;
  const dx = bx - p.x;
  const dy = spot.y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  return { mx: d < 8 ? 0 : dx / d, my: d < 8 ? 0 : dy / d, sprint: false, action: null };
}

// Pick a shooting corner: the far post from the keeper, with a little error
// so not every shot is perfect.
export function aimAtGoal(shooter, ball, keeper) {
  const dir = shooter.team === 'home' ? 1 : -1;
  const b = pitchBounds();
  const gx = dir === 1 ? b.right : b.left;
  const cy = PITCH.height / 2;
  const farPost = keeper && keeper.y > cy ? cy - PITCH.goalHalf + 8 : cy + PITCH.goalHalf - 8;
  const err = (Math.random() - 0.5) * 22;
  return { x: gx, y: farPost + err };
}
