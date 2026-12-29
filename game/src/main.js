// Low Tide Curling Club — a harbour rink, two teams, one sheet of ice.
// Full match play against an AI skip (hammer, free guard zone, measured
// ends, extra end if tied), a practice ice with three drills, and staged
// screenshot scenes. Keyboard and mouse, no network, no assets.

import { DIFFICULTIES, MATCH, SHEET, TEAMS } from './config.js';
import {
  allStill, cloneStone, makeStone, settleStones, stepStones, stoneSpeed,
} from './physics.js';
import {
  endComplete, enforceFreeGuardZone, finishEnd, lyingShot, newMatch,
  scoreEnd, snapshotGuards, startEnd, teamToThrow,
} from './match-state.js';
import { aiShouldSweep, planShot, seededRng, suggestShot } from './ai-skip.js';
import { VIEW, renderRinkBackdrop, worldToScreen } from './render-ice.js';
import { SprayParticles, drawAimGuide, drawBrush, drawStone, drawSweepTrails } from './render-stones.js';
import {
  DECK, drawBanner, drawDeliverButton, drawHammerIcon, drawScoreboard,
  drawShotCall, drawTopBar, drawTurnIndicator, drawWeightMeter, wrapText,
} from './render-hud.js';
import { DeliveryInput } from './input-delivery.js';
import { RinkAudio } from './audio.js';
import { buildShotScene } from './shots.js';

const canvas = document.getElementById('rink');
const ctx = canvas.getContext('2d');
const backdrop = renderRinkBackdrop();
const audio = new RinkAudio();
const spray = new SprayParticles();

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

const game = {
  mode: 'menu', // menu | match | practice
  helpOpen: false,
  match: null,
  stones: [],
  phase: 'aim', // aim | sliding | endScored | matchOver | drillDone
  thrownStone: null,
  guardSnapshot: [],
  aiPlan: null,
  aiTimer: 0,
  suggestion: null,
  message: 'Welcome to the harbour sheet.',
  banner: null,
  measure: false,
  sweepingNow: false,
  menuEnds: MATCH.defaultEnds,
  menuDifficulty: 'league',
  practice: null,
  frozen: false, // screenshot scenes hold still
  time: 0,
};

const input = new DeliveryInput(canvas, {
  onDeliver: () => {
    audio.ensureStarted();
    if (game.helpOpen) { game.helpOpen = false; return; }
    if (game.mode === 'menu') { startMatch(); return; }
    if (game.phase === 'aim' && isPlayerTurn()) deliver(0, input.aimY, input.weight, input.turn);
    else if (game.phase === 'endScored') nextEnd();
    else if (game.phase === 'matchOver') toMenu();
    else if (game.phase === 'drillDone') nextDrillAttempt();
  },
  onAcceptCall: () => {
    if (game.suggestion && game.phase === 'aim' && isPlayerTurn()) {
      input.setShot(game.suggestion.aimY, game.suggestion.speed, game.suggestion.turn);
      game.message = `Call accepted: ${game.suggestion.call}. Adjust if you like, then SPACE.`;
      audio.uiClick();
    }
  },
  onKey: (key) => handleKey(key),
  onClick: (action) => handleClick(action),
});

function isPlayerTurn() {
  if (game.mode === 'practice') return true;
  return game.match && teamToThrow(game.match) === 0;
}

function handleKey(key) {
  audio.ensureStarted();
  if (key === 'm') {
    audio.setMuted(!audio.muted);
    game.message = audio.muted ? 'Sound off.' : 'Sound on.';
  } else if (key === 'h') game.helpOpen = !game.helpOpen;
  else if (key === 'escape') {
    if (game.helpOpen) game.helpOpen = false;
    else toMenu();
  } else if (game.mode === 'menu') {
    if (key === '1') game.menuEnds = 2;
    else if (key === '2') game.menuEnds = 4;
    else if (key === '3') game.menuEnds = 6;
    else if (key === 'q') cycleDifficulty();
    else if (key === 'p') startPractice();
    else if (key === 'enter') startMatch();
  } else if (key === 'r' && game.mode === 'practice') startPractice();
}

function cycleDifficulty() {
  const order = Object.keys(DIFFICULTIES);
  const next = order[(order.indexOf(game.menuDifficulty) + 1) % order.length];
  game.menuDifficulty = next;
}

