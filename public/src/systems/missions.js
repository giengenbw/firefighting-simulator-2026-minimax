// ─────────────────────────────────────────────────────────────
//  missions.js — objectives, scoring, results
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

export const MISSIONS = [
  {
    id: 'structure', name: '建筑火灾', icon: '🏢',
    desc: '市区三层公寓起火。抵达火场，用车载炮压制火势，扑灭全部明火后返回消防站。',
    timeLimit: 210, spread: 0.55, targetCount: 1, needReturn: true, waterTarget: 2500
  },
  {
    id: 'vehicle', name: '车辆火灾', icon: '🚗',
    desc: '路口轿车起火并逼近加油站。快速赶到，在火势蔓延前扑灭并保护建筑。',
    timeLimit: 165, spread: 0.35, targetCount: 1, needReturn: false, waterTarget: 1400
  },
  {
    id: 'forest', name: '山林火', icon: '🌲',
    desc: '城市外围林地发生连片山火。用水炮压制林火，阻止火线向住宅区蔓延。',
    timeLimit: 240, spread: 1.35, targetCount: 5, needReturn: false, waterTarget: 6000
  },
  {
    id: 'multi', name: '多发火情', icon: '🚨',
    desc: '三处同时起火。规划路线：先扑灭近处，再赶到远处，最后回站交班。',
    timeLimit: 300, spread: 0.9, targetCount: 3, needReturn: true, waterTarget: 4200
  }
];

const OBJ = {
  travel: '前往火场',
  arrive: '就位并展开水炮',
  fight: '扑灭全部明火',
  refill: '连接消火栓 / 返回消防站补水',
  return: '返回消防站'
};

export class MissionRunner {
  constructor(ctx) {
    this.ctx = ctx;
    this.active = null;
    this.state = 'idle';
  }

  start(mission) {
    const { city, fire } = this.ctx;
    this.active = JSON.parse(JSON.stringify(mission));
    this.state = 'travel';
    this.timeLeft = mission.timeLimit;
    this.score = 0;
    this.objects = [];
    this.spreadMul = mission.spread;
    this.elapsed = 0;
    this.waterUsed = 0;
    this.propertyDamage = 0;
    this.targets = [];

    const spots = this._pickSpots(mission);
    this.targets = [];
    for (const s of spots) {
      const f = fire.ignite(s.target, 0.6);
      if (f) this.targets.push({ fire: f, target: s.target });
    }
    this._refreshObjectives();
    return this.active;
  }

  _pickSpots(mission) {
    const { city } = this.ctx;
    const out = [];
    const used = new Set();
    const pool = city.fireTargets.filter(t => t.kind !== 'tree' || mission.id === 'forest');
    if (mission.id === 'forest' && city.forest) {
      const c = city.forest.center;
      const trees = city.fireTargets.filter(t => t.kind === 'tree' &&
        Math.abs(t.pos.x - c.x) < 130 && Math.abs(t.pos.z - c.z) < 120);
      for (let i = 0; i < mission.targetCount && i < trees.length; i++) {
        const t = trees[Math.floor(Math.random() * trees.length)];
        if (used.has(t)) continue;
        used.add(t);
        out.push({ target: t });
      }
      return out;
    }
    let guard = 0;
    while (out.length < mission.targetCount && guard++ < 400) {
      const t = pool[Math.floor(Math.random() * pool.length)];
      if (!t || used.has(t)) continue;
      if (!t.pos || !t.pos.isVector3) continue;
      used.add(t);
      out.push({ target: t });
    }
    return out;
  }

  _refreshObjectives() {
    const o = [];
    const st = this.state;
    o.push({ id: 'travel', text: OBJ.travel, done: st !== 'travel' });
    if (st === 'fight' || st === 'refill' || st === 'return') {
      o.push({ id: 'arrive', text: OBJ.arrive, done: st !== 'fight' ? true : false });
    }
    if (st === 'fight') o.push({ id: 'fight', text: OBJ.fight, done: false });
    if (st === 'refill') o.push({ id: 'refill', text: OBJ.refill, done: false });
    if (st === 'return') o.push({ id: 'return', text: OBJ.return, done: false });
    this.objects = o;
  }

  get activeFires() { return this.ctx.fire.activeFires.length; }

  update(dt) {
    if (!this.active) return null;
    const { fire, vehicle, water, city, truck } = this.ctx;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    // distance to the nearest live fire
    const live = fire.fires.filter(f => f.intensity > 0.02);
    let nearest = Infinity, nearestFire = null;
    for (const f of live) {
      const d = vehicle.position.distanceTo(f.pos);
      if (d < nearest) { nearest = d; nearestFire = f; }
    }
    this.distanceToFire = nearest;

    const station = city.station;
    const distStation = station ? vehicle.position.distanceTo(station.pos) : Infinity;

    switch (this.state) {
      case 'travel':
        if (nearest < 22) { this.state = 'fight'; this._refreshObjectives(); this.ctx.hud.toast('已抵达火场 · 展开水炮开始扑救'); }
        break;
      case 'fight':
        if (live.length === 0) {
          if (water.tank < water.capacity * 0.2 && this.active.needReturn) {
            this.state = 'refill'; this._refreshObjectives();
            this.ctx.hud.toast('火势已控制 · 前往消火栓或消防站补水');
          } else if (this.active.needReturn) {
            this.state = 'return'; this._refreshObjectives();
            this.ctx.hud.toast('明火已扑灭 · 返回消防站');
          } else {
            this.complete();
          }
        } else if (water.tank < 15 && nearest > 22) {
          this.state = 'refill'; this._refreshObjectives();
        }
        break;
      case 'refill':
        if (water.tank > water.capacity * 0.85 || (water.refilling && water.tank > water.capacity * 0.3)) {
          this.state = 'fight'; this._refreshObjectives();
          this.ctx.hud.toast('补水完成 · 返回火场');
        }
        break;
      case 'return':
        if (distStation < 14) this.complete();
        break;
    }

    this.distStation = distStation;
    if (this.timeLeft <= 0 && this.state !== 'done') this.fail('时间耗尽');
    return this.state;
  }

  complete() {
    this.state = 'done';
    const m = this.active;
    const timeBonus = Math.round(this.timeLeft * 10);
    const waterBonus = Math.max(0, Math.round((m.waterTarget - this.waterUsed) * 0.35));
    const damagePen = Math.round(this.ctx.vehicle.damage * 900);
    const total = Math.max(0, 1200 + timeBonus + waterBonus - damagePen);
    this.score = total;
    const rank = total > 2600 ? 'S' : total > 2100 ? 'A' : total > 1600 ? 'B' : 'C';
    this.ctx.hud.showResults({
      success: true, rank,
      rows: [
        ['基础得分', '+1200', 'good'],
        ['时间奖励', '+' + timeBonus, 'good'],
        ['用水效率', '+' + waterBonus, 'good'],
        ['车辆损毁', '-' + damagePen, damagePen > 0 ? 'bad' : 'good'],
        ['剩余用水', Math.round(this.ctx.water.tank) + ' L', ''],
        ['用时', Math.floor(this.elapsed) + ' 秒', '']
      ],
      total
    });
  }

  fail(reason) {
    this.state = 'done';
    this.ctx.hud.showResults({
      success: false, rank: 'D', reason,
      rows: [
        ['扑灭明火', Math.round(this.ctx.fire.activeFires.length) + ' 处仍在燃烧', 'bad'],
        ['剩余时间', '0 秒', 'bad'],
        ['得分', '0', 'bad']
      ],
      total: 0
    });
  }
}
