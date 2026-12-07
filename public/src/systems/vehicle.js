// ─────────────────────────────────────────────────────────────
//  vehicle.js — raycast vehicle physics (no external engine)
//  Truck setup follows the GIANTS vehicle XML:
//    mass 12800 kg, size 2.6 x 8.0 x 3.3 m, 320 hp, max 110 km/h
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();

export class Wheel {
  constructor(o = {}) {
    this.localPos = new THREE.Vector3(...(o.position || [0, 0, 0]));
    this.radius = o.radius ?? 0.456;
    this.width = o.width ?? 0.305;
    this.steerable = !!o.steer;
    this.driven = !!o.drive;
    this.dual = !!o.dual || false;
    this.restLength = o.restLength ?? 0.30;
    this.travel = o.travel ?? 0.25;
    this.stiffness = o.stiffness ?? 235000;   // N/m
    this.damping = o.damping ?? 27000;        // N.s/m
    this.friction = o.friction ?? 0.95;
    this.inertia = o.inertia ?? 9.0;         // kg m^2
    this.omega = 0;         // rad/s
    this.steerAngle = 0;
    this.brake = 0;
    this.spinAngle = 0;
    this.compression = 0;
    this.load = 0;
    this.contact = false;
    this.slip = 0;
    this.skid = 0;
  }
}

export class CollisionWorld {
  constructor() { this.boxes = []; this.groundY = 0; }

  addBox(min, max) { this.boxes.push({ min: min.clone(), max: max.clone() }); }

  /**
   * Vertical ray against the ground plane + static boxes.
   * Uses only its own locals: the caller passes shared scratch vectors as
   * origin/dir, so this must never write to them.
   */
  raycast(origin, dir, maxDist) {
    let best = maxDist, hit = false;
    let nx = 0, ny = 1, nz = 0;
    if (dir.y < -1e-5) {
      const t = (this.groundY - origin.y) / dir.y;
      if (t > 0 && t < best) { best = t; hit = true; nx = 0; ny = 1; nz = 0; }
      else if (origin.y <= this.groundY) {
        // already under the surface: report contact so the truck cannot sink
        best = 0; hit = true; nx = 0; ny = 1; nz = 0;
      }
    }
    for (const b of this.boxes) {
      const t = raySlab(origin, dir, b.min, b.max, best);
      if (t !== null) {
        const n = slabNormal(origin, dir, b.min, b.max, t);
        best = t; hit = true; nx = n.x; ny = n.y; nz = n.z;
      }
    }
    return hit ? { dist: best, normal: new THREE.Vector3(nx, ny, nz) } : null;
  }

  /** push an oriented box (center + half extents + quaternion) out of static boxes */
  resolve(center, quat, half, vel) {
    let touched = false;
    const push = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Vector3(
        (i & 1 ? half.x : -half.x),
        (i & 2 ? half.y : -half.y),
        (i & 4 ? half.z : -half.z)
      ).applyQuaternion(quat).add(center);
      for (const b of this.boxes) {
        if (c.x > b.min.x && c.x < b.max.x && c.y > b.min.y && c.y < b.max.y && c.z > b.min.z && c.z < b.max.z) {
          const dxMin = c.x - b.min.x, dxMax = b.max.x - c.x;
          const dyMin = c.y - b.min.y, dyMax = b.max.y - c.y;
          const dzMin = c.z - b.min.z, dzMax = b.max.z - c.z;
          const m = Math.min(dxMin, dxMax, dyMin, dyMax, dzMin, dzMax);
          push.set(0, 0, 0);
          if (m === dxMin) push.set(-dxMin, 0, 0);
          else if (m === dxMax) push.set(dxMax, 0, 0);
          else if (m === dyMin) push.set(0, -dyMin, 0);
          else if (m === dyMax) push.set(0, dyMax, 0);
          else if (m === dzMin) push.set(0, 0, -dzMin);
          else push.set(0, 0, dzMax);
          center.add(push);
          const n = push.clone().normalize();
          const vn = vel.dot(n);
          if (vn < 0) vel.addScaledVector(n, -vn * 1.05);
          touched = true;
        }
      }
    }
    return { touched, push };
  }
}

function raySlab(o, d, min, max, maxT) {
  let tmin = 0, tmax = maxT;
  for (const ax of ['x', 'y', 'z']) {
    const inv = 1 / (d[ax] || 1e-9);
    let t1 = (min[ax] - o[ax]) * inv, t2 = (max[ax] - o[ax]) * inv;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmax < tmin) return null;
  }
  return tmin > 0 ? tmin : null;
}

