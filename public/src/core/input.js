// ─────────────────────────────────────────────────────────────
//  input.js — keyboard / mouse / gamepad
// ─────────────────────────────────────────────────────────────
export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set();
    this.pressed = new Set();      // edge-triggered, cleared each frame
    this.mouse = { x: 0, y: 0, nx: 0, ny: 0, dx: 0, dy: 0, down: false, downEdge: false };
    this.wheel = 0;
    this.enabled = true;

    this._onKeyDown = (e) => {
      const k = this._norm(e);
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
    };
    this._onKeyUp = (e) => { this.keys.delete(this._norm(e)); };
    this._onMove = (e) => {
      const r = this.dom.getBoundingClientRect();
      this.mouse.dx += e.movementX || 0;
      this.mouse.dy += e.movementY || 0;
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
      this.mouse.nx = (this.mouse.x / r.width) * 2 - 1;
      this.mouse.ny = -((this.mouse.y / r.height) * 2 - 1);
    };
    this._onDown = (e) => { if (e.button === 0) { this.mouse.down = true; this.mouse.downEdge = true; } };
    this._onUp   = (e) => { if (e.button === 0) this.mouse.down = false; };
    this._onCtx   = (e) => e.preventDefault();
    this._onBlur  = () => { this.keys.clear(); this.mouse.down = false; };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMove);
    window.addEventListener('mousedown', this._onDown);
    window.addEventListener('mouseup', this._onUp);
    window.addEventListener('blur', this._onBlur);
    dom.addEventListener('contextmenu', this._onCtx);
  }

  _norm(e) {
    if (e.code === 'Space') return 'Space';
    if (e.code.startsWith('Key')) return e.code.slice(3);
    if (e.code.startsWith('Digit')) return e.code.slice(5);
    if (e.code.startsWith('Arrow')) return e.code;
    return e.code;
  }

  down(...keys) { return keys.some(k => this.keys.has(k)); }
  hit(...keys)  { return keys.some(k => this.pressed.has(k)); }

  // 0..1 analog throttle / brake / steer from keys (+ optional gamepad)
  axis(neg, pos) { return (this.down(pos) ? 1 : 0) - (this.down(neg) ? 1 : 0); }

  gamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  endFrame() { this.pressed.clear(); this.mouse.downEdge = false; this.mouse.dx = 0; this.mouse.dy = 0; this.wheel = 0; }
}
