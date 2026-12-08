// ─────────────────────────────────────────────────────────────
//  water.js — tank, pump, monitor / hand line flow, hydrant refill
// ─────────────────────────────────────────────────────────────
export class WaterSystem {
  constructor(equipment = {}) {
    this.cfg = {
      tankCapacity: 2000,      // litres
      monitorFlow: 1200,       // L/min
      hoseFlow: 300,           // L/min
      idleFlow: 220,           // L/min
      monitorPressure: 8.5,    // bar
      hosePressure: 4.5,       // bar
      idlePressure: 3.2,       // bar
      refillRate: 900,         // L/s from a hydrant
      ...equipment,
    };
    this.capacity = this.cfg.tankCapacity;
    this.tank = this.capacity;
    this.pumpOn = false;
    this.pressure = 0;         // bar
    this.flow = 0;             // L/min
    this.monitorOn = false;
    this.hoseOn = false;
    this.refilling = false;
    this.refillRate = this.cfg.refillRate;
    this.outflow = 0;
  }

  /** 应用车辆包里的装备参数（换车时调用） */
  applyEquipment(equipment) {
    this.cfg = { ...this.cfg, ...equipment };
    this.capacity = this.cfg.tankCapacity;
    this.refillRate = this.cfg.refillRate;
    this.tank = Math.min(this.tank, this.capacity);
  }

  get hasWater() { return this.tank > 0.5; }
  get tankPct() { return this.tank / this.capacity; }

  togglePump() {
    if (!this.pumpOn && !this.hasWater) return false;
    this.pumpOn = !this.pumpOn;
    return this.pumpOn;
  }

  update(dt, nearHydrant) {
    let target = 0;
    if (this.pumpOn && this.hasWater) {
      if (this.monitorOn) target = this.cfg.monitorFlow;   // L/min
      else if (this.hoseOn) target = this.cfg.hoseFlow;
      else target = this.cfg.idleFlow;                      // pump idle / tank filling
    }
    // pressure ramps up with the pump
    const wantP = this.pumpOn && this.hasWater
      ? (this.monitorOn ? this.cfg.monitorPressure : this.hoseOn ? this.cfg.hosePressure : this.cfg.idlePressure)
      : 0;
    this.pressure += (wantP - this.pressure) * Math.min(1, dt * 3.5);

    let used = 0;
    if (target > 0 && this.pumpOn) {
      used = Math.min(this.tank, (target / 60) * dt);
      this.tank -= used;
      this.flow = target;
    } else {
      this.flow = 0;
    }
    this.outflow = used / Math.max(dt, 1e-4) * 60;

    // hydrant refill
    this.refilling = false;
    if (nearHydrant && this.tank < this.capacity) {
      const add = Math.min(this.capacity - this.tank, this.refillRate * dt);
      this.tank += add;
      this.refilling = true;
    }
    return used;
  }

  reset() {
    this.tank = this.capacity;
    this.pumpOn = false; this.monitorOn = false; this.hoseOn = false;
    this.pressure = 0; this.flow = 0; this.refilling = false;
  }
}
