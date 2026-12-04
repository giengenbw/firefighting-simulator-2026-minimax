// ─────────────────────────────────────────────────────────────
//  fire.js — particle fields, fire entities, spread, extinguish
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { flameSprite, smokeSprite, dropletSprite } from '../world/textures.js';

const PVERT = `
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (320.0 / max(0.001, -mv.z));
  gl_Position = projectionMatrix * mv;
}`;

const PFRAG = `
uniform sampler2D map;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 t = texture2D(map, gl_PointCoord);
  float a = t.a * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * t.rgb, a);
}`;

export class ParticleField {
  constructor(scene, { capacity = 2000, texture, additive = true, depthWrite = false } = {}) {
    this.cap = capacity;
    this.count = 0;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.siz = new Float32Array(capacity);
    this.alp = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.fade = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alp, 1));
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture } },
      vertexShader: PVERT, fragmentShader: PFRAG,
      transparent: true, depthWrite,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 8 : 6;
    scene.add(this.points);
    this.geo = geo;
  }

  spawn(x, y, z, vx, vy, vz, opts = {}) {
    let i = this.count;
    if (i >= this.cap) {
      // recycle the oldest
      i = 0; this.count = this.cap;
    } else this.count++;
    const p = i * 3;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.vel[p] = vx; this.vel[p + 1] = vy; this.vel[p + 2] = vz;
    const c = opts.color || [1, 1, 1];
    this.col[p] = c[0]; this.col[p + 1] = c[1]; this.col[p + 2] = c[2];
    this.baseSize[i] = opts.size ?? 1;
    this.siz[i] = opts.size ?? 1;
    this.alp[i] = opts.alpha ?? 1;
    this.life[i] = opts.life ?? 1;
    this.maxLife[i] = opts.life ?? 1;
    this.grav[i] = opts.gravity ?? 0;
    this.drag[i] = opts.drag ?? 0.4;
    this.grow[i] = opts.grow ?? 0;
    this.fade[i] = opts.alpha ?? 1;
    return i;
  }

  update(dt) {
    const n = this.count;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) { this.alp[i] = 0; this.siz[i] = 0; continue; }
      this.life[i] -= dt;
      const p = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[p] *= dr; this.vel[p + 1] *= dr; this.vel[p + 2] *= dr;
      this.vel[p + 1] += this.grav[i] * dt;
      this.pos[p] += this.vel[p] * dt;
      this.pos[p + 1] += this.vel[p + 1] * dt;
      this.pos[p + 2] += this.vel[p + 2] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.siz[i] = this.baseSize[i] * (1 + this.grow[i] * (1 - t));
      this.alp[i] = this.fade[i] * Math.min(1, t * 2.2);
    }
    this.geo.setDrawRange(0, this.count);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
  }

  clear() { this.count = 0; this.life.fill(0); this.alp.fill(0); this.siz.fill(0); this.geo.setDrawRange(0, 0); }
}

export class FireSystem {
  constructor(scene, city, quality = 'high') {
    this.scene = scene;
    this.city = city;
    this.quality = quality;
    this.fires = [];
    this.nextId = 1;
    this.density = quality === 'low' ? 0.45 : quality === 'medium' ? 0.75 : 1;

    const flameTex = flameSprite();
    const smokeTex = smokeSprite();
    const dropTex = dropletSprite();
    this.flames = new ParticleField(scene, { capacity: quality === 'low' ? 900 : 2600, texture: flameTex, additive: true });
    this.smoke = new ParticleField(scene, { capacity: quality === 'low' ? 700 : 1800, texture: smokeTex, additive: false });
    this.water = new ParticleField(scene, { capacity: quality === 'low' ? 600 : 1600, texture: dropTex, additive: false });

    this.lights = [];
    for (let i = 0; i < 5; i++) {
      const l = new THREE.PointLight(0xff7a1e, 0, 26, 2);
      l.visible = false;
      scene.add(l);
      this.lights.push(l);
    }
    this.scorches = [];
  }

  ignite(target, intensity = 0.55) {
    if (!target) return null;
    const existing = this.fires.find(f => f.target === target);
    if (existing) { existing.intensity = Math.max(existing.intensity, intensity); existing.fuel = Math.max(existing.fuel, 40); return existing; }
    const f = {
      id: this.nextId++,
      target,
      kind: target.kind,
      pos: target.pos.clone(),
      radius: target.kind === 'building' ? 4.2 : target.kind === 'tree' ? 2.0 : 2.4,
      intensity,
      fuel: target.kind === 'building' ? 240 : target.kind === 'tree' ? 55 : 40,
      spreadCd: 1.2 + Math.random() * 2,
      burnTime: 0,
      scorch: null,
      smokeT: 0
    };
    this.fires.push(f);
    return f;
  }

  get activeFires() { return this.fires.filter(f => f.intensity > 0.02); }

  /** distance from a ray to a sphere; returns hit distance or Infinity */
  static raySphere(o, d, c, r) {
    const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
    const b = ox * d.x + oy * d.y + oz * d.z;
    const cc = ox * ox + oy * oy + oz * oz - r * r;
    const disc = b * b - cc;
    if (disc < 0) return Infinity;
    const s = Math.sqrt(disc);
    const t0 = -b - s;
    if (t0 >= 0) return t0;
    const t1 = -b + s;
    return t1 >= 0 ? t1 : Infinity;
  }