function slabNormal(o, d, min, max, t) {
  const p = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
  const eps = 0.03;
  const cand = [
    ['x', Math.abs(p.x - min.x) < eps ? -1 : (Math.abs(p.x - max.x) < eps ? 1 : 0)],
    ['y', Math.abs(p.y - min.y) < eps ? -1 : (Math.abs(p.y - max.y) < eps ? 1 : 0)],
    ['z', Math.abs(p.z - min.z) < eps ? -1 : (Math.abs(p.z - max.z) < eps ? 1 : 0)]
  ];
  for (const [ax, s] of cand) {
    if (s !== 0) { const n = new THREE.Vector3(); n[ax] = s; return n; }
  }
  return new THREE.Vector3(0, 1, 0);
}

export class Powertrain {
  constructor(cfg = {}) {
    this.gears = cfg.gears || [-3.6, 0, 5.4, 3.5, 2.35, 1.68, 1.3, 1.05, 0.88];
    this.finalDrive = cfg.finalDrive ?? 2.9;
    this.idleRpm = cfg.idleRpm ?? 650;
    this.maxRpm = cfg.maxRpm ?? 2150;
    this.maxTorque = cfg.maxTorque ?? 1550;
    this.wheelRadius = cfg.wheelRadius ?? 0.456;
    this.gear = 2;            // 0 = reverse, 1 = neutral, 2.. = 1st..8th
    this.rpm = this.idleRpm;
    this.shiftTimer = 0;
  }
  get gearRatio() { return this.gears[this.gear] || 0; }
  /** maximum crank power in watts (used to limit the drive force) */
  get maxPowerW() {
    return this.maxTorque * this.maxRpm * 2 * Math.PI / 60;
  }
  get gearLabel() {
    if (this.gear === 0) return 'R';
    if (this.gear === 1) return 'N';
    return String(this.gear - 1);
  }

  /** diesel torque curve with a rev limiter (fuel cut) above maxRpm */
  torqueAt(rpm) {
    const t = this.maxTorque;
    if (rpm < 500) return t * 0.55;
    if (rpm < 1100) return t * (0.62 + 0.38 * (rpm - 500) / 600);
    if (rpm < 1600) return t;
    if (rpm < this.maxRpm - 120) return t * (1 - 0.42 * (rpm - 1600) / (this.maxRpm - 1720));
    if (rpm < this.maxRpm) return t * 0.3 * (1 - (rpm - (this.maxRpm - 120)) / 120);
    return 0;
  }

  /** automatic gearbox driven by road speed */
  update(dt, throttle, speedForward, driverGear) {
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    const omega = Math.abs(speedForward) / this.wheelRadius;
    const rpmRaw = Math.abs(this.gearRatio) * this.finalDrive * omega * 60 / (2 * Math.PI);
    const target = Math.min(rpmRaw, this.maxRpm);
    this.rpm += (target - this.rpm) * Math.min(1, dt * 9);
    if (this.rpm < this.idleRpm) this.rpm = this.idleRpm;

    if (driverGear !== null && driverGear !== undefined) { this.gear = driverGear; return this.gear; }
    if (this.shiftTimer > 0) return this.gear;

    const fwd = speedForward > 0.7, back = speedForward < -0.7;
    if (throttle < -0.2 && !back && !fwd && this.gear !== 0) { this.gear = 0; this.shiftTimer = 0.5; return this.gear; }
    if (throttle > 0.2 && !fwd && !back && this.gear === 0) { this.gear = 2; this.shiftTimer = 0.5; return this.gear; }
    if (this.gear === 0) {
      if (speedForward > 0.5) { this.gear = 2; this.shiftTimer = 0.5; }
      return this.gear;
    }
    if (this.gear === 1) return this.gear;
    if (this.rpm > this.maxRpm - 140 && throttle > 0.1 && this.gear < this.gears.length - 1) {
      this.gear++; this.shiftTimer = 0.6; return this.gear;
    }
    if (this.rpm < 950 && this.gear > 2) { this.gear--; this.shiftTimer = 0.55; }
    return this.gear;
  }
}