function handleClick(action) {
  audio.ensureStarted();
  audio.uiClick();
  if (action === 'deliver') input.hooks.onDeliver();
  else if (action.startsWith('turn:')) input.turn = Number(action.split(':')[1]);
  else if (action === 'accept-call') input.hooks.onAcceptCall();
  else if (action === 'start-match') startMatch();
  else if (action === 'start-practice') startPractice();
  else if (action === 'help') game.helpOpen = true;
  else if (action.startsWith('ends:')) game.menuEnds = Number(action.split(':')[1]);
  else if (action === 'difficulty') cycleDifficulty();
  else if (action === 'menu') toMenu();
}

function toMenu() {
  game.mode = 'menu';
  game.match = null;
  game.stones = buildShotScene('cover').stones;
  game.phase = 'aim';
  game.banner = null;
  game.message = 'Pick your match, or warm up on the practice ice.';
}

function startMatch() {
  game.mode = 'match';
  game.match = newMatch(game.menuEnds, game.menuDifficulty);
  game.stones = [];
  game.banner = null;
  game.measure = false;
  beginTurn();
  game.message = `End 1. You hold the hammer — Kelp throws first. ${DIFFICULTIES[game.menuDifficulty].name} across the sheet.`;
}

function beginTurn() {
  game.phase = 'aim';
  game.thrownStone = null;
  game.aiPlan = null;
  game.suggestion = null;
  if (game.mode === 'match' && !isPlayerTurn()) {
    game.aiTimer = 1.0;
    game.message = 'Kelp’s skip is reading the house…';
  } else if (game.mode === 'match') {
    game.suggestion = suggestShot(game.match, game.stones, 0);
    if (game.suggestion) {
      input.setShot(game.suggestion.aimY, game.suggestion.speed, game.suggestion.turn);
    }
    const left = MATCH.stonesPerEnd - game.match.stonesThrown[0];
    game.message = left === 1 && game.match.hammer === 0
      ? 'Last stone, hammer in hand. This is the one the end was built for.'
      : 'Your stone. The skip has called one — C accepts, or play your own.';
  }
}

function deliver(team, aimY, speed, turn) {
  const stone = makeStone(team, SHEET.hackX, 0);
  const angle = Math.atan2(aimY, SHEET.teeX - SHEET.hackX);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.turn = turn;
  stone.moving = true;
  stone.delivered = true;
  stone.trail = [{ x: stone.x, y: stone.y, swept: false }];
  game.stones.push(stone);
  game.thrownStone = stone;
  game.guardSnapshot = game.mode === 'match' ? snapshotGuards(game.stones, team) : [];
  if (game.mode === 'match') game.match.stonesThrown[team]++;
  game.phase = 'sliding';
  game.banner = null;
  audio.releaseWhoosh();
  game.message = team === 0
    ? 'Away it goes. Hold SPACE to sweep — carry it farther, straighten the line.'
    : 'Kelp delivers. Watch the line they chose.';
}

function settleDelivery() {
  audio.stopSlide();
  const events = [];
  settleStones(game.stones, events);
  if (game.mode === 'practice') {
    scoreDrillAttempt();
    return;
  }
  const violation = enforceFreeGuardZone(game.stones, game.thrownStone, game.guardSnapshot, game.match);
  if (violation) game.message = violation;
  game.thrownStone = null;

  if (endComplete(game.match)) {
    const outcome = finishEnd(game.match, game.stones);
    const result = game.match.lastEndResult;
    game.measure = true;
    if (outcome === 'over') {
      game.phase = 'matchOver';
      const won = game.match.winner === 0;
      game.banner = {
        title: won ? 'YOU WIN THE MATCH' : 'KELP TAKES IT',
        sub: `Final ${game.match.totals[0]} — ${game.match.totals[1]} · SPACE for the clubhouse`,
      };
      audio.crowdCheer(won);
    } else {
      game.phase = 'endScored';
      if (result.team === -1) {
        game.banner = { title: 'BLANK END', sub: 'Nobody scores · hammer stays where it was' };
        game.message = 'Blank end. SPACE for the next end.';
      } else {
        const who = result.team === 0 ? 'YOU SCORE' : 'KELP SCORES';
        game.banner = {
          title: `${who} ${result.points}`,
          sub: outcome === 'extra'
            ? 'Level after the last end — one extra end decides it'
            : `Hammer passes to ${game.match.hammer === 0 ? 'you' : 'Kelp'}`,
        };
        game.message = 'Measured and agreed. SPACE for the next end.';
        audio.crowdCheer(result.team === 0 && result.points >= 2);
      }
    }
    return;
  }
  const shot = lyingShot(game.stones);
  if (!violation) {
    game.message = shot.team === -1
      ? 'House still empty.'
      : shot.team === 0 ? `You lie ${shot.count}.` : `Kelp lies ${shot.count}.`;
  }
  beginTurn();
}