  /** returns the amount of fire energy that was put out */
  applyStream(origin, dir, amount, dt) {
    let put = 0;
    for (const f of this.fires) {
      if (f.intensity <= 0.02) continue;
      const t = FireSystem.raySphere(origin, dir, f.pos, f.radius * 1.5 + 1.2);
      if (t === Infinity) continue;
      if (t > 60) continue;
      const kill = amount * dt * 1.15 * (1 - Math.min(0.75, t / 90));
      f.intensity = Math.max(0, f.intensity - kill);
      f.fuel = Math.max(0, f.fuel - kill * 4);
      put += kill;
    }
    return put;
  }

  update(dt, cameraPos) {
    // growth & burn
    for (const f of this.fires) {
      if (f.intensity > 0.02) {
        f.burnTime += dt;
        f.intensity = Math.min(1, f.intensity + dt * 0.035);
        f.fuel -= dt * (1 + f.intensity * 1.6);
        if (f.fuel <= 0) { f.intensity = Math.max(0, f.intensity - dt * 0.25); }
      }
      // spread
      f.spreadCd -= dt;
      if (f.spreadCd <= 0 && f.intensity > 0.45) {
        f.spreadCd = 1.4 + Math.random() * 1.8;
        const rate = (f.kind === 'tree' ? 0.55 : f.kind === 'car' ? 0.3 : 0.18) * f.intensity;
        for (const t of this.city.fireTargets) {
          if (t === f.target) continue;
          const d = f.pos.distanceTo(t.pos);
          if (d > 16) continue;
          if (Math.random() < rate * 0.16) {
            this.ignite(t, 0.3 + Math.random() * 0.3);
            break;
          }
        }
      }
    }

    // particles
    const flameRate = 26 * this.density;
    for (const f of this.fires) {
      if (f.intensity <= 0.02) continue;
      const n = Math.max(1, Math.floor(flameRate * f.intensity * dt * 12));
      const h = f.radius * (0.9 + f.intensity * 1.5);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * f.radius * 0.85;
        const x = f.pos.x + Math.cos(a) * r;
        const z = f.pos.z + Math.sin(a) * r;
        const y = f.pos.y + Math.random() * 0.7;
        const up = 3.2 + Math.random() * 4.5 * f.intensity;
        this.flames.spawn(x, y, z,
          (Math.random() - 0.5) * 1.4, up, (Math.random() - 0.5) * 1.4,
          {
            size: 1.1 + Math.random() * 1.9 * f.intensity + h * 0.25,
            life: 0.42 + Math.random() * 0.55,
            color: [1, 0.55 + Math.random() * 0.35, 0.12],
            alpha: 0.85,
            gravity: 3.2, drag: 0.8, grow: -0.4
          });
      }
      // smoke
      f.smokeT -= dt;
      if (f.smokeT <= 0) {
        f.smokeT = 0.06 / Math.max(0.25, this.density);
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * f.radius;
        this.smoke.spawn(
          f.pos.x + Math.cos(a) * r, f.pos.y + h * 0.6, f.pos.z + Math.sin(a) * r,
          (Math.random() - 0.5) * 1.1, 2.4 + Math.random() * 2.4, (Math.random() - 0.5) * 1.1,
          {
            size: 2.4 + Math.random() * 2.6, life: 2.6 + Math.random() * 3,
            color: [0.22, 0.21, 0.21], alpha: 0.5, gravity: 0.9, drag: 0.35, grow: 2.2
          });
      }
      // scorch the building
      if (f.kind === 'building' && f.target.mat && !f.scorch) {
        const s = f.target.size;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(s.x * 1.01, s.y * 1.01, s.z * 1.01),
          new THREE.MeshBasicMaterial({ color: 0x120c08, transparent: true, opacity: 0, depthWrite: false })
        );
        m.position.copy(f.target.pos);
        this.scene.add(m);
        f.scorch = m;
        this.scorches.push(m);
      }
      if (f.scorch) {
        f.scorch.material.opacity = Math.min(0.72, f.scorch.material.opacity + dt * 0.05 * f.intensity);
      }
    }

    // lights: nearest few fires
    const act = this.fires.filter(f => f.intensity > 0.05)
      .sort((a, b) => a.pos.distanceToSquared(cameraPos) - b.pos.distanceToSquared(cameraPos));
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i];
      const f = act[i];
      if (!f) { l.visible = false; l.intensity = 0; continue; }
      l.visible = true;
      l.position.set(f.pos.x, f.pos.y + 2.4, f.pos.z);
      l.color.setRGB(1, 0.42 + Math.random() * 0.1, 0.1);
      l.intensity = (12 + Math.random() * 7) * f.intensity;
      l.distance = 18 + f.intensity * 16;
    }

    this.flames.update(dt);
    this.smoke.update(dt);
    this.water.update(dt);
  }

  spawnWater(origin, dir, speed, dt) {
    const n = 3;
    for (let i = 0; i < n; i++) {
      const spread = 0.055;
      const dx = dir.x + (Math.random() - 0.5) * spread;
      const dy = dir.y + (Math.random() - 0.5) * spread;
      const dz = dir.z + (Math.random() - 0.5) * spread;
      const l = Math.hypot(dx, dy, dz);
      const sp = speed * (0.85 + Math.random() * 0.3);
      this.water.spawn(
        origin.x, origin.y, origin.z,
        dx / l * sp, dy / l * sp, dz / l * sp,
        { size: 0.35 + Math.random() * 0.4, life: 1.4, color: [0.75, 0.88, 1], alpha: 0.75, gravity: -9.8, drag: 0.12, grow: 0.2 }
      );
    }
  }

  reset() {
    this.fires.length = 0;
    this.flames.clear(); this.smoke.clear(); this.water.clear();
    for (const s of this.scorches) { this.scene.remove(s); s.geometry.dispose(); }
    this.scorches.length = 0;
    for (const l of this.lights) { l.visible = false; l.intensity = 0; }
  }
}
