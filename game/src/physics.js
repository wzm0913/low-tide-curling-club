// Stone physics: sliding, curling, sweeping and collisions.
// Pure functions over plain stone objects so the AI can simulate shots with
// exactly the same rules the player feels, and so it can be tested headless.

import { ICE, SHEET } from './config.js';

let nextStoneId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextStoneId++,
    team,
    x, y,
    vx: 0, vy: 0,
    turn: 1,          // +1 bends toward +y late, -1 toward -y
    spin: 0,          // visual rotation of the handle
    moving: false,
    inPlay: true,
    delivered: false, // has been thrown this end
    guard: false,     // came to rest in the free guard zone
    swept: false,     // brush is on it right now
    trail: [],        // recent positions, for the glossy swept path
  };
}

export function cloneStone(s) {
  return { ...s, trail: [] };
}

export function stoneSpeed(s) {
  return Math.hypot(s.vx, s.vy);
}

export function distToTee(s) {
  return Math.hypot(s.x - SHEET.teeX, s.y);
}

// One physics tick for a single sliding stone (no collisions here).
// Curl: the sideways pull is weak at release speed and bites as the stone
// slows, which is why a draw bends most in its last few metres.
export function slideStone(s, dt, sweeping) {
  const speed = stoneSpeed(s);
  if (speed <= 0) { s.moving = false; return; }
  const friction = sweeping ? ICE.sweptFriction : ICE.friction;
  const ux = s.vx / speed, uy = s.vy / speed;

  // Perpendicular direction the turn bends toward.
  const px = -uy * s.turn, py = ux * s.turn;
  const lateBend = Math.min(1, 2.6 / Math.max(speed, 0.6)); // 0 fast, 1 slow
  const curl = ICE.curlPull * lateBend * (sweeping ? ICE.sweptCurlFactor : 1);
  s.vx += px * curl * dt;
  s.vy += py * curl * dt;

  // Friction opposes travel and can stop the stone dead.
  const drop = friction * dt;
  const after = stoneSpeed(s);
  if (after <= drop || after < ICE.stopSpeed) {
    s.vx = 0; s.vy = 0; s.moving = false;
    return;
  }
  const scale = (after - drop) / after;
  s.vx *= scale; s.vy *= scale;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.spin += s.turn * dt * (0.6 + speed * 0.12);
  s.moving = stoneSpeed(s) > ICE.stopSpeed;
}

// Elastic collision between two equal stones: swap the velocity components
// along the line of centres (scaled by restitution), separate any overlap.
export function collidePair(a, b, events) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const minDist = SHEET.stoneRadius * 2;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  const overlap = (minDist - d) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;

  const relNormal = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (relNormal <= 0) return false; // already separating
  const impulse = relNormal * ICE.restitution;
  a.vx -= impulse * nx; a.vy -= impulse * ny;
  b.vx += impulse * nx; b.vy += impulse * ny;
  // The struck stone takes on a little of the thrower's rotation.
  b.turn = a.turn;
  a.moving = stoneSpeed(a) > ICE.stopSpeed;
  b.moving = stoneSpeed(b) > ICE.stopSpeed;
  if (events) events.push({ type: 'clack', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, strength: relNormal });
  return true;
}

// Is a resting stone out of play? Fully over the back line, touching a side
// line, or short of the far hog line without touching the house.
export function isOutOfPlay(s) {
  const r = SHEET.stoneRadius;
  if (s.x - r > SHEET.backLineX) return true;
  if (Math.abs(s.y) + r > SHEET.halfWidth) return true;
  if (s.x + r < SHEET.farHogX) return true;
  if (s.x + r < SHEET.farHogX + 0.001 && distToTee(s) > SHEET.houseRadii[0] + r) return true;
  return false;
}

export function inHouse(s) {
  return distToTee(s) <= SHEET.houseRadii[0] + SHEET.stoneRadius;
}

export function inGuardZone(s) {
  return s.x > SHEET.farHogX && s.x < SHEET.guardZoneBackX && !inHouse(s);
}

// Advance every stone one tick: slide, collide (a few relaxation passes so
// clusters settle), then retire stones that left play once all is still.
// `sweepingId` is the stone the brush is working on, if any.
export function stepStones(stones, dt, sweepingId, events) {
  for (const s of stones) {
    if (!s.inPlay || !s.moving) continue;
    slideStone(s, dt, s.id === sweepingId);
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.inPlay) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (!b.inPlay) continue;
        if (a.moving || b.moving) collidePair(a, b, pass === 0 ? events : null);
      }
    }
  }
  // Stones that roll out while others still move are removed at once, as in
  // the real game, except a stone still short of the hog line mid-slide.
  for (const s of stones) {
    if (!s.inPlay) continue;
    const r = SHEET.stoneRadius;
    if (s.x - r > SHEET.backLineX || Math.abs(s.y) + r > SHEET.halfWidth + 0.35) {
      s.inPlay = false; s.moving = false; s.vx = 0; s.vy = 0;
      if (events) events.push({ type: 'out', x: s.x, y: s.y, team: s.team });
    }
  }
}

export function allStill(stones) {
  return stones.every((s) => !s.inPlay || !s.moving);
}

// After everything stops: hog-line violations and guard flags are settled.
export function settleStones(stones, events) {
  for (const s of stones) {
    if (!s.inPlay) continue;
    if (isOutOfPlay(s)) {
      s.inPlay = false;
      if (events) events.push({ type: 'out', x: s.x, y: s.y, team: s.team });
    } else {
      s.guard = inGuardZone(s);
    }
  }
}

// Simulate a whole delivery on cloned stones. The AI plans with this and the
// aim ghost previews with it, so prediction and reality share one rulebook.
// Returns the final cloned stones plus the thrown stone's resting spot.
export function simulateShot(stones, team, aimY, speed, turn, sweepPlan) {
  const sim = stones.filter((s) => s.inPlay).map(cloneStone);
  const thrown = makeStone(team, SHEET.hackX, 0);
  const dx = SHEET.teeX - SHEET.hackX;
  const angle = Math.atan2(aimY, dx);
  thrown.vx = Math.cos(angle) * speed;
  thrown.vy = Math.sin(angle) * speed;
  thrown.turn = turn;
  thrown.moving = true;
  thrown.delivered = true;
  sim.push(thrown);
  const dt = 1 / 120;
  for (let t = 0; t < 30; t += dt) {
    const sweeping = sweepPlan ? sweepPlan(thrown, t) : false;
    stepStones(sim, dt, sweeping ? thrown.id : -1, null);
    if (allStill(sim)) break;
  }
  settleStones(sim, null);
  return { stones: sim, thrown };
}
