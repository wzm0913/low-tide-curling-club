// The opposing skip (and the voice that calls your shots). It reads the
// house, weighs hammer and score, then searches real simulated deliveries —
// draws, guards, freezes, takeouts and peels — and plays the best it finds,
// with an error margin set by difficulty so it stays beatable.

import { DIFFICULTIES, SHEET, speedToStopAt } from './config.js';
import { allStill, cloneStone, distToTee, inHouse, makeStone, simulateShot, stepStones } from './physics.js';
import { guardProtectionActive, houseRanking, lyingShot, scoreEnd, stonesLeft } from './match-state.js';

// Small seeded RNG so practice layouts and screenshot scenes are repeatable.
export function seededRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Where does an unobstructed stone cross a given x? Used to aim through the
// curl: the skip aims off the broom and lets the bend bring it back.
function crossingY(aimY, speed, turn, atX) {
  const stone = makeStone(0, SHEET.hackX, 0);
  const angle = Math.atan2(aimY, SHEET.teeX - SHEET.hackX);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.turn = turn;
  stone.moving = true;
  const sim = [stone];
  let prev = { x: stone.x, y: stone.y };
  for (let t = 0; t < 30; t += 1 / 120) {
    prev = { x: stone.x, y: stone.y };
    stepStones(sim, 1 / 120, -1, null);
    if (stone.x >= atX) {
      const f = (atX - prev.x) / Math.max(0.0001, stone.x - prev.x);
      return prev.y + (stone.y - prev.y) * f;
    }
    if (allStill(sim)) break;
  }
  return stone.y;
}

// Aim point (the broom) that sends a stone of this weight through (tx, ty).
export function aimThrough(tx, ty, speed, turn) {
  let aimY = ty;
  for (let i = 0; i < 3; i++) {
    const y = crossingY(aimY, speed, turn, tx);
    aimY += ty - y;
  }
  return aimY;
}

// How good is this position for `team`? Points dominate; after that, shot
// stone, buried stones and guards that actually cover something.
export function evaluatePosition(stones, team, match) {
  const scored = scoreEnd(stones);
  let value = 0;
  if (scored.team === team) value += scored.points * 11;
  else if (scored.team === 1 - team) value -= scored.points * 11;

  const ranked = houseRanking(stones);
  ranked.forEach((r, i) => {
    const closeness = Math.max(0, SHEET.houseRadii[0] - r.dist);
    const sign = r.stone.team === team ? 1 : -1;
    value += sign * closeness * 1.5;
    if (i === 0) value += sign * 2.2; // lying shot is worth more than its inches
  });

  const guards = stones.filter((s) => s.inPlay && s.guard);
  for (const g of guards) {
    const covers = ranked.some((r) =>
      r.stone.team === g.team && r.stone.x > g.x && Math.abs(r.stone.y - g.y) < 0.55);
    const centre = Math.abs(g.y) < 0.6;
    const sign = g.team === team ? 1 : -1;
    value += sign * (covers ? 1.8 : centre ? 0.7 : 0.25);
  }

  // Without the hammer a blank end is a small win; with it, one point late
  // in a close game is a disappointment the skip tries to avoid.
  if (match) {
    const blank = scored.team === -1;
    if (blank && match.hammer !== team) value += 1.6;
    if (blank && match.hammer === team) value -= 0.8;
  }
  return value;
}

