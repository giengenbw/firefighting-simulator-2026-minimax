// ─────────────────────────────────────────────────────────────
//  city.js — procedural city: roads, blocks, buildings, props
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { asphaltTexture, concreteTexture, grassTexture, facadeTexture, roofTexture, metalTexture } from './textures.js';

export const CITY = {
  ROAD_W: 16,
  BLOCK: 56,
  PITCH: 72,
  GRID: 4,
  CURB: 0.16
};

function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function instanced(geo, mat, transforms, name = '') {
  const mesh = new THREE.InstancedMesh(geo, mat, transforms.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  transforms.forEach((t, i) => {
    e.set(t.rx || 0, t.ry || 0, t.rz || 0);
    q.setFromEuler(e);
    p.set(t.x, t.y, t.z);
    s.set(t.sx ?? t.s ?? 1, t.sy ?? t.s ?? 1, t.sz ?? t.s ?? 1);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

export class City {
  constructor(scene, seed = 20261204) {
    this.scene = scene;
    this.rnd = mulberry(seed);
    this.group = new THREE.Group();
    this.group.name = 'City';
    scene.add(this.group);

    this.colliders = [];      // {min,max}
    this.hydrants = [];      // Vector3
    this.fireTargets = [];   // {pos, size, kind, mesh, mat}
    this.buildings = [];
    this.trees = [];
    this.lampPosts = [];
    this.parkedCars = [];
    this.station = null;
    this.spawn = new THREE.Vector3(0, 0, 0);
    this.forest = null;

    this._build();
  }

  _addBoxCollider(cx, cy, cz, sx, sy, sz) {
    this.colliders.push({
      min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
      max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2)
    });
  }

  _build() {
    const R = this.rnd;
    const { ROAD_W, BLOCK, PITCH, GRID } = CITY;
    const span = GRID * PITCH + ROAD_W;

    // ── textures ──
    const asphalt = asphaltTexture(512); asphalt.repeat.set(6, 6);
    const asphalt2 = asphaltTexture(512); asphalt2.repeat.set(6, 6);
    const concrete = concreteTexture(512); concrete.repeat.set(4, 4);
    const grass = grassTexture(512); grass.repeat.set(40, 40);
    const roofT = roofTexture(256); roofT.repeat.set(3, 3);
    this.tex = { asphalt, concrete, grass, roofT };

    // ── ground ──
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // dirt apron around the city
    const dirt = new THREE.Mesh(
      new THREE.PlaneGeometry(span + 260, span + 260),
      new THREE.MeshStandardMaterial({ color: 0x6d6047, roughness: 1 })
    );
    dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.005;
    dirt.receiveShadow = true;
    this.group.add(dirt);

    const roadMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.88, metalness: 0.02 });
    const roadMat2 = new THREE.MeshStandardMaterial({ map: asphalt2, roughness: 0.88, metalness: 0.02 });

    // ── roads ──
    const linePos = [];
    for (let i = 0; i <= GRID; i++) {
      const p = -span / 2 + ROAD_W / 2 + i * PITCH;
      // road along Z
      const rz = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, span + 200), roadMat);
      rz.rotation.x = -Math.PI / 2; rz.position.set(p, 0.02, 0);
      rz.receiveShadow = true; this.group.add(rz);
      // road along X
      const rx = new THREE.Mesh(new THREE.PlaneGeometry(span + 200, ROAD_W), roadMat2);
      rx.rotation.x = -Math.PI / 2; rx.position.set(0, 0.03, p);
      rx.receiveShadow = true; this.group.add(rx);
      linePos.push(p);
    }

    // ── lane markings (dashed centre lines) ──
    const dashGeo = new THREE.PlaneGeometry(2.6, 0.22);
    dashGeo.rotateX(-Math.PI / 2);
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.7 });
    const dashes = [];
    for (const p of linePos) {
      for (let t = -span / 2 - 40; t < span / 2 + 40; t += 7) {
        dashes.push({ x: p, y: 0.045, z: t });
        dashes.push({ x: t, y: 0.05, z: p });
      }
    }
    const dashMesh = instanced(dashGeo, white, dashes, 'dashes');
    dashMesh.castShadow = false;
    this.group.add(dashMesh);

    // crosswalks
    const cwGeo = new THREE.PlaneGeometry(0.55, 4.4);
    cwGeo.rotateX(-Math.PI / 2);
    const cws = [];
    for (const px of linePos) {
      for (const pz of linePos) {
        for (let k = -3; k <= 3; k++) {
          cws.push({ x: px + k * 1.1, y: 0.05, z: pz - ROAD_W / 2 - 2.4 });
          cws.push({ x: px + k * 1.1, y: 0.05, z: pz + ROAD_W / 2 + 2.4 });
          cws.push({ x: px - ROAD_W / 2 - 2.4, y: 0.055, z: pz + k * 1.1 });
          cws.push({ x: px + ROAD_W / 2 + 2.4, y: 0.055, z: pz + k * 1.1 });
        }
      }
    }
    const cwMesh = instanced(cwGeo, white, cws, 'crosswalks');
    cwMesh.castShadow = false;
    this.group.add(cwMesh);

    // ── blocks ──
    const facadeMats = [];
    for (let i = 0; i < 4; i++) {
      const f = facadeTexture(i);
      facadeMats.push(new THREE.MeshStandardMaterial({
        map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff,
        emissiveIntensity: 0, roughness: 0.82, metalness: 0.04
      }));
    }
    this.facadeMats = facadeMats;
    const roofMat = new THREE.MeshStandardMaterial({ map: roofT, roughness: 0.95 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.9 });

    const blocks = [];
    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        const cx = -span / 2 + ROAD_W + i * PITCH + BLOCK / 2;
        const cz = -span / 2 + ROAD_W + j * PITCH + BLOCK / 2;
        blocks.push({ i, j, cx, cz });
      }
    }

    const stationBlock = blocks[1 * GRID + 2];
    const parkBlocks = new Set([blocks[0 * GRID + 0], blocks[3 * GRID + 3], blocks[0 * GRID + 3]]);

    for (const b of blocks) {
      // sidewalk ring
      const sw = 3;
      const sides = [
        [b.cx, b.cz - BLOCK / 2 + sw / 2, BLOCK, sw],
        [b.cx, b.cz + BLOCK / 2 - sw / 2, BLOCK, sw],
        [b.cx - BLOCK / 2 + sw / 2, b.cz, sw, BLOCK - sw * 2],
        [b.cx + BLOCK / 2 - sw / 2, b.cz, sw, BLOCK - sw * 2]
      ];
      for (const [sx, sz, w, d] of sides) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, CITY.CURB, d), sidewalkMat);
        m.position.set(sx, CITY.CURB / 2, sz);
        m.receiveShadow = true; m.castShadow = true;
        this.group.add(m);
      }

      if (b === stationBlock) { this._buildStation(b); continue; }
      if (parkBlocks.has(b)) { this._buildPark(b); continue; }

      // buildings: split the block into 4 quadrants
      const inner = BLOCK / 2 - sw - 1.5;
      for (let qx = 0; qx < 2; qx++) {
        for (let qz = 0; qz < 2; qz++) {
          if (R() < 0.14) continue;                    // empty lot
          const qcx = b.cx + (qx === 0 ? -inner / 2 : inner / 2);
          const qcz = b.cz + (qz === 0 ? -inner / 2 : inner / 2);
          const w = 12 + R() * 11;
          const d = 12 + R() * 11;
          const tall = R();
          const h = 6 + Math.pow(tall, 2.1) * 46;
          this._addBuilding(qcx, qcz, w, d, h, Math.floor(R() * 4));
        }
      }
      // occasional yard props
      if (R() < 0.4) this._addParkingLot(b);
    }

    this._addStreetFurniture(linePos, span);
    this._addForest(span);
    this.roadLines = linePos;
    this.spawn.set(linePos[2] - 4.5, 0, linePos[2] + 12);
  }

  _addBuilding(cx, cz, w, d, h, style) {
    const mat = this.facadeMats[style % this.facadeMats.length];
    const geo = new THREE.BoxGeometry(w, h, d);
    // scale UVs so the facade tiles at a constant real-world size
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (w / 12), uv.getY(i) * (h / 12));
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, h / 2 + CITY.CURB, cz);
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);

    // roof slab
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.5, d + 0.5), this.tex ? null : null);
    roof.visible = false; roof.geometry.dispose();
    const roofMesh = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.6, 0.45, d + 0.6),
      new THREE.MeshStandardMaterial({ map: this.tex.roofT, roughness: 0.95 })
    );
    roofMesh.position.set(cx, h + CITY.CURB + 0.2, cz);
    roofMesh.castShadow = true; roofMesh.receiveShadow = true;
    this.group.add(roofMesh);

    // rooftop clutter on some
    if (h > 14 && this.rnd() < 0.7) {
      const n = 1 + Math.floor(this.rnd() * 3);
      for (let k = 0; k < n; k++) {
        const ac = new THREE.Mesh(
          new THREE.BoxGeometry(1.6 + this.rnd(), 0.9 + this.rnd() * 0.6, 1.4 + this.rnd()),
          new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.6, metalness: 0.4 })
        );
        ac.position.set(cx + (this.rnd() - 0.5) * (w - 3), h + CITY.CURB + 0.9, cz + (this.rnd() - 0.5) * (d - 3));
        ac.castShadow = true; ac.receiveShadow = true;
        this.group.add(ac);
      }
    }

    this._addBoxCollider(cx, h / 2 + CITY.CURB, cz, w, h + CITY.CURB, d);
    const rec = {
      mesh, roof: roofMesh, pos: new THREE.Vector3(cx, h / 2 + CITY.CURB, cz),
      size: new THREE.Vector3(w, h, d), kind: 'building', burn: 1,
      mat, baseEmissive: 0
    };
    this.buildings.push(rec);
    this.fireTargets.push(rec);
    return rec;
  }

  _buildStation(b) {
    const g = new THREE.Group();
    g.position.set(b.cx, 0, b.cz);
    this.group.add(g);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d4, roughness: 0.75 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc4161c, roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.9 });

    // main hall
    const hall = new THREE.Mesh(new THREE.BoxGeometry(38, 9, 22), wallMat);
    hall.position.set(0, 4.5 + CITY.CURB, -4);
    hall.castShadow = true; hall.receiveShadow = true;
    g.add(hall);
    // red band
    const band = new THREE.Mesh(new THREE.BoxGeometry(38.3, 1.3, 22.3), redMat);
    band.position.set(0, 7.4 + CITY.CURB, -4);
    band.castShadow = true; g.add(band);
    // roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(39, 0.5, 23),
      new THREE.MeshStandardMaterial({ map: this.tex.roofT, roughness: 0.95 }));
    roof.position.set(0, 9.2 + CITY.CURB, -4);
    roof.castShadow = true; g.add(roof);

    // three garage bays (dark openings)
    const bayW = 6.4, bayH = 5.2;
    for (let i = -1; i <= 1; i++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(bayW, bayH, 0.6), darkMat);
      bay.position.set(i * 9, bayH / 2 + CITY.CURB, 7.1);
      g.add(bay);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.7, 0.35, 0.8), redMat);
      frame.position.set(i * 9, bayH + CITY.CURB, 7.2);
      g.add(frame);
    }
    // apron
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(38, 16),
      new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.9 }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(0, 0.04, 12);
    apron.receiveShadow = true; g.add(apron);

    // sign
    const sign = new THREE.Mesh(new THREE.BoxGeometry(16, 1.6, 0.3),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff2020, emissiveIntensity: 0.55 }));
    sign.position.set(0, 10.4 + CITY.CURB, 7.1);
    g.add(sign);
    this.stationSign = sign;

    this._addBoxCollider(b.cx, 5 + CITY.CURB, b.cz - 4, 38, 10 + CITY.CURB, 22);
    this.station = {
      pos: new THREE.Vector3(b.cx, 0, b.cz + 13),
      inside: new THREE.Vector3(b.cx, 0, b.cz + 4),
      radius: 9,
      sign
    };
    // station is burnable too
    this.fireTargets.push({
      mesh: hall, pos: new THREE.Vector3(b.cx, 4.5, b.cz - 4),
      size: new THREE.Vector3(38, 9, 22), kind: 'building', burn: 1.2
    });
  }

  _buildPark(b) {
    const g = new THREE.Group();
    g.position.set(b.cx, 0, b.cz);
    this.group.add(g);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(CITY.BLOCK - 4, CITY.BLOCK - 4),
      new THREE.MeshStandardMaterial({ map: this.tex.grass, roughness: 1 }));
    lawn.rotation.x = -Math.PI / 2; lawn.position.y = 0.03;
    lawn.receiveShadow = true; g.add(lawn);
    const R = this.rnd;
    for (let i = 0; i < 16; i++) {
      const t = this._addTree(
        b.cx + (R() - 0.5) * (CITY.BLOCK - 10),
        b.cz + (R() - 0.5) * (CITY.BLOCK - 10),
        1 + R() * 0.7
      );
      this.trees.push(t);
    }
    // pond
    if (R() < 0.6) {
      const pond = new THREE.Mesh(new THREE.CircleGeometry(6 + R() * 4, 24),
        new THREE.MeshStandardMaterial({ color: 0x2b5a7a, roughness: 0.15, metalness: 0.3 }));
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(b.cx + (R() - 0.5) * 12, 0.05, b.cz + (R() - 0.5) * 12);
      g.add(pond);
    }
  }

  _addParkingLot(b) {
    const R = this.rnd;
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(18, 26),
      new THREE.MeshStandardMaterial({ map: this.tex.asphalt, roughness: 0.92 }));
    lot.rotation.x = -Math.PI / 2;
    lot.position.set(b.cx + (R() - 0.5) * 20, 0.02, b.cz + (R() - 0.5) * 20);
    lot.receiveShadow = true;
    this.group.add(lot);
  }

  _addTree(x, z, s = 1) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.22 * s, 2.2 * s, 6),
      new THREE.MeshStandardMaterial({ color: 0x5a4432, roughness: 0.95 }));
    trunk.position.set(x, 1.1 * s, z);
    trunk.castShadow = true;
    this.group.add(trunk);
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 * s, 0),
      new THREE.MeshStandardMaterial({ color: 0x3f6b33, roughness: 0.9, flatShading: true }));
    leaf.position.set(x, (2.6 + 0.6 * s) * s, z);
    leaf.castShadow = true;
    this.group.add(leaf);
    this._addBoxCollider(x, 3 * s, z, 0.5 * s, 6 * s, 0.5 * s);
    const rec = { pos: new THREE.Vector3(x, 0, z), leaf, trunk, s };
    this.fireTargets.push({ pos: new THREE.Vector3(x, 2.2 * s, z), size: new THREE.Vector3(3 * s, 5 * s, 3 * s), kind: 'tree', burn: 0.55, rec });
    return rec;
  }

  _addStreetFurniture(linePos, span) {
    const R = this.rnd;
    const { ROAD_W, CURB } = CITY;
    const half = ROAD_W / 2 + 1.6;

    // ── street lights ──
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.15, 7.2, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x54585e, roughness: 0.6, metalness: 0.5 });
    const headGeo = new THREE.BoxGeometry(1.5, 0.22, 0.5);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cf, emissive: 0xffd79a, emissiveIntensity: 0.0, roughness: 0.4
    });
    const poleT = [], headT = [];
    for (const p of linePos) {
      for (let t = -span / 2 + 10; t < span / 2; t += 26) {
        for (const side of [-1, 1]) {
          const x = p + side * half, z = t + R() * 6;
          poleT.push({ x, y: 3.6, z });
          headT.push({ x: x - side * 0.7, y: 7.1, z });
        }
      }
    }
    this.lampMat = headMat;
    if (poleT.length) {
      const pm = instanced(poleGeo, poleMat, poleT, 'lampPoles');
      this.group.add(pm);
      const hm = instanced(headGeo, headMat, headT, 'lampHeads');
      hm.castShadow = false;
      this.group.add(hm);
      this.lampPosts = headT;
    }

    // ── hydrants ──
    const hydGeo = new THREE.CylinderGeometry(0.16, 0.19, 0.85, 8);
    const hydMat = new THREE.MeshStandardMaterial({ color: 0xd2181f, roughness: 0.45, metalness: 0.25 });
    const capGeo = new THREE.SphereGeometry(0.17, 8, 6);
    const hydT = [], capT = [];
    for (const p of linePos) {
      for (let t = -span / 2 + 18; t < span / 2; t += 34) {
        for (const side of [-1, 1]) {
          const x = p + side * (ROAD_W / 2 + 2.1), z = t + R() * 10;
          hydT.push({ x, y: 0.42 + CURB, z });
          capT.push({ x, y: 0.88 + CURB, z });
          this.hydrants.push(new THREE.Vector3(x, 0, z));
        }
      }
    }
    if (hydT.length) {
      this.group.add(instanced(hydGeo, hydMat, hydT, 'hydrants'));
      this.group.add(instanced(capGeo, hydMat, capT, 'hydrantCaps'));
    }

    // ── trees along the sidewalks ──
    for (const p of linePos) {
      for (let t = -span / 2 + 14; t < span / 2; t += 30) {
        if (R() < 0.45) continue;
        const side = R() < 0.5 ? -1 : 1;
        this.trees.push(this._addTree(p + side * (ROAD_W / 2 + 2.4), t + R() * 8, 0.85 + R() * 0.35));
      }
    }

    // ── parked cars ──
    this._addParkedCars(linePos, span);

    // ── bins & benches ──
    const binGeo = new THREE.CylinderGeometry(0.32, 0.28, 0.95, 8);
    const binMat = new THREE.MeshStandardMaterial({ color: 0x2f4f36, roughness: 0.7, metalness: 0.3 });
    const bins = [];
    for (const p of linePos) {
      for (let t = -span / 2 + 24; t < span / 2; t += 46) {
        bins.push({ x: p + (ROAD_W / 2 + 2.2), y: 0.47 + CURB, z: t + R() * 10 });
        bins.push({ x: p - (ROAD_W / 2 + 2.2), y: 0.47 + CURB, z: t + R() * 10 });
      }
    }
    if (bins.length) this.group.add(instanced(binGeo, binMat, bins, 'bins'));
  }

  _addParkedCars(linePos, span) {
    const R = this.rnd;
    const { ROAD_W } = CITY;
    const colors = [0xb03a2e, 0x2f4f79, 0xd8d8d4, 0x2b2b2e, 0x7a7a76, 0x3d6b4a];
    const bodyGeo = new THREE.BoxGeometry(1.78, 0.72, 4.3);
    const cabGeo = new THREE.BoxGeometry(1.62, 0.62, 2.1);
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1d2a33, roughness: 0.25, metalness: 0.5 });
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 });
    wheelGeo.rotateZ(Math.PI / 2);

    for (const p of linePos) {
      for (let t = -span / 2 + 12; t < span / 2; t += 16 + R() * 12) {
        if (R() < 0.45) continue;
        const side = R() < 0.5 ? -1 : 1;
        const alongZ = R() < 0.7;
        const off = ROAD_W / 2 - 1.3;
        const x = alongZ ? p + side * off : t + R() * 6;
        const z = alongZ ? t + R() * 6 : p + side * off;
        const rot = alongZ ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2);
        const col = colors[Math.floor(R() * colors.length)];
        const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.45 });

        const body = new THREE.Mesh(bodyGeo, mat);
        body.position.set(x, 0.62, z); body.rotation.y = rot;
        body.castShadow = true; body.receiveShadow = true;
        this.group.add(body);
        const cab = new THREE.Mesh(cabGeo, glassMat);
        cab.position.set(x, 1.24, z); cab.rotation.y = rot;
        cab.castShadow = true;
        this.group.add(cab);
        for (const [dx, dz] of [[0.82, 1.4], [0.82, -1.4], [-0.82, 1.4], [-0.82, -1.4]]) {
          const w = new THREE.Mesh(wheelGeo, wheelMat);
          const rx = alongZ ? dx * side : dz;
          const rz = alongZ ? dz : -dx * side;
          w.position.set(x + rx * (alongZ ? 1 : 0) + (alongZ ? 0 : rz * 0), 0.32, z + (alongZ ? rz : rx * 0));
          w.rotation.y = rot;
          this.group.add(w);
        }
        this._addBoxCollider(x, 0.8, z, alongZ ? 1.9 : 4.4, 1.6, alongZ ? 4.4 : 1.9);
        this.parkedCars.push({ pos: new THREE.Vector3(x, 0, z), body, cab });
        this.fireTargets.push({ pos: new THREE.Vector3(x, 0.9, z), size: new THREE.Vector3(1.8, 1.6, 4.3), kind: 'car', burn: 0.8 });
      }
    }
  }

  _addForest(span) {
    const R = this.rnd;
    const cx = span / 2 + 130, cz = -span / 2 - 40;
    const g = new THREE.Group();
    this.group.add(g);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(320, 300),
      new THREE.MeshStandardMaterial({ map: this.tex.grass, roughness: 1 }));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(cx, 0.02, cz);
    lawn.receiveShadow = true; g.add(lawn);
    for (let i = 0; i < 90; i++) {
      const x = cx + (R() - 0.5) * 290, z = cz + (R() - 0.5) * 270;
      if (Math.abs(x - cx) < 40 && Math.abs(z - cz) < 40) continue;
      const t = this._addTree(x, z, 1.1 + R() * 0.9);
      this.trees.push(t);
    }
    this.forest = { center: new THREE.Vector3(cx, 0, cz), radius: 150 };
  }

  /** night-time emissive tuning */
  setNight(isNight) {
    const em = isNight ? 1.35 : 0;
    for (const m of this.facadeMats) m.emissiveIntensity = em;
    this.lampMat && (this.lampMat.emissiveIntensity = isNight ? 2.4 : 0);
    this.stationSign && (this.stationSign.material.emissiveIntensity = isNight ? 1.4 : 0.55);
  }

  setDusk(isDusk) {
    for (const m of this.facadeMats) m.emissiveIntensity = isDusk ? 0.45 : 0;
  }
}