function nextEnd() {
  game.stones = [];
  game.banner = null;
  game.measure = false;
  startEnd(game.match);
  beginTurn();
  game.message = game.match.extraEnd
    ? 'Extra end. Winner takes the match.'
    : `End ${game.match.end}. ${game.match.hammer === 0 ? 'You hold' : 'Kelp holds'} the hammer.`;
}

// ---- Practice ice -------------------------------------------------------

const DRILLS = [
  {
    name: 'Draw to the button',
    brief: 'Empty house. Finish as close to the button as you can.',
    setup: () => [],
    score: (thrown) => {
      if (!thrown.inPlay) return { points: 0, note: 'Out of play — no points.' };
      const d = Math.hypot(thrown.x - SHEET.teeX, thrown.y);
      if (d <= 0.3) return { points: 10, note: 'On the button. The harbour approves.' };
      if (d <= SHEET.houseRadii[2]) return { points: 7, note: 'Four-foot. A scoring stone anywhere.' };
      if (d <= SHEET.houseRadii[1]) return { points: 4, note: 'Eight-foot. In the house, at least.' };
      if (d <= SHEET.houseRadii[0] + SHEET.stoneRadius) return { points: 2, note: 'Just in. Weight was shy or heavy.' };
      return { points: 0, note: 'Missed the house entirely.' };
    },
  },
  {
    name: 'Takeout and stay',
    brief: 'Kelp sits on the tee behind a guard. Remove it and stay in the house.',
    setup: () => {
      const target = makeStone(1, SHEET.teeX, 0.1);
      const guard = makeStone(1, SHEET.teeX - 3.2, -0.85);
      target.delivered = guard.delivered = true;
      guard.guard = true;
      return [target, guard];
    },
    score: (thrown, stones) => {
      const targetGone = !stones.some((s) => s.team === 1 && s.inPlay && Math.hypot(s.x - SHEET.teeX, s.y) < 1.2);
      const stayed = thrown.inPlay && Math.hypot(thrown.x - SHEET.teeX, thrown.y) <= SHEET.houseRadii[0];
      if (targetGone && stayed) return { points: 10, note: 'Hit and stay. Textbook.' };
      if (targetGone) return { points: 6, note: 'Removed, but you rolled out too.' };
      return { points: 0, note: 'Kelp still owns the tee.' };
    },
  },
  {
    name: 'Bury it behind the guard',
    brief: 'Your guard is up, Kelp lies shot. Draw in behind cover and take shot.',
    setup: () => {
      const guard = makeStone(0, SHEET.teeX - 3.3, 0.45);
      const kelp = makeStone(1, SHEET.teeX + 0.55, -0.5);
      guard.delivered = kelp.delivered = true;
      guard.guard = true;
      return [guard, kelp];
    },
    score: (thrown, stones) => {
      const scored = scoreEnd(stones);
      const buried = thrown.inPlay && thrown.x > SHEET.teeX - 1.6 && Math.abs(thrown.y - 0.45) < 0.8;
      if (scored.team === 0 && buried) return { points: 10, note: 'Buried and lying shot. Kelp must come through the guard.' };
      if (scored.team === 0) return { points: 6, note: 'Shot stone, but sitting open.' };
      if (thrown.inPlay && Math.hypot(thrown.x - SHEET.teeX, thrown.y) <= SHEET.houseRadii[0]) {
        return { points: 3, note: 'In the house, still second.' };
      }
      return { points: 0, note: 'Never threatened. More weight, or trust the curl.' };
    },
  },
];

function startPractice() {
  game.mode = 'practice';
  game.match = null;
  game.practice = { drill: 0, attempt: 1, total: 0, lastNote: '' };
  setupDrill();
}

