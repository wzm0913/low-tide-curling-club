// Deterministic staged scenes for screenshots (?shot=cover|aim|takeout|score).
// Each is a real game state — same match, stones, brush, trail and HUD the
// player sees — frozen at a moment worth looking at. Every scene shows the
// sheet from above, the house, stones from both teams, a swept brush trail,
// and the end, hammer and score.

import { newMatch } from './match-state.js';
import { makeStone } from './physics.js';

// A believable travelled path: gentle bend, swept (glossy) over its last part.
function travelledTrail(x0, y0, x1, y1, bend, sweptFrom = 0.45) {
  const pts = [];
  const steps = 42;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * bend;
    pts.push({ x, y, swept: t >= sweptFrom });
  }
  return pts;
}

function placed(team, x, y, spin = 0.4) {
  const s = makeStone(team, x, y);
  s.delivered = true;
  s.spin = spin;
  s.guard = x > 21.8 && x < 26.2 && Math.hypot(x - 26.2, y) > 2.44;
  return s;
}

function sliding(team, x, y, vx, vy, turn, trail) {
  const s = placed(team, x, y, 0.9);
  s.vx = vx; s.vy = vy; s.turn = turn; s.moving = true; s.swept = true;
  s.trail = trail;
  return s;
}

function matchAt(end, scores, hammer) {
  const match = newMatch(4, 'league');
  match.end = end;
  match.scores = [scores.map((s) => s[0]), scores.map((s) => s[1])];
  match.totals = [
    scores.reduce((a, s) => a + s[0], 0),
    scores.reduce((a, s) => a + s[1], 0),
  ];
  match.hammer = hammer;
  return match;
}

export function buildShotScene(name) {
  if (name === 'cover') {
    const match = matchAt(3, [[2, 0], [0, 1]], 0);
    match.stonesThrown = [5, 6];
    const stones = [
      placed(0, 26.0, 0.38, 0.7),
      placed(1, 26.58, -0.52, 2.1),
      placed(0, 25.28, -0.95, 1.4),
      placed(1, 23.05, 0.58, 0.2),
      placed(0, 22.55, -1.18, 2.8),
      sliding(0, 20.0, -0.58, 4.6, 0.12, 1,
        travelledTrail(6.5, -1.25, 20.0, -0.58, -0.35, 0.4)),
    ];
    return {
      match, stones, phase: 'sliding', sweeping: true, sprayAt: { x: 20.45, y: -0.5 },
      call: 'Draw behind your guard · in-turn',
      message: 'SWEEP! Hold SPACE — carry it past the Kelp guard and bury it.',
      weight: 7.5, suggestedSpeed: 7.5, turn: 1,
    };
  }
  if (name === 'aim') {
    const match = matchAt(2, [[0, 2]], 0);
    match.stonesThrown = [4, 5];
    const kelpShot = placed(1, 26.34, -0.28, 1.1);
    kelpShot.trail = travelledTrail(9.0, 0.85, 26.34, -0.28, 0.3, 0.55);
    const stones = [
      kelpShot,
      placed(0, 25.62, 0.92, 2.4),
      placed(1, 27.15, 0.75, 0.5),
      placed(0, 23.0, 0.72, 1.9),
      placed(1, 22.45, -1.3, 2.9),
    ];
    return {
      match, stones, phase: 'aim', sweeping: false,
      aim: { aimY: 0.05, weight: 7.52, turn: 1 },
      call: 'Draw behind your guard · in-turn',
      message: 'Your stone. Mouse aims the broom, W/S sets weight, SPACE delivers.',
      weight: 7.52, suggestedSpeed: 7.52, turn: 1,
    };
  }
  if (name === 'takeout') {
    const match = matchAt(4, [[2, 0], [0, 1], [1, 0]], 1);
    match.stonesThrown = [7, 7];
    const stones = [
      placed(1, 25.86, 0.06, 0.3),
      placed(1, 26.72, 0.84, 1.7),
      placed(0, 25.88, -1.08, 2.2),
      placed(1, 23.0, -0.72, 0.9),
      placed(0, 22.5, 1.22, 2.6),
      sliding(0, 25.38, 0.16, 6.4, -0.1, 1,
        travelledTrail(7.5, -0.95, 25.38, 0.16, -0.28, 0.62)),
    ];
    return {
      match, stones, phase: 'sliding', sweeping: true, sprayAt: { x: 25.62, y: 0.1 },
      banner: { title: 'TAKEOUT!', sub: 'Hit and stay — Kelp’s shot stone is leaving' },
      call: 'Takeout · in-turn',
      message: 'Full house, last end. That contact decides the end.',
      weight: 10.1, suggestedSpeed: 10.1, turn: 1,
    };
  }
  // score: the end is measured, counting stones ringed, hammer passes over.
  const match = matchAt(3, [[2, 0], [0, 1], [2, 0]], 1);
  match.stonesThrown = [8, 8];
  match.phase = 'endScored';
  const counter = placed(0, 25.55, -0.85, 1.2);
  counter.trail = travelledTrail(8.5, -1.5, 25.55, -0.85, -0.3, 0.5);
  const stones = [
    placed(0, 26.0, 0.32, 0.6),
    counter,
    placed(1, 27.35, 0.58, 2.0),
    placed(1, 23.2, 0.92, 0.4),
    placed(0, 22.7, -0.62, 2.7),
  ];
  return {
    match, stones, phase: 'endScored', sweeping: false, measure: true,
    banner: { title: 'YOU SCORE 2', sub: 'End 3 measured · hammer passes to Kelp' },
    call: 'Next end: Kelp throws last',
    message: 'Two counting, both closer than Kelp’s best. SPACE for the next end.',
    weight: 7.45, suggestedSpeed: 7.45, turn: 1,
  };
}
