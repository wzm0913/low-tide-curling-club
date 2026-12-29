// Low Tide Curling Club — sheet geometry, teams and shot weights.
// The sheet runs left (hack) to right (house) in world units, roughly metres,
// shortened a little from a full sheet so the house reads clearly on screen.

export const SHEET = {
  length: 30,            // hack end to back boards
  halfWidth: 2.8,        // centre line to side line
  hackX: 1.6,            // where every delivery starts
  nearHogX: 5.2,         // release must happen before here (flavour line)
  farHogX: 21.8,         // a stone must fully cross this to stay in play
  teeX: 26.2,            // centre of the house
  backLineX: 28.4,       // fully past this and the stone is gone
  houseRadii: [2.2, 1.47, 0.73, 0.24], // 12ft, 8ft, 4ft, button
  stoneRadius: 0.24,
  guardZoneBackX: 26.2,  // free guard zone: far hog line to tee line
};

export const TEAMS = [
  { id: 0, name: 'CORAL', short: 'YOU', handle: '#ff7a1a', handleDark: '#c2540a', glow: '#ffb27a' },
  { id: 1, name: 'KELP', short: 'KELP', handle: '#0e9b8a', handleDark: '#076e61', glow: '#7fe3d4' },
];

// Ice behaviour. Friction is a plain deceleration; curl is a sideways pull
// that grows as the stone slows, the way a real stone bends late.
export const ICE = {
  friction: 1.12,        // units/s^2 on untouched pebble
  sweptFriction: 1.01,   // while the brush is working ahead of the stone
  curlPull: 0.115,       // sideways accel scale at full bend
  sweptCurlFactor: 0.35, // sweeping mostly straightens the line
  stopSpeed: 0.045,      // below this a stone is at rest
  restitution: 0.92,     // stone-on-stone liveliness
};

// Named weights the meter is divided into, slowest to heaviest. Speeds are
// release speeds in units/s from the hack; the bands are what the skip calls.
export const WEIGHT_BANDS = [
  { name: 'GUARD', min: 6.3, max: 7.05, blurb: 'stop short of the house' },
  { name: 'DRAW', min: 7.05, max: 7.7, blurb: 'come to rest in the rings' },
  { name: 'HIT & ROLL', min: 7.7, max: 8.8, blurb: 'clip one and roll behind cover' },
  { name: 'TAKEOUT', min: 8.8, max: 11.0, blurb: 'remove a stone, stay or leave' },
  { name: 'PEEL', min: 11.0, max: 12.6, blurb: 'blast everything out' },
];
export const MIN_RELEASE = 5.6;
export const MAX_RELEASE = 12.6;

// Release speed that, unswept and straight, stops a stone at distance d.
export function speedToStopAt(distance) {
  return Math.sqrt(2 * ICE.friction * Math.max(0, distance));
}

export function bandForSpeed(speed) {
  for (const band of WEIGHT_BANDS) if (speed >= band.min && speed < band.max) return band;
  return speed < WEIGHT_BANDS[0].min ? WEIGHT_BANDS[0] : WEIGHT_BANDS[WEIGHT_BANDS.length - 1];
}

export const MATCH = {
  stonesPerEnd: 8,
  defaultEnds: 4,
  endChoices: [2, 4, 6],
  freeGuardStones: 5, // opponent guards are protected until the 5th stone of the end
};

export const DIFFICULTIES = {
  club: { name: 'Club night', aimError: 0.055, weightError: 0.16, sweepSkill: 0.55 },
  league: { name: 'League skip', aimError: 0.032, weightError: 0.09, sweepSkill: 0.8 },
  nationals: { name: 'Nationals', aimError: 0.017, weightError: 0.05, sweepSkill: 0.95 },
};
