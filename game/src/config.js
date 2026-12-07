// Ember Cup — tunables for the pitch, the teams and the match rules.
// One file, one job: every number the rest of the game reads lives here.

export const PITCH = {
  width: 960,
  height: 600,
  // Playable area inside the touchlines (the crowd stands sit outside it).
  marginX: 56,
  marginTop: 78,
  marginBottom: 46,
  goalDepth: 26,
  goalHalf: 52,
};

export const MATCH = {
  durationSec: 120,          // 2:00 on the clock, then golden goal if tied
  teamSize: 5,               // 1 keeper + 4 outfield, each side
  kickoffCountdownSec: 3,
  goalCelebrationSec: 2.2,
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'EMBER FC',
    short: 'EMB',
    shirt: '#e5484d',
    shirtDark: '#a92c30',
    shorts: '#f5f0e6',
    socks: '#e5484d',
    skin: '#f2c89b',
    attackDir: 1,            // attacks the right-hand goal
  },
  away: {
    key: 'away',
    name: 'TIDE UTD',
    short: 'TID',
    shirt: '#2f7fe0',
    shirtDark: '#1d55a0',
    shorts: '#101c33',
    socks: '#2f7fe0',
    skin: '#8a5a3b',
    attackDir: -1,           // attacks the left-hand goal
  },
};

// Formation slots as fractions of the pitch (x along the attack, y across).
// Each side mirrors the other; the keeper is slot 0.
export const FORMATION = [
  { x: 0.05, y: 0.50, role: 'keeper' },
  { x: 0.28, y: 0.22, role: 'defender' },
  { x: 0.28, y: 0.78, role: 'defender' },
  { x: 0.55, y: 0.30, role: 'midfield' },
  { x: 0.55, y: 0.70, role: 'forward' },
];

export const PLAYER = {
  radius: 13,
  accel: 1500,
  maxSpeed: 235,
  sprintMult: 1.45,
  friction: 0.86,           // per-second velocity retention while coasting
  staminaMax: 100,
  staminaDrain: 34,         // per second of sprinting
  staminaRegen: 16,         // per second while not sprinting
  staminaMinToSprint: 12,
  kickReach: 26,
};

export const BALL = {
  radius: 9,
  friction: 0.55,           // per-second velocity retention on the grass
  maxSpeed: 980,
  passSpeed: 520,
  shotSpeed: 860,
  minShotSpeed: 380,
  bounce: 0.62,             // post / crossbar restitution
};