function setupDrill() {
  const drill = DRILLS[game.practice.drill];
  game.stones = drill.setup();
  game.phase = 'aim';
  game.banner = null;
  game.measure = false;
  game.suggestion = null;
  input.setShot(0, 7.45, 1);
  game.message = `${drill.name} — attempt ${game.practice.attempt} of 3. ${drill.brief}`;
}

function scoreDrillAttempt() {
  const drill = DRILLS[game.practice.drill];
  const result = drill.score(game.thrownStone, game.stones);
  game.practice.total += result.points;
  game.practice.lastNote = result.note;
  game.phase = 'drillDone';
  game.banner = { title: `+${result.points} POINTS`, sub: result.note };
  game.message = 'SPACE for the next stone.';
  if (result.points >= 7) audio.crowdCheer(result.points >= 10);
  game.thrownStone = null;
}

function nextDrillAttempt() {
  const p = game.practice;
  if (p.attempt < 3) {
    p.attempt++;
    setupDrill();
    return;
  }
  if (p.drill < DRILLS.length - 1) {
    p.drill++;
    p.attempt = 1;
    setupDrill();
    return;
  }
  const grade = p.total >= 70 ? 'League skip material'
    : p.total >= 45 ? 'Club regular, nearly there'
      : p.total >= 25 ? 'Harbour hopeful'
        : 'The ice is honest; keep practising';
  game.banner = { title: `PRACTICE ${p.total} / 90`, sub: `${grade} · R to run it again · ESC for menu` };
  game.phase = 'drillDone';
  game.practice = { drill: 0, attempt: 0, total: 0, lastNote: '' };
  game.message = 'Practice complete.';
}

// ---- Prediction ghost ---------------------------------------------------

let predictionCache = { key: '', value: null };
function predictedShot() {
  const key = `${input.aimY.toFixed(3)}|${input.weight.toFixed(3)}|${input.turn}|${game.stones.length}`;
  if (predictionCache.key === key) return predictionCache.value;
  const sim = game.stones.filter((s) => s.inPlay).map(cloneStone);
  const thrown = makeStone(0, SHEET.hackX, 0);
  const angle = Math.atan2(input.aimY, SHEET.teeX - SHEET.hackX);
  thrown.vx = Math.cos(angle) * input.weight;
  thrown.vy = Math.sin(angle) * input.weight;
  thrown.turn = input.turn;
  thrown.moving = true;
  sim.push(thrown);
  const path = [];
  for (let t = 0; t < 30; t += 1 / 120) {
    stepStones(sim, 1 / 120, -1, null);
    if (path.length === 0 || Math.hypot(thrown.x - path[path.length - 1].x, thrown.y - path[path.length - 1].y) > 0.35) {
      path.push({ x: thrown.x, y: thrown.y });
    }
    if (allStill(sim)) break;
  }
  settleStones(sim, null);
  const value = { path, rest: thrown };
  predictionCache = { key, value };
  return value;
}

// ---- Update -------------------------------------------------------------

function update(dt) {
  game.time += dt;
  spray.update(dt);
  if (game.frozen || game.helpOpen) return;

  if (game.mode === 'match' && game.phase === 'aim' && !isPlayerTurn()) {
    game.aiTimer -= dt;
    if (game.aiTimer <= 0) {
      const rng = seededRng((Date.now() % 100000) + game.match.stonesThrown[1] * 131);
      game.aiPlan = planShot(game.match, game.stones, 1, rng, true);
      if (game.aiPlan) {
        game.message = `Kelp calls: ${game.aiPlan.label.toLowerCase()}.`;
        deliver(1, game.aiPlan.aimY, game.aiPlan.speed, game.aiPlan.turn);
      }
    }
  }

  if (game.phase !== 'sliding') return;
  const thrown = game.thrownStone;
  const sweeping = thrown && thrown.moving && (
    thrown.team === 0 ? input.sweepHeld : aiShouldSweep(game.match, thrown, game.aiPlan)
  );
  game.sweepingNow = Boolean(sweeping);
  if (thrown) thrown.swept = game.sweepingNow;

  const simDt = dt * 1.35; // a touch faster than real time, still stately
  const steps = Math.max(1, Math.round(simDt / (1 / 240)));
  const events = [];
  for (let i = 0; i < steps; i++) {
    stepStones(game.stones, simDt / steps, game.sweepingNow && thrown ? thrown.id : -1, events);
  }
  for (const ev of events) {
    if (ev.type === 'clack') {
      audio.clack(ev.strength);
      spray.burst(ev.x, ev.y, Math.min(26, 8 + ev.strength * 7), 0.7 + ev.strength * 0.25);
    }
  }
  if (thrown && thrown.moving) {
    const last = thrown.trail[thrown.trail.length - 1];
    if (!last || Math.hypot(thrown.x - last.x, thrown.y - last.y) > 0.32) {
      thrown.trail.push({ x: thrown.x, y: thrown.y, swept: game.sweepingNow });
      if (thrown.trail.length > 90) thrown.trail.shift();
    }
    if (game.sweepingNow && Math.random() < 0.7) {
      spray.burst(thrown.x + 0.3, thrown.y, 2, 0.35);
    }
    audio.updateSlide(stoneSpeed(thrown), game.sweepingNow);
  }
  if (allStill(game.stones)) settleDelivery();
}

