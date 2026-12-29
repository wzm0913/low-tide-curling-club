// Delivery input: mouse aims the broom, A/D choose the turn, W/S or the
// wheel set the weight, SPACE delivers and then becomes the brush. The same
// keys work in practice; clicks land on the buttons the HUD drew last frame.

import { MAX_RELEASE, MIN_RELEASE, SHEET } from './config.js';
import { screenToWorld } from './render-ice.js';

export class DeliveryInput {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks; // { onDeliver, onAcceptCall, onKey, onClick }
    this.aimY = 0;      // broom position across the sheet at the tee line
    this.turn = 1;
    this.weight = 7.45; // a draw to the button, to start
    this.sweepHeld = false;
    this.mouseDown = false;
    this.buttons = [];  // {x,y,w,h,action} refreshed by the renderer
    this.attach();
  }

  attach() {
    const pos = (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / rect.width) * this.canvas.width,
        y: ((ev.clientY - rect.top) / rect.height) * this.canvas.height,
      };
    };
    this.canvas.addEventListener('mousemove', (ev) => {
      const p = pos(ev);
      const world = screenToWorld(p.x, p.y);
      // Aim by where the mouse sits across the sheet; clamp to the boards.
      if (p.y > 150 && p.y < 560) {
        this.aimY = clamp(world.y, -SHEET.halfWidth, SHEET.halfWidth);
      }
      this.mouse = p;
    });
    this.canvas.addEventListener('mousedown', (ev) => {
      const p = pos(ev);
      this.mouseDown = true;
      const hit = this.buttons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
      if (hit) this.hooks.onClick(hit.action);
      else this.sweepHeld = true; // holding the mouse down also sweeps
    });
    window.addEventListener('mouseup', () => {
      this.mouseDown = false;
      if (!this.spaceHeld) this.sweepHeld = false;
    });
    this.canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      this.adjustWeight(ev.deltaY < 0 ? 0.06 : -0.06);
    }, { passive: false });

    window.addEventListener('keydown', (ev) => {
      const key = ev.key.toLowerCase();
      if (key === ' ') {
        ev.preventDefault();
        if (!ev.repeat) {
          this.spaceHeld = true;
          this.sweepHeld = true;
          this.hooks.onDeliver();
        }
      } else if (key === 'a') this.turn = 1;
      else if (key === 'd') this.turn = -1;
      else if (key === 'w' || key === 'arrowup') this.adjustWeight(0.07);
      else if (key === 's' || key === 'arrowdown') {
        this.adjustWeight(-0.07);
        this.sweepHeld = true; // S doubles as a sweep key while sliding
      } else if (key === 'c') this.hooks.onAcceptCall();
      else this.hooks.onKey(key);
    });
    window.addEventListener('keyup', (ev) => {
      const key = ev.key.toLowerCase();
      if (key === ' ') {
        this.spaceHeld = false;
        if (!this.mouseDown) this.sweepHeld = false;
      }
      if (key === 's' && !this.spaceHeld && !this.mouseDown) this.sweepHeld = false;
    });
  }

  adjustWeight(delta) {
    this.weight = clamp(this.weight + delta, MIN_RELEASE, MAX_RELEASE);
  }

  setShot(aimY, weight, turn) {
    this.aimY = clamp(aimY, -SHEET.halfWidth, SHEET.halfWidth);
    this.weight = clamp(weight, MIN_RELEASE, MAX_RELEASE);
    this.turn = turn;
  }
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
