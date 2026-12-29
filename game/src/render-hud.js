// Heads-up display: top score bar, the end-by-end scoreboard in the sport's
// own spirit, hammer and stones-remaining, the weight meter with its named
// bands, and the skip's shot call. Drawn big enough to read at a glance.

import { MATCH, TEAMS, WEIGHT_BANDS, MAX_RELEASE, MIN_RELEASE, bandForSpeed } from './config.js';
import { VIEW } from './render-ice.js';
import { endLabel, lyingShot, stonesLeft } from './match-state.js';

export const PANEL = { x: 972, y: 76, w: 292, h: 472 };
export const DECK = { x: 0, y: 556, w: 1280, h: 164 };

function panelBox(ctx, x, y, w, h, fill = 'rgba(8,32,42,0.88)') {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,232,207,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

// A little curling hammer glyph: handle and head, no emoji needed.
export function drawHammerIcon(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.fillStyle = color;
  ctx.fillRect(-size * 0.11, -size * 0.1, size * 0.22, size * 0.95);
  ctx.beginPath();
  ctx.roundRect(-size * 0.52, -size * 0.55, size * 1.04, size * 0.48, size * 0.12);
  ctx.fill();
  ctx.restore();
}

export function drawTopBar(ctx, match, mode) {
  ctx.fillStyle = 'rgba(6,26,36,0.96)';
  ctx.fillRect(0, 0, VIEW.width, 64);
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '700 21px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('LOW TIDE CURLING CLUB', 22, 40);

  if (mode === 'practice') {
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRACTICE ICE', 640, 40);
    return;
  }
  if (!match) return;

  // Centre: end and hammer, the two facts a curler checks first.
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const centre = endLabel(match);
  ctx.fillText(centre, 560, 40);
  drawHammerIcon(ctx, 668, 30, 26, '#ffc440');
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = TEAMS[match.hammer].glow;
  ctx.textAlign = 'left';
  ctx.fillText(`HAMMER: ${match.hammer === 0 ? 'YOU' : 'KELP'}`, 688, 40);

  // Right: the score, team-coloured.
  ctx.textAlign = 'right';
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillStyle = TEAMS[0].glow;
  ctx.fillText(`YOU ${match.totals[0]}`, 1136, 42);
  ctx.fillStyle = '#f4e8cf';
  ctx.fillText('—', 1162, 42);
  ctx.fillStyle = TEAMS[1].glow;
  ctx.fillText(`${match.totals[1]} KELP`, 1258, 42);
}

// End-by-end grid like the board at a real rink, totals on the right,
// hammer marked under the team that holds it.
export function drawScoreboard(ctx, match, stones) {
  panelBox(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  const x = PANEL.x + 16;
  let y = PANEL.y + 34;
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '700 16px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('SCOREBOARD', x, y);
  y += 14;

  const ends = Math.max(match.totalEnds, match.scores[0].length);
  const colW = Math.min(34, (PANEL.w - 108) / Math.max(ends, 1));
  const gridX = x + 58;
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(244,232,207,0.7)';
  ctx.textAlign = 'center';
  for (let e = 0; e < ends; e++) ctx.fillText(String(e + 1), gridX + e * colW + colW / 2, y + 12);
  ctx.fillText('TOT', gridX + ends * colW + 20, y + 12);

  [0, 1].forEach((team) => {
    const rowY = y + 20 + team * 40;
    ctx.fillStyle = TEAMS[team].handle;
    ctx.beginPath();
    ctx.arc(x + 8, rowY + 13, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4e8cf';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(team === 0 ? 'YOU' : 'KELP', x + 21, rowY + 18);
    for (let e = 0; e < ends; e++) {
      const cx = gridX + e * colW;
      ctx.strokeStyle = 'rgba(244,232,207,0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx, rowY, colW - 3, 30);
      const val = match.scores[team][e];
      if (val !== undefined) {
        ctx.fillStyle = val > 0 ? '#ffc440' : 'rgba(244,232,207,0.45)';
        ctx.font = '800 17px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(val), cx + (colW - 3) / 2, rowY + 21);
      } else if (e === match.scores[team].length && match.phase !== 'matchOver' && match.phase !== 'endScored') {
        ctx.fillStyle = 'rgba(244,232,207,0.35)';
        ctx.beginPath();
        ctx.arc(cx + (colW - 3) / 2, rowY + 15, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = TEAMS[team].glow;
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(match.totals[team]), gridX + ends * colW + 20, rowY + 22);
    if (match.hammer === team) {
      drawHammerIcon(ctx, gridX + ends * colW + 42, rowY + 14, 17, '#ffc440');
    }
  });

  y += 20 + 2 * 40 + 26;
  const shot = lyingShot(stones);
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const shotText = shot.team === -1
    ? 'House empty — first in counts'
    : shot.team === 0
      ? `You lie ${shot.count} — protect it`
      : `Kelp lies ${shot.count} — change it`;
  ctx.fillText(shotText, x, y);
  y += 26;

  // Stones remaining as handle-coloured pips.
  [0, 1].forEach((team) => {
    ctx.fillStyle = 'rgba(244,232,207,0.8)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(team === 0 ? 'YOUR STONES' : 'KELP STONES', x, y + 4);
    const left = stonesLeft(match, team);
    for (let i = 0; i < MATCH.stonesPerEnd; i++) {
      const px = x + 104 + i * 20;
      ctx.beginPath();
      ctx.arc(px, y, 7, 0, Math.PI * 2);
      ctx.fillStyle = i < left ? TEAMS[team].handle : 'rgba(244,232,207,0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.stroke();
    }
    y += 30;
  });

  y += 6;
  ctx.fillStyle = 'rgba(244,232,207,0.75)';
  ctx.font = '600 12.5px system-ui, sans-serif';
  const lines = [
    'Mouse — aim the broom',
    'A / D — in-turn / out-turn',
    'W / S or wheel — weight',
    'SPACE — deliver, then hold to sweep',
    'C — accept the skip’s call',
    'M — mute · H — how to play',
  ];
  for (const line of lines) {
    ctx.fillText(line, x, y);
    y += 20;
  }
}

// The weight meter: named bands from guard to peel, needle on your weight,
// the skip's suggested weight marked when a call is on the table.
export function drawWeightMeter(ctx, weight, suggestedSpeed, x, y, w) {
  const h = 30;
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`WEIGHT — ${bandForSpeed(weight).name}`, x, y - 8);
  const span = MAX_RELEASE - MIN_RELEASE;
  const bandColors = ['#3f7f9e', '#2e9e6b', '#c9a227', '#d2691e', '#b03a2e'];
  WEIGHT_BANDS.forEach((band, i) => {
    const bx = x + ((band.min - MIN_RELEASE) / span) * w;
    const bw = ((band.max - band.min) / span) * w;
    ctx.fillStyle = bandColors[i];
    ctx.beginPath();
    ctx.roundRect(bx + 1, y, bw - 2, h, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = '800 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (bw > 38) ctx.fillText(band.name, bx + bw / 2, y + 19);
  });
  if (suggestedSpeed) {
    const sx = x + ((suggestedSpeed - MIN_RELEASE) / span) * w;
    ctx.fillStyle = '#ffc440';
    ctx.beginPath();
    ctx.moveTo(sx, y - 4);
    ctx.lineTo(sx - 6, y - 14);
    ctx.lineTo(sx + 6, y - 14);
    ctx.closePath();
    ctx.fill();
  }
  const nx = x + ((weight - MIN_RELEASE) / span) * w;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#12303e';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(nx, y - 2);
  ctx.lineTo(nx - 6, y - 13);
  ctx.lineTo(nx + 6, y - 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(nx, y + h + 2);
  ctx.lineTo(nx - 6, y + h + 13);
  ctx.lineTo(nx + 6, y + h + 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(nx, y - 2);
  ctx.lineTo(nx, y + h + 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(244,232,207,0.8)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(bandForSpeed(weight).blurb, x, y + h + 20);
}

export function drawShotCall(ctx, call, x, y, w) {
  panelBox(ctx, x, y, w, 74, 'rgba(58,38,10,0.9)');
  ctx.fillStyle = '#ffc440';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SKIP’S CALL  (C to accept)', x + 14, y + 22);
  ctx.fillStyle = '#fff6e0';
  ctx.font = '700 17px system-ui, sans-serif';
  wrapText(ctx, call || '—', x + 14, y + 47, w - 28, 20);
}

export function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text).split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

export function drawBanner(ctx, title, sub) {
  const w = 560, h = sub ? 104 : 76;
  const x = (VIEW.width - w) / 2 - 70;
  const y = 96;
  panelBox(ctx, x, y, w, h, 'rgba(8,32,42,0.92)');
  ctx.fillStyle = '#ffc440';
  ctx.font = '800 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, x + w / 2, y + 46);
  if (sub) {
    ctx.fillStyle = '#f4e8cf';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(sub, x + w / 2, y + 76);
  }
}

export function drawTurnIndicator(ctx, turn, x, y) {
  ctx.fillStyle = '#f4e8cf';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TURN', x, y - 8);
  const labels = [
    { turn: 1, text: 'IN-TURN  A', hint: 'bends right late' },
    { turn: -1, text: 'OUT-TURN  D', hint: 'bends left late' },
  ];
  labels.forEach((item, i) => {
    const bx = x + i * 148;
    const active = turn === item.turn;
    ctx.fillStyle = active ? '#ff7a1a' : 'rgba(244,232,207,0.14)';
    ctx.beginPath();
    ctx.roundRect(bx, y, 140, 40, 8);
    ctx.fill();
    ctx.fillStyle = active ? '#ffffff' : 'rgba(244,232,207,0.75)';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(item.text, bx + 12, y + 18);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(item.hint, bx + 12, y + 33);
  });
  return labels.map((item, i) => ({ x: x + i * 148, y, w: 140, h: 40, turn: item.turn }));
}

export function drawDeliverButton(ctx, x, y, enabled, label = 'DELIVER  ␣') {
  ctx.fillStyle = enabled ? '#2e9e6b' : 'rgba(244,232,207,0.16)';
  ctx.beginPath();
  ctx.roundRect(x, y, 196, 52, 10);
  ctx.fill();
  ctx.fillStyle = enabled ? '#ffffff' : 'rgba(244,232,207,0.5)';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + 98, y + 33);
  return { x, y, w: 196, h: 52 };
}