// ---- Render -------------------------------------------------------------

function render() {
  ctx.drawImage(backdrop, 0, 0);
  input.buttons = [];

  drawSweepTrails(ctx, game.stones);

  const counting = (game.phase === 'endScored' || game.phase === 'matchOver' || game.measure)
    ? scoreEnd(game.stones).counting.map((s) => s.id)
    : [];
  const shotId = (() => {
    const ranked = game.stones.filter((s) => s.inPlay)
      .sort((a, b) => Math.hypot(a.x - SHEET.teeX, a.y) - Math.hypot(b.x - SHEET.teeX, b.y));
    return ranked.length && Math.hypot(ranked[0].x - SHEET.teeX, ranked[0].y) <= SHEET.houseRadii[0] + SHEET.stoneRadius
      ? ranked[0].id : -1;
  })();

  for (const stone of game.stones) {
    if (!stone.inPlay) continue;
    drawStone(ctx, stone, {
      counting: counting.includes(stone.id),
      shotStone: stone.id === shotId && game.phase !== 'aim',
    });
  }

  if (game.measure) drawMeasure();
  spray.draw(ctx);

  const thrown = game.thrownStone || game.stones.find((s) => s.moving);
  if (thrown && thrown.moving) {
    drawBrush(ctx, thrown, game.time, game.sweepingNow || thrown.swept);
    if (game.sweepingNow || thrown.swept) {
      const p = worldToScreen(thrown.x, thrown.y);
      ctx.fillStyle = '#8a5a00';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SWEEPING!', p.x, p.y - 44);
    }
  }

  if (game.phase === 'aim' && isPlayerTurn() && game.mode !== 'menu') {
    drawAimGuide(ctx, { aimY: input.aimY }, predictedShot());
  }

  drawTopBar(ctx, game.match, game.mode);
  if (game.mode === 'match' && game.match) drawScoreboard(ctx, game.match, game.stones);
  else if (game.mode === 'practice') drawPracticePanel();
  else drawMenuPanel();

  if (game.banner) drawBanner(ctx, game.banner.title, game.banner.sub);
  drawDeck();
  if (game.helpOpen) drawHelp();
}

function drawMeasure() {
  const tee = worldToScreen(SHEET.teeX, 0);
  const ranked = game.stones.filter((s) => s.inPlay)
    .sort((a, b) => Math.hypot(a.x - SHEET.teeX, a.y) - Math.hypot(b.x - SHEET.teeX, b.y));
  for (const s of ranked.slice(0, 3)) {
    const p = worldToScreen(s.x, s.y);
    ctx.strokeStyle = s.team === 0 ? 'rgba(255,122,26,0.9)' : 'rgba(14,155,138,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(tee.x, tee.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const d = Math.hypot(s.x - SHEET.teeX, s.y);
    ctx.fillStyle = '#12303e';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const lx = tee.x + (p.x - tee.x) * 1.45;
    const ly = tee.y + (p.y - tee.y) * 1.45 - 8;
    ctx.fillText(`${d.toFixed(2)}m`, lx, ly);
  }
}

