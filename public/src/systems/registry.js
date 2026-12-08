// ─────────────────────────────────────────────────────────────
//  registry.js — 车辆包注册表
//  一款消防车 = 一个车辆包（manifest）。换车不改游戏逻辑。
//  manifest 描述：模型路径、物理参数、车轮、装备（水罐/水炮/压力），
//  以及可选的 fs25 段（导出成 Farming Simulator 模组所需信息）。
// ─────────────────────────────────────────────────────────────

/** 内置兜底：注册表不可用时（例如离线且缓存缺失）仍然能进游戏 */
export const FALLBACK_PACK = {
  id: 'lizard_hlf20',
  name: 'LIZARD HLF 20',
  nameZh: 'LIZARD HLF 20 救援消防车',
  model: { url: './models/lizard_hlf20.glb', meta: './models/lizard_hlf20.meta.json' },
  physics: {
    mass: 12800,
    halfExtents: [1.3, 1.65, 4.0],
    boxCenterY: 1.65,
    comOffset: [0, 0.7, -0.3],
    steerMax: 0.62,
    drag: 3.0,
    maxSpeedKmh: 112,
  },
  wheels: [
    { id: 'FL', position: [-0.901, -0.055, -2.242], radius: 0.456, width: 0.305, steer: true, drive: true, stiffness: 235000 },
    { id: 'FR', position: [0.901, -0.055, -2.242], radius: 0.456, width: 0.305, steer: true, drive: true, stiffness: 235000 },
    { id: 'RL', position: [-0.761, -0.052, 2.006], radius: 0.456, width: 0.305, steer: false, drive: true, stiffness: 205000 },
    { id: 'RR', position: [0.761, -0.052, 2.006], radius: 0.456, width: 0.305, steer: false, drive: true, stiffness: 205000 },
  ],
  equipment: {
    tankCapacity: 2000,      // L
    monitorFlow: 1200,       // L/min
    hoseFlow: 300,          // L/min
    idleFlow: 220,          // L/min
    monitorPressure: 8.5,    // bar
    hosePressure: 4.5,      // bar
    idlePressure: 3.2,      // bar
    refillRate: 900,        // L/s from a hydrant
  },
  spawn: { position: [-36, 0.8, 70], heading: -Math.PI / 2 },
};

export class VehicleRegistry {
  /** @param {string} base 车辆包目录（相对页面） */
  constructor(base = './vehicles/') {
    this.base = base.endsWith('/') ? base : base + '/';
    this.index = null;
    this.manifests = new Map();
  }

  async loadIndex() {
    if (this.index) return this.index;
    const res = await fetch(this.base + 'index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + this.base + 'index.json');
    this.index = await res.json();
    return this.index;
  }

  /** 可选车辆列表：[{ id, name, description }] */
  list() {
    return (this.index && this.index.vehicles) || [];
  }

  async manifest(id) {
    if (this.manifests.has(id)) return this.manifests.get(id);
    const entry = this.list().find((v) => v.id === id);
    if (!entry) throw new Error('unknown vehicle id: ' + id);
    const res = await fetch(this.base + entry.manifest, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + entry.manifest);
    const m = await res.json();
    this.manifests.set(id, m);
    return m;
  }

  /**
   * 解析本次会话要用的车辆包。
   * URL 参数 ?vehicle=<id> 优先，其次注册表 default，最后内置兜底。
   */
  async resolve() {
    const q = new URLSearchParams(location.search).get('vehicle');
    try {
      await this.loadIndex();
      const id = q || this.index.default;
      const m = await this.manifest(id);
      console.log('[VehicleRegistry] using pack', m.id, '|', m.name);
      return m;
    } catch (e) {
      console.warn('[VehicleRegistry] falling back to built-in pack:', e);
      return FALLBACK_PACK;
    }
  }
}
