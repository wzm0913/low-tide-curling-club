// The rink: harbour clubhouse backdrop, boards and banners, pebbled ice,
// painted lines and the house. Everything procedural, drawn once to an
// offscreen canvas per resize so the frame loop stays cheap.

import { SHEET } from './config.js';
import { seededRng } from './ai-skip.js';

// World (sheet units, x hack->house, y across) to screen (1280x720 canvas).
export const VIEW = {
  width: 1280,
  height: 720,
  sheetLeft: 52,
  sheetTop: 218,
  scale: 30.1, // px per world unit
};
VIEW.sheetWidthPx = SHEET.length * VIEW.scale;
VIEW.centreY = VIEW.sheetTop + SHEET.halfWidth * VIEW.scale;

export function worldToScreen(x, y) {
  return {
    x: VIEW.sheetLeft + x * VIEW.scale,
    y: VIEW.centreY + y * VIEW.scale,
  };
}
export function screenToWorld(px, py) {
  return {
    x: (px - VIEW.sheetLeft) / VIEW.scale,
    y: (py - VIEW.centreY) / VIEW.scale,
  };
}

const BANNERS = [
  { text: 'LOW TIDE CURLING CLUB', sub: 'HARBOUR SHEET No.3 · EST. 1962', bg: '#123c4a', fg: '#f4e8cf' },
  { text: 'BRINE & SONS', sub: 'CHANDLERY · ROPE · LANTERNS', bg: '#7a2e22', fg: '#ffe9d6' },
  { text: 'TIDE TABLES DAILY', sub: 'FIRST STONE AT LOW WATER', bg: '#1d5c4d', fg: '#e6f5df' },
];

