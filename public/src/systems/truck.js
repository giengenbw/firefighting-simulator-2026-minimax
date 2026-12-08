// ─────────────────────────────────────────────────────────────
//  truck.js — assembles the loaded GLB into a playable vehicle:
//  wheel steering/spin, beacons, roof monitor, hand line
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const REST_COMPRESSION = 0.149;   // static suspension compression (m)

// The rim meshes live in the mod's separate wheel scene. Which rim belongs
// to which wheel, which way its axle points and where the discs of a dual
// wheel sit all come from the vehicle pack manifest, so a different truck
// needs no code change here.
const RIM_FALLBACK = /rim|reifen|tire|tyre/i;
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export class Truck {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'Truck';
    scene.add(this.root);

    this.model = null;
    this.meta = null;
    this.wheels = [];
    this.beacons = [];
    this.blitzers = [];
    this.ready = false;
    this.usedFallback = false;
    this.comOffset = new THREE.Vector3(0, 0.7, -0.3);
    this.aimYaw = 0; this.aimPitch = 0.12;
    this.monitorOn = false;
    this.hoseDeployed = false;
    this.beaconsOn = false;

    this.monitor = this._buildMonitor();
    this.hose = this._buildHose();
    this.root.add(this.monitor.pivot);
    this.root.add(this.hose.group);
    this.headlights = [];
    // Future vehicle packs can map each shutter to one or more GLTF nodes.
    // Metadata format: { equipmentDoors: [{ id, nodes: [], axis, distance, duration }] }
    this.equipmentDoors = new Map();
    this.doorDefinitions = [];
  }

  /**
   * 载入车辆模型。url / metaUrl 来自车辆包 manifest，
   * 因此换车只需要换一个 manifest，游戏逻辑不动。
   */
  async loadModel(url, metaUrl) {
    const loader = new GLTFLoader();
    let gltf = null, meta = null;
    try {
      // fetch first: GLTFLoader.loadAsync never rejects on an HTTP error,
      // so a missing GLB would hang the loading screen forever
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
      const buf = await res.arrayBuffer();
      gltf = await new Promise((resolve, reject) => {
        loader.parse(buf, '', resolve, reject);
      });
    } catch (e) {
      console.warn('GLB load failed, using fallback truck:', e);
      this.buildFallback();
      return { ok: false, error: String(e) };
    }
    try {
      const mres = await fetch(metaUrl, { cache: 'no-cache' });
      meta = mres.ok ? await mres.json() : null;
    } catch (e) { meta = null; }
    this.meta = meta;
    this.model = gltf.scene;
    this.root.add(this.model);
    this.model.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    this._bindWheels();
    this._bindLights();
    this._configureCabGlass();
    this._bindEquipmentDoors();
    this._placeMonitor();
    this.ready = true;
    return { ok: true };
  }

  _findNode(name) {
    if (!this.model || !name) return null;
    let found = null;
    this.model.traverse(o => { if (!found && o.name === name) found = o; });
    return found;
  }
  _findNodeLike(re) {
    let found = null;
    if (!this.model) return null;
    this.model.traverse(o => { if (!found && re.test(o.name)) found = o; });
    return found;
  }

  _configureCabGlass() {
    const names = this.meta?.cabGlass || [
      'symmetry_glass', 'glass', 'exterior_unwrap_window',
      'exterior_unwrap_glass', 'unwrap_glass',
      'front_left_door_window_1.001', 'front_left_door_window_2'
    ];
    const found = [];
    for (const name of names) {
      const node = this._findNode(name);
      if (!node) continue;
      node.traverse(o => {
        if (!o.isMesh) return;
        const wasArray = Array.isArray(o.material);
        const source = wasArray ? o.material : [o.material];
        const configured = source.map(material => {
          const glass = material.clone();
          glass.transparent = true;
          glass.opacity = Math.min(glass.opacity ?? 1, 0.24);
          glass.depthWrite = false;
          glass.side = THREE.DoubleSide;
          return glass;
        });
        o.material = wasArray ? configured : configured[0];
        o.renderOrder = 2;
        found.push(o.name || name);
      });
    }
    console.info(`[Truck] cab glass configured: ${found.length} mesh(es)`, found);
  }

  getCabCameraLocal(out = new THREE.Vector3()) {
    // The exported indoorCamera node does not map to the browser vehicle's
    // transformed model frame; this calibrated point sits behind the windshield.
    return out.set(-0.58, 3.0, -3.4).sub(this.comOffset);
  }

  _bindWheels() {
    this.wheels = [];
    const metaWheels = (this.meta && this.meta.wheels) || [];
    if (metaWheels.length) {
      for (const w of metaWheels) {
        const node = this._findNode(w.node);
        if (!node) continue;
        // the mod's front pivots carry a 0.245 m outboard offset that belongs
        // to the steering knuckle; the rim has to turn on the axle line
        if (Math.abs(node.position.x) > 0.05) node.position.x = 0;
        const rec = this._registerWheel(node, w.id, w.steer !== false);
        this._addTyres(rec, w);
      }
      return;
    }
    // fallback: pick up meshes that look like wheels
    this.model.traverse(o => {
      if (o.isMesh && /wheel|tire|reifen|rim/i.test(o.name)) {
        this._registerWheel(o, o.name, false);
      }
    });
  }

  /**
   * The mod ships the rims only (the Conti Hybrid tyre is a base-game asset),
   * so build the tyre casings here and parent them to the rim nodes: they
   * inherit the steering and the spin for free.
   *
   * The rim meshes are authored with their rotation axis on the local X axis
   * and the disc facing sideways, so a tyre is a hollow ring coaxial with
   * that axis: a lathe profile revolved around Y and turned onto X.
   */
  _addTyres(rec, metaWheel) {
    const rim = this._findRimNode(rec, metaWheel);
    if (!rim) return;
    const radius = metaWheel.radius || 0.456;   // tyre outer radius
    const width = metaWheel.width || 0.305;     // tyre width
    const inner = 0.28;                          // overlaps the rim flange
    const half = width / 2;
    const shoulder = half * 0.76;                // rounded tread shoulder
    // a dual wheel carries two discs: the manifest lists their offsets
    const offsets = (metaWheel.dualOffsets && metaWheel.dualOffsets.length)
      ? metaWheel.dualOffsets : [0];
    const axis = metaWheel.axleAxis || 'x';     // rim axle axis in rim space

    // tyre cross-section: bead on the rim, bulged tread, bead again
    const profile = [
      new THREE.Vector2(inner, -half),
      new THREE.Vector2(radius - 0.021, -half),
      new THREE.Vector2(radius, -shoulder),
      new THREE.Vector2(radius, shoulder),
      new THREE.Vector2(radius - 0.021, half),
      new THREE.Vector2(inner, half),
      new THREE.Vector2(inner, -half),
    ];
    const geo = new THREE.LatheGeometry(profile, 28);
    const rubber = new THREE.MeshStandardMaterial({
      color: 0x14151a, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide,
    });
    for (const off of offsets) {
      const tyre = new THREE.Mesh(geo, rubber);
      // the lathe is built around Y, turn it onto the rim axle
      if (axis === 'x') tyre.rotation.z = -Math.PI / 2;
      else if (axis === 'z') tyre.rotation.x = Math.PI / 2;
      if (axis === 'x') tyre.position.set(off, 0, 0);
      else if (axis === 'y') tyre.position.set(0, off, 0);
      else tyre.position.set(0, 0, off);
      tyre.castShadow = true;
      tyre.receiveShadow = true;
      tyre.name = 'tyre_' + metaWheel.id;
      rim.add(tyre);
    }
  }

  /** The rim mesh of a wheel: named by the manifest, otherwise the first
   *  mesh under the pivot that looks like a rim. */
  _findRimNode(rec, metaWheel) {
    if (metaWheel.rim) {
      const named = this._findNode(metaWheel.rim);
      if (named) return named;
    }
    let found = null;
    rec.node.traverse(o => {
      if (!found && o.isMesh && RIM_FALLBACK.test(o.name || '')) found = o;
    });
    return found || rec.node;
  }

  _modelPos(node) {
    const p = new THREE.Vector3();
    node.getWorldPosition(p);
    if (this.model) this.model.worldToLocal(p);
    return p;
  }

  _registerWheel(node, id, steerable) {
    const rec = {
      node, id: id || node.name,
      baseQuat: node.quaternion.clone(),
      basePos: node.position.clone(),
      steer: !!steerable, physIndex: -1, spinAngle: 0
    };
    node.userData.truckWheel = rec;
    this.wheels.push(rec);
    return rec;
  }

  _bindLights() {
    this.beacons = []; this.blitzers = [];
    const grab = (rec, colorHex) => {
      const node = rec.node;
      const mats = [];
      node.traverse(o => {
        if (o.isMesh) {
          o.material = o.material.clone();
          mats.push(o.material);
          if (!o.material.emissive) o.material.emissive = new THREE.Color(0xffffff);
          o.material.emissiveIntensity = 0.12;
        }
      });
      const pos = this._modelPos(node);
      return { node, mats, color: new THREE.Color(colorHex), pos, phase: Math.random() * 6.28 };
    };
    for (const b of ((this.meta && this.meta.beacons) || [])) {
      const node = this._findNode(b.node) || this._findNodeLike(/beacon/i);
      if (!node) continue;
      this.beacons.push(grab({ node }, b.color || 0x2a6fff));
    }
    for (const b of ((this.meta && this.meta.blitzers) || [])) {
      const node = this._findNode(b.node) || this._findNodeLike(/blitzer|flash/i);
      if (!node) continue;
      this.blitzers.push(grab({ node }, b.color || 0x2a6fff));
    }
  }

  _placeMonitor() {
    const existing = this._findNodeLike(/monitor|kanone|cannon|turm/i);
    const bb = new THREE.Box3().setFromObject(this.model);
    const roofY = bb.max.y;
    if (existing) {
      const p = this._modelPos(existing);
      this.monitor.pivot.position.copy(p);
      this.monitor.barrel.visible = false;
    } else {
      this.monitor.pivot.position.set(0, roofY - 0.15, -1.0);
    }
    this.roofY = roofY;
  }

  _bindEquipmentDoors() {
    this.equipmentDoors.clear();
    const definitions = this.meta?.equipmentDoors || [];
    for (const def of definitions) {
      const nodes = (def.nodes || (def.node ? [def.node] : []))
        .map(name => this._findNode(name)).filter(Boolean);
      if (!nodes.length) {
        console.warn('[Truck] equipment door node missing:', def.id, def.nodes || def.node);
        continue;
      }
      const axis = ['x', 'y', 'z'].includes(def.axis) ? def.axis : 'y';
      const rec = {
        id: def.id || nodes[0].name, nodes,
        closed: nodes.map(node => node.position.clone()),
        axis, distance: Number(def.distance) || 1.1,
        duration: Math.max(0.1, Number(def.duration) || 1.2),
        progress: 0, target: 0
      };
      this.equipmentDoors.set(rec.id, rec);
    }
    this.doorDefinitions = definitions;
    console.info(`[Truck] equipment doors registered: ${this.equipmentDoors.size}`);
  }

  /** Open/close one configured equipment shutter by id. */
  setEquipmentDoor(id, open) {
    const door = this.equipmentDoors.get(id);
    if (!door) return false;
    door.target = open ? 1 : 0;
    console.info(`[Truck] equipment door ${id}: ${open ? 'opening' : 'closing'}`);
    return true;
  }

  /** Queryable for future UI, mission and vehicle-specific controls. */
  getEquipmentDoors() {
    return [...this.equipmentDoors.values()].map(({ id, progress, target }) => ({ id, progress, open: target > 0.5 }));
  }

  _buildMonitor() {
    const pivot = new THREE.Group(); pivot.name = 'MonitorPivot';
    const steel = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.45, metalness: 0.7 });
    const red = new THREE.MeshStandardMaterial({ color: 0xb4342f, roughness: 0.4, metalness: 0.35 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8b23a, roughness: 0.3, metalness: 0.9 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.16, 16), steel);
    base.position.y = 0.08; pivot.add(base);

    const yawNode = new THREE.Group(); yawNode.position.y = 0.16; pivot.add(yawNode);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.34, 14), red);
    body.rotation.z = Math.PI / 2; body.position.y = 0.26; yawNode.add(body);

    const pitchNode = new THREE.Group(); pitchNode.position.set(0, 0.26, 0); yawNode.add(pitchNode);
    const barrel = new THREE.Group(); pitchNode.add(barrel);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.95, 14), steel);
    tube.rotation.x = Math.PI / 2; tube.position.z = -0.42; barrel.add(tube);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 0.16, 12), brass);
    nozzle.rotation.x = Math.PI / 2; nozzle.position.z = -0.94; barrel.add(nozzle);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -1.04); barrel.add(muzzle);
    return { pivot, yawNode, pitchNode, barrel, muzzle };
  }

  _buildHose() {
    const group = new THREE.Group(); group.name = 'Handline'; group.visible = false;
    const holder = new THREE.Group();
    holder.position.set(1.3, 1.6, -2.1);
    group.add(holder);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: 0x2f333a, roughness: 0.4, metalness: 0.7 }));
    pipe.rotation.x = Math.PI / 2; pipe.position.z = -0.4; holder.add(pipe);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.8 }));
    grip.position.set(0, -0.1, -0.1); holder.add(grip);
    const nozzle = new THREE.Object3D(); nozzle.position.set(0, 0, -0.86); holder.add(nozzle);
    return { group, holder, nozzle };
  }

  setAim(yaw, pitch) {
    this.aimYaw = yaw; this.aimPitch = pitch;
    // yaw is measured in the truck frame: the barrel points along -Z,
    // so yaw = atan2(-dx, -dz); positive pitch aims up
    this.monitor.yawNode.rotation.y = yaw;
    this.monitor.pitchNode.rotation.x = pitch;
    this.hose.holder.rotation.y = yaw * 0.85;
    this.hose.holder.rotation.x = pitch * 0.9;
  }

  getStream(out) {
    if (this.hoseDeployed) {
      this.hose.nozzle.getWorldPosition(out.pos);
      out.dir.set(0, 0, -1).applyQuaternion(this.hose.holder.getWorldQuaternion(_q)).normalize();
    } else {
      this.monitor.muzzle.getWorldPosition(out.pos);
      out.dir.set(0, 0, -1).applyQuaternion(this.monitor.pitchNode.getWorldQuaternion(_q)).normalize();
    }
    return out;
  }

  setBeacons(on) {
    this.beaconsOn = !!on;
    if (!on) {
      for (const b of [...this.beacons, ...this.blitzers]) {
        for (const m of b.mats) m.emissiveIntensity = 0.1;
      }
    }
  }

  /** the roof monitor stays mounted; this toggles its water flow state */
  setMonitorActive(on) {
    this.monitorOn = !!on;
    this.monitor.pivot.visible = true;
  }

  /** the hand line is only visible while it is deployed */
  setHoseActive(on) {
    this.hoseDeployed = !!on;
    this.hose.group.visible = !!on;
  }

  setHeadlights(on) {
    if (!this.headlights.length) {
      for (const [x, z] of [[-0.95, -3.9], [0.95, -3.9]]) {
        const l = new THREE.SpotLight(0xfff0d4, 0, 75, 0.66, 0.5, 1.2);
        l.position.set(x, 1.3, z);
        l.target.position.set(x * 1.5, 0, z - 28);
        this.root.add(l); this.root.add(l.target);
        this.headlights.push(l);
      }
    }
    for (const l of this.headlights) l.intensity = on ? 4.2 : 0;
  }

  /** match visual wheels to physics wheels */
  bindPhysics(vehicle) {
    const metaWheels = (this.meta && this.meta.wheels) || [];
    for (const w of this.wheels) {
      const mw = metaWheels.find(m => m.node === w.node.name || m.id === w.id);
      let local;
      if (mw && mw.position) {
        // the meta is already in the three.js frame (truck-root space)
        local = new THREE.Vector3(...mw.position).sub(this.comOffset);
      } else {
        // the model keeps GIANTS coordinates (nose +Z); rotate into three.js
        const mp = this._modelPos(w.node);
        local = new THREE.Vector3(-mp.x, mp.y, -mp.z).sub(this.comOffset);
      }
      let best = -1, bd = Infinity;
      vehicle.wheels.forEach((p, j) => {
        const d = p.localPos.distanceTo(local);
        if (d < bd) { bd = d; best = j; }
      });
      w.physIndex = best;
      if (mw) w.steer = mw.steer !== false;
      else {
        const front = /FL|FR|VL|VR/i.test(w.id) || (bd < 0.4 && local.z < 0);
        w.steer = front;
      }
    }
  }

  update(dt, vehicle, t) {
    if (!this.ready) return;
    // model root sits at the truck's ground origin (CoM is 0.7 m above it)
    const off = _v.copy(this.comOffset).applyQuaternion(vehicle.quaternion);
    this.root.position.copy(vehicle.position).sub(off);
    this.root.quaternion.copy(vehicle.quaternion);

    for (const door of this.equipmentDoors.values()) {
      const step = dt / door.duration;
      door.progress += THREE.MathUtils.clamp(door.target - door.progress, -step, step);
      for (let i = 0; i < door.nodes.length; i++) {
        const node = door.nodes[i];
        node.position.copy(door.closed[i]);
        node.position[door.axis] += door.distance * door.progress;
      }
    }

    for (const w of this.wheels) {
      const phys = vehicle.wheels[w.physIndex];
      const spin = phys ? phys.spinAngle : 0;
      const compression = phys ? phys.compression : REST_COMPRESSION;
      const steer = phys ? phys.steerAngle : 0;
      w.node.position.y = w.basePos.y + (compression - REST_COMPRESSION);
      _e.set(spin, steer, 0, 'YXZ');
      w.node.quaternion.copy(w.baseQuat).multiply(_q.setFromEuler(_e));
    }

    if (this.beaconsOn) {
      const blink = Math.sin(t * 12) * 0.5 + 0.5;
      for (const b of this.beacons) {
        const on = 0.25 + blink * 3.4;
        for (const m of b.mats) { m.emissive.copy(b.color); m.emissiveIntensity = on; }
      }
      const blink2 = Math.sin(t * 16 + 1.4) * 0.5 + 0.5;
      for (const b of this.blitzers) {
        const on = 0.2 + blink2 * 3.0;
        for (const m of b.mats) { m.emissive.copy(b.color); m.emissiveIntensity = on; }
      }
    } else {
      for (const b of [...this.beacons, ...this.blitzers]) {
        for (const m of b.mats) m.emissiveIntensity = 0.1;
      }
    }
  }

  /* ══════ procedural fallback truck ══════ */
  buildFallback() {
    this.usedFallback = true;
    this.model = new THREE.Group();
    this.root.add(this.model);
    const red = new THREE.MeshStandardMaterial({ color: 0xc41d24, roughness: 0.35, metalness: 0.3 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xd8e02a, roughness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x14212b, roughness: 0.15, metalness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.9 });

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.3, 2.7), red);
    cab.position.set(0, 1.65, -2.5); cab.castShadow = true; this.model.add(cab);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.05, 5.1), red);
    body.position.set(0, 1.5, 1.1); body.castShadow = true; this.model.add(body);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.12), glass);
    win.position.set(0, 2.15, -3.85); this.model.add(win);
    for (let i = 0; i < 5; i++) {
      const chev = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.22), yellow);
      chev.position.set(0, 0.55 + i * 0.5, 3.7); this.model.add(chev);
    }
    const roller = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.7, 0.25), dark);
    roller.position.set(0, 1.5, -3.05); this.model.add(roller);
    roller.name = 'fallback_rear_shutter';
    this.meta = { equipmentDoors: [{ id: 'rear_shutter', node: roller.name, axis: 'y', distance: 1.45 }] };
    this._bindEquipmentDoors();

    // wheels
    const tyre = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.95 });
    const rim = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.3, metalness: 0.85 });
    const wpos = [[-0.901, 0.494, -2.542], [0.901, 0.494, -2.542], [-0.761, 0.498, 1.706], [0.761, 0.498, 1.706]];
    const ids = ['FL', 'FR', 'RL', 'RR'];
    wpos.forEach((p, i) => {
      const g = new THREE.Group();
      g.position.set(...p);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.456, 0.456, 0.305, 18), tyre);
      t.rotation.z = Math.PI / 2; g.add(t);
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.32, 12), rim);
      r.rotation.z = Math.PI / 2; g.add(r);
      this.model.add(g);
      const rec = this._registerWheel(g, ids[i], i < 2);
      rec.basePos.set(...p);
    });

    // beacons
    for (const x of [-0.7, 0.7]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x1a3a8a, emissive: 0x2a6fff, emissiveIntensity: 0.2, roughness: 0.3 }));
      b.position.set(x, 2.9, -2.5);
      this.model.add(b);
      this.beacons.push({ node: b, mats: [b.material], color: new THREE.Color(0x2a6fff), pos: b.position.clone(), phase: Math.random() * 6.28 });
    }
    const bb = new THREE.Box3().setFromObject(this.model);
    this.monitor.pivot.position.set(0, bb.max.y - 0.1, 0.4);
    this.ready = true;
  }
}
