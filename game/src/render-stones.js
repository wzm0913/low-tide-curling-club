// Stones, brush, swept trail and ice spray: the moving parts on the sheet.

import { SHEET, TEAMS } from './config.js';
import { VIEW, worldToScreen } from './render-ice.js';
import { seededRng } from './ai-skip.js';

// The glossy path a swept stone leaves: a bright ribbon that fades with age,
// drawn under the stones so the line of the shot stays readable.
export function drawSweepTrails(ctx, stones) {
  for (const s of stones) {
    if (!s.trail || s.trail.length < 2) continue;
    for (let i = 1; i < s.trail.length; i++) {
      const a = s.trail[i - 1], b = s.trail[i];
      const pa = worldToScreen(a.x, a.y);
      const pb = worldToScreen(b.x, b.y);
      const age = i / s.trail.length;
      ctx.strokeStyle = b.swept
        ? `rgba(255,255,255,${0.1 + age * 0.42})`
        : `rgba(190,220,230,${0.04 + age * 0.13})`;
      ctx.lineWidth = b.swept ? 6 + age * 6 : 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
    // A bright centre sheen on the freshest swept stretch.
    const fresh = s.trail.filter((p) => p.swept).slice(-14);
    if (fresh.length > 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      fresh.forEach((p, i) => {
        const sp = worldToScreen(p.x, p.y);
        if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
      });
      ctx.stroke();
    }
  }
}

export function drawStone(ctx, stone, opts = {}) {
  const p = worldToScreen(stone.x, stone.y);
  const r = SHEET.stoneRadius * VIEW.scale;
  const team = TEAMS[stone.team];

  // Soft shadow and a hint of reflection on the ice.
  ctx.beginPath();
  ctx.ellipse(p.x + 2.5, p.y + r * 0.82, r * 0.98, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,60,80,0.30)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + r * 1.05, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();

  // Granite body: radial shading, speckles seeded per stone so each rock
  // keeps its own face, a darker running band around the equator.
  const body = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.15, p.x, p.y, r);
  body.addColorStop(0, '#9aa4a8');
  body.addColorStop(0.55, '#6e7a7e');
  body.addColorStop(1, '#454f52');
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,34,0.65)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const rng = seededRng(stone.id * 7919);
  ctx.fillStyle = 'rgba(230,238,240,0.5)';
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2, d = rng() * r * 0.82;
    ctx.fillRect(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1.3, 1.3);
  }
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 0.86, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(28,38,42,0.45)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Handle: team-coloured grip on a steel neck, rotated by the stone's spin
  // so the turn is visible as it travels.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(stone.spin || 0);
  ctx.fillStyle = '#c8d2d6';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.handleDark;
  ctx.lineWidth = r * 0.34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.62, 0);
  ctx.lineTo(r * 0.62, 0);
  ctx.stroke();
  ctx.strokeStyle = team.handle;
  ctx.lineWidth = r * 0.24;
  ctx.beginPath();
  ctx.moveTo(-r * 0.62, -1);
  ctx.lineTo(r * 0.62, -1);
  ctx.stroke();
  ctx.restore();

  if (opts.counting) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,196,64,0.95)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (opts.shotStone) {
    ctx.fillStyle = '#8a5a00';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SHOT', p.x, p.y - r - 7);
  }
}

// The brush at work ahead of a sliding stone: angled handle, pad scrubbing
// side to side, motion strokes and a fan of ice spray.
export function drawBrush(ctx, stone, time, sweeping) {
  const p = worldToScreen(stone.x, stone.y);
  const speed = Math.hypot(stone.vx, stone.vy);
  const dir = speed > 0.1 ? Math.atan2(stone.vy, stone.vx) : 0;
  const ahead = SHEET.stoneRadius * VIEW.scale + 13;
  const scrub = sweeping ? Math.sin(time * 26) * 9 : 0;
  const bx = p.x + Math.cos(dir) * ahead - Math.sin(dir) * scrub;
  const by = p.y + Math.sin(dir) * ahead + Math.cos(dir) * scrub;

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(dir);
  // Handle reaching back toward the sweeper.
  ctx.strokeStyle = '#8a5a34';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-34, -30);
  ctx.stroke();
  ctx.strokeStyle = '#a87444';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.lineTo(-34, -31);
  ctx.stroke();
  // Pad.
  ctx.fillStyle = sweeping ? '#e8b23a' : '#c9a24a';
  ctx.beginPath();
  ctx.roundRect(-4, -17, 9, 34, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,10,0.7)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(-1, -15, 2.5, 30);
  ctx.restore();

  if (sweeping) {
    // Scrub motion arcs and spray kicked up off the pebble.
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    for (const off of [-14, 0, 14]) {
      ctx.beginPath();
      ctx.arc(bx, by + off, 12, -0.7, 0.7);
      ctx.stroke();
    }
  }
  return { x: bx, y: by };
}

// Ice spray particles thrown off by collisions and hard sweeping.
export class SprayParticles {
  constructor() {
    this.parts = [];
  }
  burst(wx, wy, count, power) {
    const p = worldToScreen(wx, wy);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.4 + Math.random()) * power * 46;
      this.parts.push({
        x: p.x, y: p.y,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 26,
        life: 0.55 + Math.random() * 0.4, age: 0,
        size: 1 + Math.random() * 2.4,
      });
    }
  }
  update(dt) {
    for (const part of this.parts) {
      part.age += dt;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vy += 190 * dt;
      part.vx *= 0.96;
    }
    this.parts = this.parts.filter((part) => part.age < part.life);
  }
  draw(ctx) {
    for (const part of this.parts) {
      const fade = 1 - part.age / part.life;
      ctx.fillStyle = `rgba(255,255,255,${0.85 * fade})`;
      ctx.beginPath();
      ctx.arc(part.x, part.y, part.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Aim line from the hack through the broom, the predicted curl path as dots,
// and a ghost stone where the current weight and line would come to rest.
export function drawAimGuide(ctx, aim, predicted) {
  const hack = worldToScreen(SHEET.hackX, 0);
  const broom = worldToScreen(SHEET.teeX, aim.aimY);
  ctx.strokeStyle = 'rgba(255,122,26,0.85)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.moveTo(hack.x, hack.y);
  ctx.lineTo(broom.x, broom.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // The skip's broom standing at the aim point.
  ctx.strokeStyle = '#8a5a34';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(broom.x, broom.y - 26);
  ctx.lineTo(broom.x, broom.y + 4);
  ctx.stroke();
  ctx.fillStyle = '#e8b23a';
  ctx.beginPath();
  ctx.roundRect(broom.x - 4, broom.y + 2, 8, 15, 3);
  ctx.fill();

  if (predicted && predicted.path.length > 1) {
    ctx.fillStyle = 'rgba(20,90,120,0.55)';
    predicted.path.forEach((pt, i) => {
      if (i % 6 !== 0) return;
      const sp = worldToScreen(pt.x, pt.y);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    });
    const rest = predicted.rest;
    if (rest && rest.inPlay) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      drawStone(ctx, { ...rest, spin: 0 });
      ctx.restore();
      const rp = worldToScreen(rest.x, rest.y);
      ctx.strokeStyle = 'rgba(20,90,120,0.8)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, SHEET.stoneRadius * VIEW.scale + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