export class Vehicle {
  constructor(opts = {}) {
    this.mass = opts.mass ?? 12800;
    this.invMass = 1 / this.mass;
    this.position = new THREE.Vector3(0, 0.7, 0);
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();
    this.halfExtents = new THREE.Vector3(...(opts.halfExtents ?? [1.3, 1.65, 4.0]));
    this.boxCenterY = opts.boxCenterY ?? 0.25;
    this.comOffset = new THREE.Vector3(...(opts.comOffset ?? [0, 0.7, 0]));
    this.wheels = [];
    this.powertrain = new Powertrain(opts.powertrain);
    this.steerMax = opts.steerMax ?? 0.62;
    this.steerSpeedFalloff = 0.00042;
    this.maxSteerAtSpeed = 0.105;
    this.dragCoefficient = opts.drag ?? 11.0;
    this.downforce = 0;
    this.rollResist = 0.014;
    this.maxSpeedKmh = opts.maxSpeed ?? 112;
    this.longStiffness = opts.longStiffness ?? 42000;   // N per m/s of slip
    this.latStiffness = 420;
    this.brakeForce = 11000;                          // N per wheel at full brake
    this.fuel = 1;
    this.damage = 0;
    this.engineOn = true;
    this.throttle = 0; this.brake = 0; this.steerInput = 0;
    this.handbrake = 0;
    this.lastCollision = 0;
    this.onGround = false;
    this.slipEnergy = 0;
    this._groundedFrames = 0;

    const w = opts.halfExtents ?? [1.3, 1.65, 4.0];
    const Ixx = this.mass / 12 * (w[1] * w[1] + w[2] * w[2]);
    const Iyy = this.mass / 12 * (w[0] * w[0] + w[2] * w[2]);
    const Izz = this.mass / 12 * (w[0] * w[0] + w[1] * w[1]);
    this.inertiaLocal = new THREE.Vector3(Ixx, Iyy, Izz);
    this.invInertiaLocal = new THREE.Vector3(1 / Ixx, 1 / Iyy, 1 / Izz);

    this.collision = new CollisionWorld();
    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._right = new THREE.Vector3();
  }

  addWheel(w) { this.wheels.push(w); return w; }

  get forward() { return this._fwd.set(0, 0, -1).applyQuaternion(this.quaternion); }
  get up() { return this._up.set(0, 1, 0).applyQuaternion(this.quaternion); }
  get right() { return this._right.set(1, 0, 0).applyQuaternion(this.quaternion); }
  get speed() { return this.velocity.length(); }
  get speedKmh() { return this.velocity.length() * 3.6; }
  get forwardSpeed() { return this.velocity.dot(this.forward); }

  applyForce(force, worldPoint, dt) {
    this.velocity.addScaledVector(force, this.invMass * dt);
    if (worldPoint) {
      const r = _v1.copy(worldPoint).sub(this.position);
      const torque = _v2.crossVectors(r, force);
      const localT = torque.clone().applyQuaternion(_q1.copy(this.quaternion).invert());
      localT.multiply(this.invInertiaLocal);
      this.angularVelocity.addScaledVector(localT.applyQuaternion(this.quaternion), dt);
    }
  }

  applyAngularImpulse(worldTorque, dt) {
    const localT = worldTorque.clone().applyQuaternion(_q1.copy(this.quaternion).invert());
    localT.multiply(this.invInertiaLocal);
    this.angularVelocity.addScaledVector(localT.applyQuaternion(this.quaternion), dt);
  }