function drawDeck() {
  ctx.fillStyle = 'rgba(6,26,36,0.96)';
  ctx.fillRect(DECK.x, DECK.y, DECK.w, DECK.h);
  ctx.strokeStyle = 'rgba(244,232,207,0.3)';
  ctx.beginPath();
  ctx.moveTo(0, DECK.y);
  ctx.lineTo(DECK.w, DECK.y);
  ctx.stroke();

  const call = game.mode === 'practice'
    ? DRILLS[game.practice ? game.practice.drill : 0].brief
    : game.suggestion
      ? game.suggestion.call
      : game.mode === 'menu'
        ? 'Four ends, eight stones each, hammer decides'
        : 'Kelp is thinking…';
  drawShotCall(ctx, call, 22, DECK.y + 16, 372);
  if (game.suggestion && game.phase === 'aim' && isPlayerTurn()) {
    input.buttons.push({ x: 22, y: DECK.y + 16, w: 372, h: 74, action: 'accept-call' });
  }
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '600 14.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  wrapText(ctx, game.message, 22, DECK.y + 116, 372, 19);

  drawWeightMeter(ctx, input.weight, game.suggestion ? game.suggestion.speed : null, 424, DECK.y + 36, 470);
  const turnRects = drawTurnIndicator(ctx, input.turn, 424, DECK.y + 112);
  for (const r of turnRects) input.buttons.push({ ...r, action: `turn:${r.turn}` });

  const canDeliver = (game.phase === 'aim' && isPlayerTurn() && game.mode !== 'menu')
    || game.phase === 'endScored' || game.phase === 'matchOver' || game.phase === 'drillDone';
  const label = game.phase === 'endScored' ? 'NEXT END  ␣'
    : game.phase === 'matchOver' ? 'CLUBHOUSE  ␣'
      : game.phase === 'drillDone' ? 'NEXT STONE  ␣'
        : 'DELIVER  ␣';
  const btn = drawDeliverButton(ctx, 1040, DECK.y + 30, canDeliver, label);
  input.buttons.push({ ...btn, action: 'deliver' });
  ctx.fillStyle = 'rgba(244,232,207,0.8)';
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(game.phase === 'sliding' ? 'HOLD SPACE TO SWEEP' : 'then hold SPACE to sweep', 1138, DECK.y + 104);
  ctx.fillText(audio.muted ? 'M — sound off' : 'M — sound on', 1138, DECK.y + 126);
}

