// Match flow: ends, hammer, free guard zone and proper curling scoring.
// Only the team with the stone closest to the button scores, and only its
// stones that sit closer than the other team's best stone count.

import { MATCH, SHEET } from './config.js';
import { distToTee, inHouse } from './physics.js';

export function newMatch(totalEnds, difficulty) {
  return {
    totalEnds,
    difficulty,
    end: 1,
    extraEnd: false,
    hammer: 0,               // team throwing last this end; player starts with it
    scores: [[], []],        // per-end points, indexed by team
    totals: [0, 0],
    stonesThrown: [0, 0],    // this end
    turnTeam: 1,             // non-hammer team throws first
    phase: 'aim',            // aim | sliding | endScored | matchOver
    lastEndResult: null,
    winner: -1,
    message: '',
  };
}

// Whose stone is it, given hammer and how many each side has thrown?
export function teamToThrow(match) {
  const first = 1 - match.hammer;
  const thrown = match.stonesThrown[0] + match.stonesThrown[1];
  return thrown % 2 === 0 ? first : match.hammer;
}

export function stonesLeft(match, team) {
  return MATCH.stonesPerEnd - match.stonesThrown[team];
}

export function endComplete(match) {
  return match.stonesThrown[0] >= MATCH.stonesPerEnd &&
         match.stonesThrown[1] >= MATCH.stonesPerEnd;
}

// Stones in the house, closest first, each tagged with its distance.
export function houseRanking(stones) {
  return stones
    .filter((s) => s.inPlay && inHouse(s))
    .map((s) => ({ stone: s, dist: distToTee(s) }))
    .sort((a, b) => a.dist - b.dist);
}

// Score the end as it stands. Returns { team, points, counting } where team
// is -1 for a blank end (nobody in the house, or an exact tie for shot).
export function scoreEnd(stones) {
  const ranked = houseRanking(stones);
  if (ranked.length === 0) return { team: -1, points: 0, counting: [] };
  const best = ranked[0];
  const rivalBest = ranked.find((r) => r.stone.team !== best.stone.team);
  const limit = rivalBest ? rivalBest.dist : Infinity;
  const counting = ranked.filter((r) => r.stone.team === best.stone.team && r.dist < limit);
  return { team: best.stone.team, points: counting.length, counting: counting.map((r) => r.stone) };
}

// Who is lying shot right now, and by how much? Used by the HUD and the AI.
export function lyingShot(stones) {
  const ranked = houseRanking(stones);
  if (ranked.length === 0) return { team: -1, count: 0, bestDist: Infinity };
  const scored = scoreEnd(stones);
  return { team: scored.team, count: scored.points, bestDist: ranked[0].dist };
}

// Free guard zone: before the fifth stone of the end, an opponent guard may
// not be removed from play. If a delivery does it anyway, the delivered stone
// is taken off and the guard is put back where it sat (simplified restore).
export function guardProtectionActive(match) {
  const thrown = match.stonesThrown[0] + match.stonesThrown[1];
  return thrown < MATCH.freeGuardStones;
}

export function snapshotGuards(stones, forTeam) {
  return stones
    .filter((s) => s.inPlay && s.guard && s.team !== forTeam)
    .map((s) => ({ id: s.id, x: s.x, y: s.y }));
}

export function enforceFreeGuardZone(stones, thrownStone, guardSnapshot, match) {
  if (!guardProtectionActive(match)) return null;
  for (const snap of guardSnapshot) {
    const guard = stones.find((s) => s.id === snap.id);
    if (guard && !guard.inPlay) {
      // Violation: restore the guard, remove the delivered stone.
      guard.inPlay = true;
      guard.x = snap.x; guard.y = snap.y;
      guard.vx = 0; guard.vy = 0; guard.moving = false;
      thrownStone.inPlay = false;
      thrownStone.moving = false;
      return 'Free guard zone: that guard was protected. Stone removed, guard restored.';
    }
  }
  return null;
}

// Close out the end: record the score, move the hammer (scoring team gives
// it up; a blank end keeps it where it was), and decide what comes next.
export function finishEnd(match, stones) {
  const result = scoreEnd(stones);
  match.scores[0].push(result.team === 0 ? result.points : 0);
  match.scores[1].push(result.team === 1 ? result.points : 0);
  match.totals[0] += result.team === 0 ? result.points : 0;
  match.totals[1] += result.team === 1 ? result.points : 0;
  match.lastEndResult = result;
  if (result.team !== -1) match.hammer = 1 - result.team;

  const playedEnds = match.scores[0].length;
  if (playedEnds >= match.totalEnds) {
    if (match.totals[0] === match.totals[1]) {
      match.extraEnd = true;
      match.end = playedEnds + 1;
      return 'extra';
    }
    match.winner = match.totals[0] > match.totals[1] ? 0 : 1;
    match.phase = 'matchOver';
    return 'over';
  }
  match.end = playedEnds + 1;
  return 'next';
}

export function startEnd(match) {
  match.stonesThrown = [0, 0];
  match.turnTeam = 1 - match.hammer;
  match.phase = 'aim';
  match.lastEndResult = null;
}

export function endLabel(match) {
  return match.extraEnd ? 'EXTRA END' : `END ${match.end} OF ${match.totalEnds}`;
}

// A one-line summary of the match situation for the HUD ticker.
export function situationLine(match, stones) {
  const shot = lyingShot(stones);
  const hammerName = match.hammer === 0 ? 'you hold the hammer' : 'Kelp holds the hammer';
  if (shot.team === -1) return `House empty · ${hammerName}`;
  const who = shot.team === 0 ? 'You lie' : 'Kelp lies';
  return `${who} ${shot.count} · ${hammerName}`;
}

export { SHEET };