function drawBackdrop(ctx) {
  // Clubhouse wall: deep harbour teal with plank lines.
  const wall = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  wall.addColorStop(0, '#0d2e3a');
  wall.addColorStop(0.55, '#11404e');
  wall.addColorStop(1, '#0a2530');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let x = 0; x < VIEW.width; x += 46) {
    ctx.beginPath(); ctx.moveTo(x, 64); ctx.lineTo(x, 548); ctx.stroke();
  }
  // Windows with a dusk harbour behind them, gulls as tiny chevrons.
  for (let i = 0; i < 4; i++) {
    const wx = 92 + i * 218, wy = 80, ww = 168, wh = 76;
    const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
    sky.addColorStop(0, '#f2b879');
    sky.addColorStop(0.62, '#e07f5a');
    sky.addColorStop(1, '#33566b');
    ctx.fillStyle = sky;
    ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = 'rgba(20,44,58,0.85)';
    ctx.fillRect(wx, wy + wh - 26, ww, 26); // waterline
    ctx.fillStyle = '#ffe6b0';
    ctx.beginPath(); ctx.arc(wx + ww * 0.72, wy + 34, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,30,40,0.8)';
    ctx.lineWidth = 1.6;
    const rng = seededRng(40 + i);
    for (let g = 0; g < 4; g++) {
      const gx = wx + 18 + rng() * (ww - 40), gy = wy + 14 + rng() * 34, s = 5 + rng() * 4;
      ctx.beginPath();
      ctx.moveTo(gx - s, gy); ctx.quadraticCurveTo(gx - s / 2, gy - s / 2, gx, gy);
      ctx.quadraticCurveTo(gx + s / 2, gy - s / 2, gx + s, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = '#071c24';
    ctx.lineWidth = 5;
    ctx.strokeRect(wx, wy, ww, wh);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh);
    ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2);
    ctx.stroke();
  }
  // Banners under the windows, above the sheet.
  BANNERS.forEach((b, i) => {
    const bx = 70 + i * 300, by = 164, bw = 282, bh = 25;
    ctx.fillStyle = b.bg;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(244,232,207,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 2, by + 2, bw - 4, bh - 4);
    ctx.fillStyle = b.fg;
    ctx.font = '700 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.text, bx + bw / 2, by + 17);
  });
  // Crowd silhouettes along the near boards, heads and shoulders.
  const rng = seededRng(99);
  ctx.fillStyle = 'rgba(6,24,32,0.92)';
  for (let x = 30; x < 970; x += 26) {
    const bob = rng() * 5;
    ctx.beginPath(); ctx.arc(x, 512 + bob, 9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x, 534 + bob, 14, 12, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(244,232,207,0.75)';
  ctx.font = '600 11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('the harbour crowd, in from the cold', 40, 500);
}

function drawIce(ctx) {
  const x0 = VIEW.sheetLeft - 14;
  const y0 = VIEW.sheetTop - 16;
  const w = VIEW.sheetWidthPx + 28;
  const h = SHEET.halfWidth * 2 * VIEW.scale + 32;

  // Boards with a painted top rail.
  ctx.fillStyle = '#5d3b26';
  ctx.fillRect(x0 - 8, y0 - 8, w + 16, h + 16);
  ctx.fillStyle = '#7a4e30';
  ctx.fillRect(x0 - 8, y0 - 8, w + 16, 7);
  ctx.fillRect(x0 - 8, y0 + h + 1, w + 16, 7);

  // Ice base: pale blue-white with a soft sheen toward the house.
  const ice = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
  ice.addColorStop(0, '#dceef2');
  ice.addColorStop(0.5, '#eef7f7');
  ice.addColorStop(1, '#d7ecf0');
  ctx.fillStyle = ice;
  ctx.fillRect(x0, y0, w, h);

  // Pebble: thousands of seeded specks, denser-looking near the house.
  const rng = seededRng(1234);
  for (let i = 0; i < 5200; i++) {
    const px = x0 + rng() * w;
    const py = y0 + rng() * h;
    const a = 0.05 + rng() * 0.13;
    ctx.fillStyle = rng() > 0.5 ? `rgba(120,170,190,${a})` : `rgba(255,255,255,${a + 0.08})`;
    ctx.fillRect(px, py, 1.6, 1.6);
  }
  // Faint skate scuffs along the sheet.
  ctx.strokeStyle = 'rgba(140,180,195,0.16)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    const sx = x0 + rng() * w * 0.9, sy = y0 + rng() * h;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + 40 + rng() * 70, sy + (rng() - 0.5) * 16, sx + 110 + rng() * 90, sy + (rng() - 0.5) * 10);
    ctx.stroke();
  }

  const line = (wx, color, width, dash) => {
    const p = worldToScreen(wx, 0);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    ctx.moveTo(p.x, VIEW.sheetTop);
    ctx.lineTo(p.x, VIEW.sheetTop + SHEET.halfWidth * 2 * VIEW.scale);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  // Centre line the length of the sheet.
  const c0 = worldToScreen(0, 0), c1 = worldToScreen(SHEET.length, 0);
  ctx.strokeStyle = 'rgba(70,120,150,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.stroke();

  line(SHEET.nearHogX, '#c73a22', 5);
  line(SHEET.farHogX, '#c73a22', 5);
  line(SHEET.teeX, 'rgba(40,80,110,0.55)', 2);
  line(SHEET.backLineX, 'rgba(40,80,110,0.8)', 3);

  // Free guard zone shading between far hog and tee.
  const gz0 = worldToScreen(SHEET.farHogX, -SHEET.halfWidth);
  const gz1 = worldToScreen(SHEET.teeX, SHEET.halfWidth);
  ctx.fillStyle = 'rgba(255,176,66,0.07)';
  ctx.fillRect(gz0.x, gz0.y, gz1.x - gz0.x, gz1.y - gz0.y);
  ctx.fillStyle = 'rgba(146,96,20,0.75)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FREE GUARD ZONE', (gz0.x + gz1.x) / 2, gz0.y + 13);

  drawHouse(ctx);

  // Hack: two footholds at the delivery end.
  const hack = worldToScreen(SHEET.hackX, 0);
  ctx.fillStyle = '#33566b';
  ctx.fillRect(hack.x - 3, hack.y - 22, 6, 15);
  ctx.fillRect(hack.x - 3, hack.y + 7, 6, 15);

  // Line labels a newcomer can learn from.
  ctx.fillStyle = 'rgba(51,86,107,0.85)';
  ctx.font = '700 10px system-ui, sans-serif';
  const label = (wx, text) => {
    const p = worldToScreen(wx, SHEET.halfWidth);
    ctx.fillText(text, p.x, p.y + 14);
  };
  label(SHEET.hackX, 'HACK');
  label(SHEET.nearHogX, 'HOG');
  label(SHEET.farHogX, 'HOG');
  label(SHEET.teeX, 'TEE');
  label(SHEET.backLineX, 'BACK');
}

export function drawHouse(ctx) {
  const tee = worldToScreen(SHEET.teeX, 0);
  const rings = [
    { r: SHEET.houseRadii[0], fill: '#2563a8' },
    { r: SHEET.houseRadii[1], fill: '#f4f8f8' },
    { r: SHEET.houseRadii[2], fill: '#c73a22' },
    { r: SHEET.houseRadii[3], fill: '#f4f8f8' },
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, ring.r * VIEW.scale, 0, Math.PI * 2);
    ctx.fillStyle = ring.fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,60,80,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#c73a22';
  ctx.fill();
}

// Pre-render backdrop + ice; the loop blits this then draws play on top.
export function renderRinkBackdrop() {
  const off = document.createElement('canvas');
  off.width = VIEW.width;
  off.height = VIEW.height;
  const ctx = off.getContext('2d');
  drawBackdrop(ctx);
  drawIce(ctx);
  return off;
}
