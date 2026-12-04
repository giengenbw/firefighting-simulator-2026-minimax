// ─────────────────────────────────────────────────────────────
//  hud.js — dashboard, mission panel, minimap, toasts, results
// ─────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.el = {
      speed: $('speedVal'), gear: $('gearVal'), rev: $('revArc'),
      waterL: $('waterL'), tankFill: $('tankFill'), tankPct: $('tankPct'),
      press: $('pressVal'), flow: $('flowVal'), fuel: $('fuelFill'),
      tgPump: $('tgPump'), tgMonitor: $('tgMonitor'), tgHose: $('tgHose'), tgBeacon: $('tgBeacon'),
      mTitle: $('mTitle'), mDist: $('mDist'), mTime: $('mTime'), mScore: $('mScore'),
      mObj: [$('mObj1'), $('mObj2'), $('mObj3')],
      obj: $('objective'), toast: $('toast'), crosshair: $('crosshair'),
      compass: $('compassTxt'), overlay: $('waterOverlay'),
      warnEngine: $('warnEngine'), warnPump: $('warnPump'), warnDamage: $('warnDamage'),
      minimap: $('minimap'), rank: $('rankBadge'), resTitle: $('resTitle'), resRows: $('resRows')
    };
    this.mm = this.el.minimap.getContext('2d');
    this._toastTimer = 0;
    this._last = {};
  }

  toast(msg, dur = 3.2) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    this._toastTimer = dur;
  }

  showResults(data) {
    const r = this.el;
    r.rank.textContent = data.rank;
    r.rank.style.background = data.success
      ? 'linear-gradient(160deg,#ffd764,#ffb020)'
      : 'linear-gradient(160deg,#ff8b84,#c4161c)';
    r.resTitle.textContent = data.success ? '任务完成' : ('任务失败 · ' + (data.reason || ''));
    r.resRows.innerHTML = (data.rows || []).map(([k, v, cls]) =>
      `<div class="res-row ${cls}"><span>${k}</span><b>${v}</b></div>`).join('') +
      (data.total !== undefined ? `<div class="res-row"><span><b>总分</b></span><b>${data.total}</b></div>` : '');
    $('results').classList.add('active');
  }

  hideResults() { $('results').classList.remove('active'); }

  update(dt, s) {
    const e = this.el;
    const set = (el, v) => { if (el && el.textContent !== String(v)) el.textContent = v; };

    set(e.speed, Math.round(s.speed));
    set(e.gear, s.gear);
    if (e.rev) {
      const frac = Math.max(0, Math.min(1, s.rpm / 2200));
      e.rev.style.strokeDashoffset = String(260 - frac * 260);
      e.rev.style.stroke = s.rpm > 1900 ? '#ff3b30' : (frac > 0.8 ? '#ffd764' : '#ffb020');
    }
    if (e.fuel) e.fuel.style.width = (s.fuel * 100).toFixed(1) + '%';

    set(e.waterL, Math.round(s.water));
    if (e.tankFill) {
      const p = Math.max(0, Math.min(100, s.waterPct * 100));
      e.tankFill.style.width = p + '%';
      e.tankFill.style.background = p < 20
        ? 'linear-gradient(90deg,#a02020,#ff5a4a)'
        : 'linear-gradient(90deg,#0b6fb8,#3fb6ff)';
      set(e.tankPct, Math.round(p) + '%');
    }
    set(e.press, s.pressure.toFixed(1));
    set(e.flow, Math.round(s.flow));

    e.tgPump.className = 'tg' + (s.pump ? ' on' : '');
    e.tgMonitor.className = 'tg' + (s.monitor ? ' on' : '');
    e.tgHose.className = 'tg' + (s.hose ? ' on' : '');
    e.tgBeacon.className = 'tg' + (s.beacons ? ' on' : '');
    e.warnPump.className = 'w' + (s.pump && s.pressure < 1 ? ' on' : '');
    e.warnDamage.className = 'w' + (s.damage > 0.15 ? ' on' : '');
    e.warnEngine.className = 'w' + (s.fuel < 0.1 ? ' on' : '');

    set(e.mTitle, s.missionName || '');
    set(e.mDist, s.fireDist === Infinity ? '—' : Math.round(s.fireDist) + ' m');
    const mm = Math.floor(s.timeLeft / 60), ss = Math.floor(s.timeLeft % 60);
    set(e.mTime, String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0'));
    set(e.mScore, Math.round(s.score));
    if (e.mTime) e.mTime.style.color = s.timeLeft < 30 ? '#ff6a60' : '';

    for (let i = 0; i < e.mObj.length; i++) {
      const o = s.objectives && s.objectives[i];
      if (!o) continue;
      set(e.mObj[i], o.text);
      e.mObj[i].parentElement.className = 'obj' + (o.done ? ' done' : '');
    }
    set(e.obj, s.objectiveText || '');

    if (e.crosshair) e.crosshair.classList.toggle('hidden', !s.aiming);
    if (e.overlay) e.overlay.classList.toggle('on', !!s.spraying);

    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) e.toast.classList.remove('show');
    }
  }

  drawMinimap(s) {
    const c = this.mm, W = 320, H = 320;
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#0b1017'; c.fillRect(0, 0, W, H);
    const city = s.city;
    if (!city) return;

    // world → minimap
    const span = 360;
    const sc = (W - 20) / span;
    const toMap = (x, z) => [W / 2 + x * sc, H / 2 + z * sc];

    // blocks
    c.fillStyle = '#1b2430';
    for (let i = 0; i <= city.roadLines.length - 1; i++) {
      for (let j = 0; j <= city.roadLines.length - 1; j++) {
        const x0 = city.roadLines[i] + 8, x1 = city.roadLines[j] + 8;
        const a = toMap(x0, city.roadLines[i] + 8);
        const b = toMap(city.roadLines[j] - 8, city.roadLines[j] - 8);
        c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      }
    }
    // roads
    c.strokeStyle = '#2f3b4a'; c.lineWidth = 16 * sc;
    for (const p of city.roadLines) {
      let a = toMap(p, -200), b = toMap(p, 200);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      a = toMap(-200, p); b = toMap(200, p);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    // hydrants
    c.fillStyle = 'rgba(46,168,255,.75)';
    for (const h of city.hydrants) {
      const p = toMap(h.x, h.z);
      c.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3);
    }
    // station
    if (city.station) {
      const p = toMap(city.station.pos.x, city.station.pos.z);
      c.fillStyle = '#39d353';
      c.fillRect(p[0] - 4, p[1] - 4, 8, 8);
      c.fillStyle = '#0b1017';
      c.font = '9px sans-serif'; c.textAlign = 'center';
      c.fillText('站', p[0], p[1] + 3);
    }
    // fires
    for (const f of s.fires || []) {
      const p = toMap(f.pos.x, f.pos.z);
      const r = 3 + f.intensity * 5;
      const g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      g.addColorStop(0, 'rgba(255,190,60,.95)');
      g.addColorStop(1, 'rgba(255,90,20,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill();
      c.fillStyle = '#fff0c0';
      c.beginPath(); c.arc(p[0], p[1], 1.8, 0, 7); c.fill();
    }
    // truck
    const tp = toMap(s.truckPos.x, s.truckPos.z);
    c.save();
    c.translate(tp[0], tp[1]);
    c.rotate(s.truckYaw);
    c.fillStyle = '#ffb020';
    c.beginPath();
    c.moveTo(0, -7); c.lineTo(5, 6); c.lineTo(0, 3); c.lineTo(-5, 6);
    c.closePath(); c.fill();
    c.restore();
  }
}
