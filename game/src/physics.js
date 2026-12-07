// Ember Cup — movement, collisions and the ball's flight.
// One file, one job: pure step functions, no drawing, no input.

import { PITCH, PLAYER, BALL } from './config.js';

export const pitchBounds = () => ({
  left: PITCH.marginX,
  right: PITCH.width - PITCH.marginX,
  top: PITCH.marginTop,
  bottom: PITCH.height - PITCH.marginBottom,
});

// A shot climbs: the ball carries a height z (pixels above the grass) and a
// vertical speed vz, so a hard shot visibly rises and drops back down.
export function makeBall(x, y) {
  return { x, y, z: 0, vz: 0, vx: 0, vy: 0, lastTouch: null, speed: 0 };
}

export function makePlayer(team, slot, x, y) {
  return {
    team, slot, role: slot.role,
    x, y, vx: 0, vy: 0,
    homeX: x, homeY: y,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    controlled: false,
    kickCooldown: 0,
  };
}

export function clampToPitch(p, pad = PLAYER.radius) {
  const b = pitchBounds();
  p.x = Math.max(b.left + pad, Math.min(b.right - pad, p.x));
  p.y = Math.max(b.top + pad, Math.min(b.bottom - pad, p.y));
}

export function stepPlayer(p, dt, dirX, dirY, wantSprint) {
  const mag = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / mag;
  const ny = dirY / mag;
  const canSprint = wantSprint && p.stamina > PLAYER.staminaMinToSprint && (dirX !== 0 || dirY !== 0);
  p.sprinting = canSprint;
  if (canSprint) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
  else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
  const tired = p.stamina < 25 ? 0.88 : 1; // gassed players lose a step
  const speed = PLAYER.maxSpeed * (canSprint ? PLAYER.sprintMult : 1) * tired;
  p.vx += nx * PLAYER.accel * dt;
  p.vy += ny * PLAYER.accel * dt;
  const v = Math.hypot(p.vx, p.vy);
  if (v > speed) { p.vx = (p.vx / v) * speed; p.vy = (p.vy / v) * speed; }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  // Coast down when no input: friction bites harder the slower you go.
  if (dirX === 0 && dirY === 0) {
    const f = Math.pow(PLAYER.friction, dt * 60);
    p.vx *= f; p.vy *= f;
    if (Math.hypot(p.vx, p.vy) < 4) { p.vx = 0; p.vy = 0; }
  }
  clampToPitch(p);
  if (p.kickCooldown > 0) p.kickCooldown -= dt;
}

// The ball rolls with friction, climbs and falls on shots, and bounces off
// the posts and the touchlines. Goals are handled by the caller: when the
// ball crosses a goal line inside the mouth, stepBall leaves it alone.
export function stepBall(b, dt, onPost) {
  const f = Math.pow(BALL.friction, dt * 60);
  b.vx *= f; b.vy *= f;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // Vertical flight: gravity pulls the shot back to the grass.
  if (b.z > 0 || b.vz !== 0) {
    b.vz -= 1500 * dt;
    b.z += b.vz * dt;
    if (b.z <= 0) { b.z = 0; b.vz = 0; }
  }
  const v = Math.hypot(b.vx, b.vy);
  b.speed = v;
  if (v > BALL.maxSpeed) { b.vx = (b.vx / v) * BALL.maxSpeed; b.vy = (b.vy / v) * BALL.maxSpeed; }

  const bounds = pitchBounds();
  const r = BALL.radius;
  const inMouth = (y) => Math.abs(y - PITCH.height / 2) < PITCH.goalHalf;
  // Top and bottom touchlines always bounce (arena soccer: no throw-ins).
  if (b.y < bounds.top + r) { b.y = bounds.top + r; b.vy = Math.abs(b.vy) * BALL.bounce; }
  if (b.y > bounds.bottom - r) { b.y = bounds.bottom - r; b.vy = -Math.abs(b.vy) * BALL.bounce; }
  // Goal lines: inside the mouth the ball flies into the net; the posts
  // (two small circles at the mouth's corners) bounce it away.
  for (const [gx, dir] of [[bounds.left, 1], [bounds.right, -1]]) {
    const mouthY = PITCH.height / 2;
    for (const py of [mouthY - PITCH.goalHalf, mouthY + PITCH.goalHalf]) {
      const dx = b.x - gx;
      const dy = b.y - py;
      const d = Math.hypot(dx, dy);
      if (d < r + 4 && d > 0.01) {
        const nx = dx / d;
        const ny = dy / d;
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
          b.vx -= 2 * dot * nx * BALL.bounce;
          b.vy -= 2 * dot * ny * BALL.bounce;
          b.x = gx + nx * (r + 4);
          b.y = py + ny * (r + 4);
          if (onPost) onPost();
        }
      }
    }
    // Behind the goal line but outside the mouth: bounce back in.
    if (!inMouth(b.y)) {
      if (dir === 1 && b.x < gx + r) { b.x = gx + r; b.vx = Math.abs(b.vx) * BALL.bounce; }
      if (dir === -1 && b.x > gx - r) { b.x = gx - r; b.vx = -Math.abs(b.vx) * BALL.bounce; }
    }
  }
}

// A soft push: a player running into the ball nudges it along.
export function collidePlayerBall(p, b) {
  const dx = b.x - p.x;
  const dy = b.y - p.y;
  const d = Math.hypot(dx, dy);
  const min = PLAYER.radius + BALL.radius;
  if (d >= min || d < 0.01) return;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) * 0.9;
  b.x += nx * push;
  b.y += ny * push;
  const pv = Math.hypot(p.vx, p.vy);
  const rel = (p.vx - b.vx) * nx + (p.vy - b.vy) * ny;
  if (rel > 0) {
    b.vx += nx * rel * 0.9 + nx * pv * 0.25;
    b.vy += ny * rel * 0.9 + ny * pv * 0.25;
    b.lastTouch = p.team;
  }
}

// Keep players from standing inside each other.
export function separatePlayers(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = PLAYER.radius * 2 - 2;
  if (d >= min || d < 0.01) return;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  clampToPitch(a);
  clampToPitch(b);
}