function candidateShots(match, stones, team) {
  const opp = 1 - team;
  const ranked = houseRanking(stones);
  const shot = lyingShot(stones);
  const candidates = [];
  const tee = SHEET.teeX;
  const drawSpeed = (x) => speedToStopAt(x - SHEET.hackX) * 1.005;

  const addDraw = (label, tx, ty) => {
    for (const turn of [1, -1]) {
      const speed = drawSpeed(tx);
      candidates.push({ kind: 'draw', label, aimY: aimThrough(tx, ty, speed, turn), speed, turn, tx, ty });
    }
  };
  const addGuard = (label, tx, ty) => {
    for (const turn of [1, -1]) {
      const speed = speedToStopAt(tx - SHEET.hackX);
      candidates.push({ kind: 'guard', label, aimY: aimThrough(tx, ty, speed, turn), speed, turn, tx, ty });
    }
  };
  const addHit = (label, target, speed, kind) => {
    for (const turn of [1, -1]) {
      candidates.push({
        kind, label, speed, turn,
        aimY: aimThrough(target.x, target.y, speed, turn),
        tx: target.x, ty: target.y, targetId: target.id,
      });
    }
  };

  // Draws: button, top of the four-foot, corners, behind our own guard.
  addDraw('Draw to the button', tee, 0);
  addDraw('Draw top four-foot', tee - 0.75, 0);
  addDraw('Draw to the corner', tee - 0.4, 1.15);
  addDraw('Draw to the corner', tee - 0.4, -1.15);
  addDraw('Draw back of the house', tee + 1.15, 0.35);
  addDraw('Draw back of the house', tee + 1.15, -0.35);
  for (const g of stones.filter((s) => s.inPlay && s.guard && s.team === team)) {
    addDraw('Draw behind your guard', g.x + 2.1, g.y);
  }

  // Guards: centre line and corners, unless we already own the front.
  const myGuards = stones.filter((s) => s.inPlay && s.guard && s.team === team).length;
  if (myGuards < 2) {
    addGuard('Centre guard', tee - 3.4, 0);
    addGuard('Corner guard', tee - 3.1, 1.25);
    addGuard('Corner guard', tee - 3.1, -1.25);
  }

  // Hits on opponent stones that matter: counting stones first.
  const oppHouse = ranked.filter((r) => r.stone.team === opp).slice(0, 3);
  for (const r of oppHouse) {
    addHit('Takeout', r.stone, 10.1, 'takeout');
    addHit('Hit and roll', r.stone, 8.6, 'hitroll');
    // Freeze: draw to rest touching the front of their stone.
    addDraw('Freeze onto their stone', r.stone.x - SHEET.stoneRadius * 2 + 0.02, r.stone.y);
  }
  // Peel an opponent guard once the free guard zone lifts.
  if (!guardProtectionActive(match)) {
    for (const g of stones.filter((s) => s.inPlay && s.guard && s.team === opp)) {
      addHit('Peel the guard', g, 11.2, 'peel');
    }
  }
  // Raise our own guard into the house when it sits on the centre line.
  for (const g of stones.filter((s) => s.inPlay && s.guard && s.team === team && Math.abs(s.y) < 0.5)) {
    addHit('Raise your guard in', g, 8.9, 'raise');
  }

  // Last stone with the hammer and nothing to beat: the open draw is king,
  // which the evaluation already knows; last stone without hammer facing
  // two: force the blank by clearing the house.
  if (stonesLeft(match, team) === 1 && match.hammer !== team && shot.team === opp && shot.count >= 2) {
    for (const r of oppHouse) addHit('Clear the house', r.stone, 11.6, 'peel');
  }
  return candidates;
}

// Plan one delivery. With `withError`, difficulty noise is added the way a
// human skip misses: a little line, a little weight, never a wild throw.
export function planShot(match, stones, team, rng, withError) {
  const candidates = candidateShots(match, stones, team);
  let best = null;
  const protectedGuards = guardProtectionActive(match)
    ? stones.filter((s) => s.inPlay && s.guard && s.team !== team).map((s) => s.id)
    : [];
  for (const c of candidates) {
    const result = simulateShot(stones, team, c.aimY, c.speed, c.turn, null);
    let value = evaluatePosition(result.stones, team, match);
    // Removing a protected guard only gets the thrown stone taken off.
    if (protectedGuards.some((id) => {
      const g = result.stones.find((s) => s.id === id);
      return g && !g.inPlay;
    })) value -= 7;
    // Prefer the simpler shot when values tie: draws over heroics.
    if (c.kind === 'draw') value += 0.15;
    if (c.kind === 'peel') value -= 0.1;
    if (!best || value > best.value) best = { ...c, value, restX: result.thrown.x, restY: result.thrown.y };
  }
  if (withError && best) {
    const diff = DIFFICULTIES[match.difficulty] || DIFFICULTIES.league;
    const gauss = () => (rng() + rng() + rng() - 1.5) / 1.5;
    best = {
      ...best,
      aimY: best.aimY + gauss() * diff.aimError * 8,
      speed: best.speed + gauss() * diff.weightError,
    };
  }
  return best;
}

// The call your skip shouts from the house: same planner, no error, phrased
// as an instruction with the weight named.
export function suggestShot(match, stones, team) {
  const plan = planShot(match, stones, team, Math.random, false);
  if (!plan) return null;
  const turnName = plan.turn > 0 ? 'in-turn' : 'out-turn';
  return {
    ...plan,
    call: `${plan.label} · ${turnName}`,
  };
}

// Will the AI sweep this stone? It sweeps draws that look light or wide and
// leaves takeouts alone, with skill set by difficulty.
export function aiShouldSweep(match, stone, plan) {
  if (!plan || plan.kind === 'takeout' || plan.kind === 'peel') return false;
  const diff = DIFFICULTIES[match.difficulty] || DIFFICULTIES.league;
  const speed = Math.hypot(stone.vx, stone.vy);
  const reach = stone.x + (speed * speed) / (2 * 1.12);
  const light = reach < plan.tx - 0.25;
  const wide = Math.abs(stone.y - plan.ty) > 0.3 && stone.x > SHEET.farHogX - 6;
  return (light || wide) && Math.random() < diff.sweepSkill + 0.35;
}

export { cloneStone, distToTee, inHouse };