function drawMenuPanel() {
  const x = 972, y = 76, w = 292, h = 472;
  ctx.fillStyle = 'rgba(8,32,42,0.9)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,232,207,0.35)';
  ctx.stroke();
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '700 19px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('TONIGHT AT LOW TIDE', x + 18, y + 38);
  ctx.font = '600 13.5px system-ui, sans-serif';
  wrapText(ctx, 'You skip Coral (orange). Kelp (teal) has the other end of the sheet. Closest stone scores; only the closest team counts.', x + 18, y + 64, w - 36, 19);

  let cy = y + 148;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('MATCH LENGTH  (1 / 2 / 3)', x + 18, cy);
  cy += 12;
  MATCH.endChoices.forEach((ends, i) => {
    const bx = x + 18 + i * 86;
    const active = game.menuEnds === ends;
    ctx.fillStyle = active ? '#ff7a1a' : 'rgba(244,232,207,0.14)';
    ctx.beginPath();
    ctx.roundRect(bx, cy, 78, 38, 8);
    ctx.fill();
    ctx.fillStyle = active ? '#fff' : '#f4e8cf';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${ends} ENDS`, bx + 39, cy + 24);
    input.buttons.push({ x: bx, y: cy, w: 78, h: 38, action: `ends:${ends}` });
  });
  cy += 66;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('KELP SKIP  (Q to change)', x + 18, cy);
  cy += 12;
  ctx.fillStyle = 'rgba(244,232,207,0.14)';
  ctx.beginPath();
  ctx.roundRect(x + 18, cy, w - 36, 38, 8);
  ctx.fill();
  ctx.fillStyle = TEAMS[1].glow;
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(DIFFICULTIES[game.menuDifficulty].name, x + w / 2, cy + 24);
  input.buttons.push({ x: x + 18, y: cy, w: w - 36, h: 38, action: 'difficulty' });
  cy += 62;

  const bigButton = (label, action, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x + 18, cy, w - 36, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, cy + 29);
    input.buttons.push({ x: x + 18, y: cy, w: w - 36, h: 44, action });
    cy += 54;
  };
  bigButton('PLAY THE MATCH  ␣', 'start-match', '#2e9e6b');
  bigButton('PRACTICE ICE  P', 'start-practice', '#2563a8');
  bigButton('HOW TO PLAY  H', 'help', 'rgba(244,232,207,0.2)');
}

function drawPracticePanel() {
  const x = 972, y = 76, w = 292, h = 472;
  ctx.fillStyle = 'rgba(8,32,42,0.9)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,232,207,0.35)';
  ctx.stroke();
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '700 18px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('PRACTICE ICE', x + 18, y + 38);
  let cy = y + 74;
  DRILLS.forEach((drill, i) => {
    const active = game.practice && game.practice.drill === i;
    ctx.fillStyle = active ? '#ffc440' : 'rgba(244,232,207,0.75)';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(`${i + 1}. ${drill.name}`, x + 18, cy);
    ctx.font = '600 12.5px system-ui, sans-serif';
    cy = wrapText(ctx, drill.brief, x + 18, cy + 20, w - 36, 17) + 30;
  });
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(`SCORE  ${game.practice ? game.practice.total : 0} / 90`, x + 18, y + h - 64);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('R — restart drills · ESC — menu', x + 18, y + h - 36);
}

function drawHelp() {
  ctx.fillStyle = 'rgba(4,18,26,0.82)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 290, y = 70, w = 700, h = 580;
  ctx.fillStyle = '#0d2e3a';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,232,207,0.5)';
  ctx.stroke();
  ctx.fillStyle = '#ffc440';
  ctx.font = '700 28px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('How curling works at Low Tide', x + 36, y + 52);
  const lines = [
    ['The end', 'Eight stones each, alternating. Kelp throws first when you hold the hammer — last stone is a real advantage.'],
    ['Scoring', 'Only the team with the stone closest to the button scores, one point per stone closer than the other team’s best. Blank end: nobody scores, hammer stays.'],
    ['Hammer', 'Score and you give the hammer up. Force Kelp to one, or blank the end, and the hammer comes back to you.'],
    ['Free guard zone', 'Before the fifth stone, an opponent guard between hog line and tee cannot be removed. Break it and your stone comes off, the guard goes back.'],
    ['Delivery', 'Mouse aims the broom. A/D pick in-turn or out-turn — the stone bends late, more as it slows. W/S or wheel sets weight: guard, draw, hit & roll, takeout, peel. SPACE delivers.'],
    ['Sweeping', 'Hold SPACE (or mouse) while your stone slides. Sweeping carries it farther and straightens the line. The glossy trail shows where the brush has been.'],
    ['The call', 'Your skip suggests a shot every turn. Press C to accept it, then adjust line or weight if you see something better.'],
    ['Keys', 'M mute · H help · ESC menu · P practice from the menu.'],
  ];
  let cy = y + 92;
  for (const [head, body] of lines) {
    ctx.fillStyle = '#ffb27a';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(head, x + 36, cy);
    ctx.fillStyle = '#f4e8cf';
    ctx.font = '600 14px system-ui, sans-serif';
    cy = wrapText(ctx, body, x + 190, cy, w - 226, 19) + 26;
  }
  ctx.fillStyle = 'rgba(244,232,207,0.75)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('Press H or SPACE to close.', x + 36, y + h - 28);
}

// ---- Boot ---------------------------------------------------------------

if (shotName) {
  const scene = buildShotScene(shotName);
  game.mode = 'match';
  game.match = scene.match;
  game.stones = scene.stones;
  game.phase = scene.phase;
  game.banner = scene.banner || null;
  game.measure = Boolean(scene.measure);
  game.sweepingNow = Boolean(scene.sweeping);
  game.message = scene.message;
  game.suggestion = { call: scene.call, speed: scene.suggestedSpeed, aimY: scene.aim ? scene.aim.aimY : 0, turn: scene.turn };
  input.setShot(scene.aim ? scene.aim.aimY : 0, scene.weight, scene.turn);
  game.frozen = true;
  if (scene.sprayAt) {
    const rng = seededRng(7);
    for (let i = 0; i < 30; i++) {
      spray.burst(scene.sprayAt.x, scene.sprayAt.y, 1, 0.5 + rng() * 0.8);
    }
    spray.update(0.16);
  }
} else {
  toMenu();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