  reset(pos, headingY) {
    this.position.copy(pos);
    this.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), headingY);
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this._groundedFrames = 0;
    this.powertrain.gear = 2;
    this.powertrain.rpm = this.powertrain.idleRpm;
    for (const w of this.wheels) { w.omega = 0; w.steerAngle = 0; w.spinAngle = 0; }
  }

  /** main integration step */
  step(dt, ctl) {
    const throttle = THREE.MathUtils.clamp(ctl.throttle, 0, 1);
    const brake = THREE.MathUtils.clamp(ctl.brake, 0, 1);
    const steerIn = THREE.MathUtils.clamp(ctl.steer, -1, 1);
    const handbrake = ctl.handbrake ? 1 : 0;

    this.throttle = throttle; this.brake = brake; this.steerInput = steerIn;
    this.engineOn = ctl.engineOn !== false;

    const up = this.up.clone();
    const right = this.right.clone();

    // steering: less lock at speed
    const speed = this.velocity.length();
    const maxSteer = THREE.MathUtils.lerp(this.steerMax, this.maxSteerAtSpeed,
      Math.min(1, speed * this.steerSpeedFalloff));
    const target = steerIn * maxSteer;
    const rate = (ctl.steerRate ?? 4.2) * dt;
    for (const w of this.wheels) {
      if (!w.steerable) continue;
      const d = target - w.steerAngle;
      w.steerAngle += Math.abs(d) < rate ? d : Math.sign(d) * rate;
    }

    // gravity
    this.velocity.y -= 9.81 * dt;

    // aero drag
    const dragMag = this.dragCoefficient * speed * speed;
    if (speed > 0.01) {
      this.velocity.addScaledVector(this.velocity.clone().normalize(), -dragMag * this.invMass * dt);
    }

    // engine + gearbox
    const forwardSpeed = this.forwardSpeed;
    // Pedal behavior: S brakes in the current direction; reverse engages only
    // after the truck has nearly stopped, avoiding an abrupt direction flip.
    let driveCmd = throttle;
    let serviceBrake = brake;
    if (brake > 0) {
      if (forwardSpeed > 0.8) serviceBrake = Math.max(serviceBrake, brake);
      else if (forwardSpeed < -0.8) serviceBrake = Math.max(serviceBrake, brake);
      else if (throttle < 0.05) {
        driveCmd = -brake;
        serviceBrake = 0;
      }
    }
    driveCmd = THREE.MathUtils.clamp(driveCmd, -1, 1);
    const overSpeed = this.speedKmh > this.maxSpeedKmh;
    this.powertrain.update(dt, driveCmd, forwardSpeed, null);
    const ratio = this.powertrain.gearRatio * this.powertrain.finalDrive;
    const engineTorque = (this.engineOn && Math.abs(driveCmd) > 0.02 && !overSpeed)
      ? this.powertrain.torqueAt(this.powertrain.rpm) * Math.abs(driveCmd)
      : 0;
    // the crank torque is multiplied by the signed gear ratio, so reverse drives backwards
    const driveWheels = this.wheels.filter(w => w.driven);
    const driveTorquePerWheel = driveWheels.length ? (engineTorque * ratio) / driveWheels.length : 0;

    let contactCount = 0;

    for (const w of this.wheels) {
      const anchor = _v1.copy(w.localPos).applyQuaternion(this.quaternion).add(this.position);
      const rayDir = _v2.copy(up).multiplyScalar(-1);
      const maxLen = w.restLength + w.radius;
      const hit = this.collision.raycast(anchor, rayDir, maxLen);

      if (!hit) {
        w.contact = false; w.compression = 0; w.load = 0;
        w.omega *= (1 - 0.5 * dt);
        if (w.driven && Math.abs(driveTorquePerWheel) > 0.01) {
          const axle = right.clone().applyAxisAngle(up, w.steerAngle);
          this.applyAngularImpulse(new THREE.Vector3().crossVectors(axle, up)
            .multiplyScalar(-driveTorquePerWheel * 0.25), dt);
        }
        continue;
      }
      contactCount++;
      w.contact = true;
      w.compression = Math.min(w.travel, maxLen - hit.dist);
      const contactPoint = anchor.clone().addScaledVector(rayDir, hit.dist);
      const rVec = contactPoint.clone().sub(this.position);
      const pointVel = this.velocity.clone().add(_v3.crossVectors(this.angularVelocity, rVec));

      // suspension
      const springF = w.stiffness * w.compression;
      const wheelVel = pointVel.dot(up);
      const damperF = -w.damping * wheelVel * Math.min(1, 1 / Math.max(w.compression, 0.02));
      let Fn = Math.max(0, springF + damperF);
      w.load = Fn;
      this.applyForce(up.clone().multiplyScalar(Fn), contactPoint, dt);

      // wheel axes
      const steerQuat = _q1.setFromAxisAngle(up, w.steerAngle);
      const wheelFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(steerQuat).applyQuaternion(this.quaternion).normalize();
      const wheelRight = new THREE.Vector3(1, 0, 0).applyQuaternion(steerQuat).applyQuaternion(this.quaternion).normalize();

      // tyre: longitudinal slip
      const vLong = pointVel.dot(wheelFwd);
      const slip = vLong - w.omega * w.radius;
      w.slip = slip;
      const maxLong = Fn * w.friction;
      let Fx = -this.longStiffness * slip;
      Fx = Math.max(-maxLong, Math.min(maxLong, Fx));

      // tyre: lateral
      const vLat = pointVel.dot(wheelRight);
      const maxLat = Fn * w.friction;
      let Flat = -vLat * Math.min(this.latStiffness, Fn * 2.0);
      Flat = Math.max(-maxLat, Math.min(maxLat, Flat));
      // friction ellipse: longitudinal use eats the lateral budget
      const used = Math.abs(Fx) / Math.max(maxLong, 1);
      Flat *= Math.sqrt(Math.max(0, 1 - used * used));

      const wheelForce = wheelFwd.clone().multiplyScalar(Fx).addScaledVector(wheelRight, Flat);
      this.applyForce(wheelForce, contactPoint, dt);

      // wheel spin
      const engineDrag = this.engineOn ? -Math.sign(w.omega) * Math.min(Math.abs(w.omega) * 1.6, 90) : 0;
      let tau = -Fx * w.radius + engineDrag;
      if (w.driven) {
        // the crank power limits how much force the engine can produce:
        // F = P / v, otherwise the truck would out-accelerate its own engine
        const powerLimit = this.powertrain.maxPowerW / Math.max(2.5, Math.abs(this.forwardSpeed));
        const cap = (powerLimit / Math.max(1, driveWheels.length)) * w.radius;
        tau += Math.max(-cap, Math.min(cap, driveTorquePerWheel));
      }
      const brakeTorque = (serviceBrake * this.brakeForce + handbrake * (w.driven ? 2000 : 8000)) * 0.28;
      if (Math.abs(w.omega) > 0.05) tau -= Math.sign(w.omega) * brakeTorque;
      else if (Math.abs(driveTorquePerWheel) < brakeTorque) { w.omega = 0; tau = 0; }
      w.omega += (tau / w.inertia) * dt;
      if (!w.driven) w.omega *= (1 - 0.8 * dt);
      w.spinAngle += w.omega * dt;
      w.skid = Math.min(1, Math.abs(slip) / 6);
    }

    this.onGround = contactCount > 0;
    this.slipEnergy = this.wheels.reduce((a, w) => a + Math.abs(w.slip), 0) / Math.max(1, this.wheels.length);

    // Anti-roll correction must oppose the load imbalance. The old sign
    // amplified it, injecting yaw/roll even while the truck was parked.
    const fl = this.wheels.find(w => w.steerable && w.localPos.x > 0);
    const fr = this.wheels.find(w => w.steerable && w.localPos.x < 0);
    if (fl && fr) {
      const loadDiff = fl.load - fr.load;
      const rollRate = this.angularVelocity.dot(this.forward);
      const rollTorque = THREE.MathUtils.clamp(-loadDiff * 0.006 - rollRate * 9000, -18000, 18000);
      this.applyAngularImpulse(this.forward.clone().multiplyScalar(rollTorque), dt);
    }

    if (contactCount >= Math.min(2, this.wheels.length)) this._groundedFrames++;
    else this._groundedFrames = 0;
    // Kill solver residue only after a stable, nearly stopped landing. This
    // prevents tiny suspension asymmetries from slowly moving the parked cab.
    if (this._groundedFrames > 12 && speed < 0.12 && Math.abs(steerIn) < 0.01 &&
        Math.abs(driveCmd) < 0.02 && serviceBrake < 0.02 && !handbrake &&
        Math.abs(this.angularVelocity.y) < 0.08) {
      this.velocity.x *= 0.2;
      this.velocity.z *= 0.2;
      this.angularVelocity.multiplyScalar(0.35);
      if (this.velocity.lengthSq() < 0.0025) this.velocity.set(0, this.velocity.y, 0);
      if (this.angularVelocity.lengthSq() < 0.0004) this.angularVelocity.set(0, 0, 0);
    }

    // integrate
    this.position.addScaledVector(this.velocity, dt);
    const ang = this.angularVelocity.length();
    if (ang > 1e-5) {
      const dq = new THREE.Quaternion().setFromAxisAngle(this.angularVelocity.clone().normalize(), ang * dt);
      this.quaternion.premultiply(dq).normalize();
    }

    // static body collision
    const boxCenter = _v3.copy(this.position).addScaledVector(up, this.boxCenterY);
    const before = boxCenter.clone();
    const res = this.collision.resolve(boxCenter, this.quaternion, this.halfExtents, this.velocity);
    if (res.touched) {
      this.position.add(_v1.copy(boxCenter).sub(before));
      const impact = this.velocity.length();
      if (impact > 3) { this.lastCollision = impact; this.damage = Math.min(1, this.damage + impact * 0.003); }
      this.angularVelocity.multiplyScalar(0.7);
    }

    // fuel
    this.fuel = Math.max(0, this.fuel - dt * (0.00012 + throttle * 0.0009));
    if (this.fuel <= 0) this.engineOn = false;
  }
}
