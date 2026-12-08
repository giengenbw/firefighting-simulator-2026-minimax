// ─────────────────────────────────────────────────────────────
//  main.js — 消防指挥官 / Fire Commander (HLF 20)
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { Input } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { Sky } from './world/sky.js';
import { City } from './world/city.js';
import { Vehicle, Wheel } from './systems/vehicle.js';
import { Truck } from './systems/truck.js';
import { FireSystem } from './systems/fire.js';
import { WaterSystem } from './systems/water.js';
import { MissionRunner, MISSIONS } from './systems/missions.js';
import { HUD } from './ui/hud.js';
import { VehicleRegistry, FALLBACK_PACK } from './systems/registry.js';

const $ = (id) => document.getElementById(id);
const BUILD = '2026.12.07-b5';
console.log('[FireCommander] build', BUILD, '| parked stability, responsive throttle, mouse look and cab glass');

/* ══════════════════ renderer ══════════════════ */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, 2600);
camera.position.set(-36, 8, 86);

const input = new Input(canvas);
const audio = new AudioEngine();
const hud = new HUD();
const sky = new Sky(scene, renderer);

const G = {
  phase: 'loading',
  camMode: 0,
  time: 0,
  hydrantConnected: false,
  orbitYaw: 0.7, orbitPitch: 0.42, orbitDist: 18,
  lookYaw: 0, lookPitch: 0,
  selectedMission: MISSIONS[0],
  mission: null,
  settings: { shadow: 'high', dpr: 1, fx: 'high', vol: 0.7, time: 'dusk' }
};

/* ══════════════════ world ══════════════════ */
const city = new City(scene, 20261204);
city.setDusk(true);

const fire = new FireSystem(scene, city, 'high');

/* ══════════════════ vehicle pack ══════════════════
   一款消防车 = 一个 manifest（public/vehicles/<id>.json）。
   物理参数、车轮、装备都从这里来，换车只改 manifest。 */
const registry = new VehicleRegistry();
const pack = await registry.resolve();

const water = new WaterSystem(pack.equipment);

const COM = new THREE.Vector3().fromArray(pack.physics.comOffset);
const vehicle = new Vehicle({
  mass: pack.physics.mass,
  halfExtents: pack.physics.halfExtents,
  boxCenterY: pack.physics.boxCenterY,
  comOffset: [COM.x, COM.y, COM.z],
  steerMax: pack.physics.steerMax,
  drag: pack.physics.drag
});
vehicle.collision.boxes = city.colliders;

for (const w of pack.wheels) {
  vehicle.addWheel(new Wheel({
    position: w.position, radius: w.radius, width: w.width,
    steer: w.steer, drive: w.drive,
    restLength: 0.30, travel: 0.25,
    stiffness: w.stiffness, damping: 27000, friction: 1.05
  }));
}
const SPAWN_POS = new THREE.Vector3().fromArray(pack.spawn.position);
const SPAWN_HEADING = pack.spawn.heading;
vehicle.reset(SPAWN_POS.clone(), SPAWN_HEADING);

const truck = new Truck(scene);
truck.comOffset.copy(COM);

/* ══════════════════ missions ══════════════════ */
const missions = new MissionRunner({
  city, fire, water, vehicle, truck, hud
});

/* ══════════════════ camera ══════════════════ */
const camPos = new THREE.Vector3().copy(camera.position);
const camLook = new THREE.Vector3(-36, 1.6, 60);
const _fwd = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();

function updateCamera(dt) {
  _fwd.copy(vehicle.forward);
  const speedK = Math.min(1, vehicle.speedKmh / 90);

  // Mouse look is available in every vehicle view. When the pointer is not
  // locked, use per-event movement deltas so center/edge positioning is irrelevant.
  G.lookYaw = THREE.MathUtils.clamp(G.lookYaw - input.mouse.dx * 0.0025, -1.35, 1.35);
  G.lookPitch = THREE.MathUtils.clamp(G.lookPitch - input.mouse.dy * 0.002, -0.75, 0.65);
  const lookDir = _fwd.clone().applyAxisAngle(vehicle.up, G.lookYaw)
    .applyAxisAngle(vehicle.right, G.lookPitch).normalize();

  if (G.camMode === 1) {
    // cab view
    const p = truck.getCabCameraLocal().applyQuaternion(vehicle.quaternion).add(vehicle.position);
    camera.position.lerp(p, 1 - Math.pow(0.00001, dt));
    _look.copy(p).addScaledVector(lookDir, 35);
    camera.lookAt(_look);
    camera.fov = 68;
  } else if (G.camMode === 2) {
    const t = vehicle.position;
    const orbitYaw = G.orbitYaw + G.lookYaw;
    const orbitPitch = THREE.MathUtils.clamp(G.orbitPitch - G.lookPitch, -0.15, 1.2);
    _desired.set(t.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * G.orbitDist,
      t.y + 2.2 + Math.sin(orbitPitch) * G.orbitDist,
      t.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * G.orbitDist);
    _desired.y = Math.max(_desired.y, 1.2);
    camera.position.lerp(_desired, 1 - Math.pow(0.0001, dt));
    _look.copy(t).add(new THREE.Vector3(0, 1.4, 0));
    camera.lookAt(_look);
    camera.fov = 55;
  } else {
    const dist = 11.0 + speedK * 5.5;
    const height = 4.3 + speedK * 2.2;
    _desired.copy(vehicle.position)
      .addScaledVector(_fwd, -dist)
      .add(new THREE.Vector3(0, height, 0));
    _desired.y = Math.max(_desired.y, 1.5);
    camPos.lerp(_desired, 1 - Math.pow(0.0008, dt));
    camera.position.copy(camPos);
    _look.copy(vehicle.position).addScaledVector(lookDir, 12).add(new THREE.Vector3(0, 2.2, 0));
    camLook.lerp(_look, 1 - Math.pow(0.0008, dt));
    camera.lookAt(camLook);
    camera.fov = 58 + speedK * 13;
  }
  camera.updateProjectionMatrix();
}

/* ══════════════════ input mapping ══════════════════ */
function readControls() {
  const gp = input.gamepad();
  let throttle = input.down('W', 'ArrowUp') ? 1 : 0;
  let brake = input.down('S', 'ArrowDown') ? 1 : 0;
  let steer = (input.down('A', 'ArrowLeft') ? 1 : 0) - (input.down('D', 'ArrowRight') ? 1 : 0);
  let handbrake = input.down('ShiftLeft', 'ShiftRight') ? 1 : 0;
  if (gp) {
    const rt = gp.buttons[7] ? gp.buttons[7].value : 0;
    const lt = gp.buttons[6] ? gp.buttons[6].value : 0;
    const ax = gp.axes[0] || 0;
    throttle = Math.max(throttle, rt);
    brake = Math.max(brake, lt);
    if (Math.abs(ax) > 0.12) steer = -ax;
    if (gp.buttons[0] && gp.buttons[0].pressed) handbrake = 1;
  }
  return { throttle, brake, steer, handbrake, engineOn: vehicle.engineOn };
}

/* ══════════════════ game update ══════════════════ */
const streamOut = { pos: new THREE.Vector3(), dir: new THREE.Vector3() };

function updateGame(dt) {
  G.time += dt;
  const ctl = readControls();

  // ── toggles ──
  if (input.hit('L')) {
    truck.setBeacons(!truck.beaconsOn);
    hud.toast(truck.beaconsOn ? '警灯与警笛开启' : '警灯关闭');
  }
  if (input.hit('P')) {
    const on = water.togglePump();
    hud.toast(on ? '水泵启动' : '水泵关闭');
    audio.beep(on ? 660 : 420, 0.12, 0.15, 'square');
  }
  if (input.hit('M')) {
    water.monitorOn = !water.monitorOn;
    if (water.monitorOn) water.hoseOn = false;
    truck.setMonitorActive(water.monitorOn);
    hud.toast(water.monitorOn ? '车载炮展开 · 鼠标瞄准，左键喷射' : '车载炮收起');
  }
  if (input.hit('H')) {
    water.hoseOn = !water.hoseOn;
    if (water.hoseOn) water.monitorOn = false;
    truck.setHoseActive(water.hoseOn);
    hud.toast(water.hoseOn ? '水带出水 · 鼠标瞄准，左键喷射' : '水带收起');
  }
  if (input.hit('C')) {
    G.camMode = (G.camMode + 1) % 3;
    G.lookYaw = 0;
    G.lookPitch = 0;
    camPos.copy(camera.position);
    camLook.copy(camera.getWorldDirection(_look).multiplyScalar(12).add(camera.position));
    hud.toast(['追尾视角', '驾驶室视角', '环绕视角'][G.camMode]);
  }
  if (input.hit('Space')) { audio.horn(); }
  if (input.hit('F')) {
    if (nearHydrant()) {
      G.hydrantConnected = !G.hydrantConnected;
      hud.toast(G.hydrantConnected ? '已连接消火栓 · 正在补水' : '断开消火栓');
    } else {
      hud.toast('附近没有消火栓');
    }
  }
  if (input.hit('Escape')) { togglePause(); }

  // ── hydrant proximity ──
  let near = false;
  for (const h of city.hydrants) {
    if (vehicle.position.distanceToSquared(h) < 42) { near = true; break; }
  }
  const hydrantNear = near;

  // ── water ──
  const used = water.update(dt, G.hydrantConnected && hydrantNear);
  if (water.refilling && Math.random() < dt * 4) {
    // splash at the hydrant
  }

  // ── aiming & spraying ──
  const aiming = water.pumpOn && (water.monitorOn || water.hoseOn) && water.hasWater;
  if (aiming) {
    const yaw = THREE.MathUtils.clamp(input.mouse.nx * 1.6, -1.7, 1.7);
    const pitch = THREE.MathUtils.clamp(input.mouse.ny * 0.85 + 0.12, -0.18, 0.95);
    truck.setAim(yaw, pitch);
  }
  truck.setMonitorActive(water.monitorOn);
  truck.setHoseActive(water.hoseOn);

  let spraying = false;
  if (aiming && (input.mouse.down || input.down('Enter'))) {
    truck.getStream(streamOut);
    const speed = water.monitorOn ? 21 : 13;
    const liters = used / Math.max(dt, 1e-4);   // L/s
    fire.applyStream(streamOut.pos, streamOut.dir, liters * 0.9, dt);
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const p = streamOut.pos.clone().addScaledVector(streamOut.dir, t * 3);
      fire.spawnWater(p, streamOut.dir, speed, dt);
    }
    spraying = true;
    // ground splash
    if (streamOut.dir.y < -0.02) {
      const t = -streamOut.pos.y / streamOut.dir.y;
      if (t > 0 && t < 45) {
        const hit = streamOut.pos.clone().addScaledVector(streamOut.dir, t);
        if (Math.random() < 0.8) {
          fire.water.spawn(hit.x, hit.y + 0.05, hit.z,
            (Math.random() - 0.5) * 2.4, 1.4 + Math.random() * 1.6, (Math.random() - 0.5) * 2.4,
            { size: 0.5, life: 0.5, color: [0.8, 0.92, 1], alpha: 0.7, gravity: -9.8, drag: 0.4, grow: 1.2 });
        }
      }
    }
  }

  // ── systems ──
  fire.update(dt, camera.position);
  truck.update(dt, vehicle, G.time);
  sky.follow(vehicle.position);
  truck.setHeadlights(sky.isNight || sky.isDusk);

  // ── mission ──
  const st = missions.update(dt);
  if (st === 'done' && G.phase === 'playing') {
    G.phase = 'results';
    $('hud').classList.add('hidden');
  }

  // ── audio ──
  let fireNear = 0;
  for (const f of fire.fires) {
    const d = vehicle.position.distanceTo(f.pos);
    if (d < 45) fireNear = Math.max(fireNear, (1 - d / 45) * f.intensity);
  }
  audio.update(dt, {
    rpm: vehicle.powertrain.rpm,
    throttle: ctl.throttle,
    engineOn: vehicle.engineOn,
    siren: truck.beaconsOn,
    spray: spraying,
    pump: water.pumpOn,
    pressure: water.pressure,
    fireNear
  });

  // ── HUD ──
  const objText = {
    travel: '前往火场',
    fight: '扑灭全部明火',
    refill: '连接消火栓或返回消防站补水',
    return: '返回消防站'
  }[missions.state] || '';

  hud.update(dt, {
    speed: vehicle.speedKmh,
    gear: vehicle.powertrain.gearLabel,
    rpm: vehicle.powertrain.rpm,
    fuel: vehicle.fuel,
    water: water.tank,
    waterPct: water.tankPct,
    pressure: water.pressure,
    flow: water.flow,
    pump: water.pumpOn,
    monitor: water.monitorOn,
    hose: water.hoseOn,
    beacons: truck.beaconsOn,
    damage: vehicle.damage,
    missionName: (missions.active && missions.active.name) || '',
    fireDist: missions.distanceToFire === undefined ? Infinity : missions.distanceToFire,
    timeLeft: missions.timeLeft || 0,
    score: missions.score || 0,
    objectives: missions.objects,
    objectiveText: objText,
    aiming,
    spraying,
    city,
    fires: fire.fires,
    truckPos: vehicle.position,
    truckYaw: Math.atan2(vehicle.forward.x, -vehicle.forward.z)
  });
  hud.drawMinimap({
    city, fires: fire.fires,
    truckPos: vehicle.position,
    truckYaw: Math.atan2(vehicle.forward.x, -vehicle.forward.z)
  });
}

function nearHydrant() {
  for (const h of city.hydrants) {
    if (vehicle.position.distanceToSquared(h) < 36) return true;
  }
  return false;
}

/* ══════════════════ mission flow ══════════════════ */
function startMission(m) {
  G.selectedMission = m;
  fire.reset();
  water.reset();
  vehicle.reset(SPAWN_POS.clone(), SPAWN_HEADING);
  vehicle.damage = 0; vehicle.fuel = 1;
  truck.setBeacons(true);
  truck.setMonitorActive(false);
  truck.setHoseActive(false);
  water.monitorOn = false; water.hoseOn = false;
  G.hydrantConnected = false;
  camPos.set(-44, 6, 78);
  camLook.set(-36, 1.6, 68);
  missions.start(m);
  hud.hideResults();
  $('hud').classList.remove('hidden');
  $('menu').classList.remove('active');
  $('help').classList.remove('active');
  $('pause').classList.remove('active');
  G.phase = 'playing';
  audio.init(); audio.resume();
  hud.toast('警灯已开启 · ' + m.name + ' 任务开始', 4);
}

function togglePause() {
  if (G.phase === 'playing') {
    G.phase = 'paused';
    $('pause').classList.add('active');
  } else if (G.phase === 'paused') {
    G.phase = 'playing';
    $('pause').classList.remove('active');
  }
}

function quitToMenu() {
  G.phase = 'menu';
  $('hud').classList.add('hidden');
  $('pause').classList.remove('active');
  $('results').classList.remove('active');
  $('menu').classList.add('active');
  fire.reset(); water.reset();
}

/* ══════════════════ menu wiring ══════════════════ */
function buildMissionList() {
  const list = $('missionList');
  list.innerHTML = MISSIONS.map((m, i) =>
    `<button class="mission-item" data-mission="${i}"><b>${m.icon} ${m.name}</b><span>${m.desc}</span></button>`
  ).join('');
  list.querySelectorAll('.mission-item').forEach(b => {
    b.addEventListener('click', () => {
      startMission(MISSIONS[parseInt(b.dataset.mission, 10)]);
    });
  });
}
buildMissionList();

document.body.addEventListener('click', (e) => {
  const act = e.target.dataset && e.target.dataset.act;
  if (!act) return;
  switch (act) {
    case 'start': startMission(G.selectedMission); break;
    case 'mission':
      $('missionPicker').classList.toggle('hidden');
      $('settingsPanel').classList.add('hidden');
      break;
    case 'help': $('help').classList.add('active'); break;
    case 'closeHelp': $('help').classList.remove('active'); break;
    case 'settings':
      $('settingsPanel').classList.toggle('hidden');
      $('missionPicker').classList.add('hidden');
      break;
    case 'closeSettings': $('settingsPanel').classList.add('hidden'); break;
    case 'resume': togglePause(); break;
    case 'restart': startMission(G.selectedMission); break;
    case 'quit': quitToMenu(); break;
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && G.phase === 'menu') startMission(G.selectedMission);
  if (e.code === 'KeyH' && G.phase === 'menu') $('help').classList.add('active');
  if (e.code === 'Escape') {
    if ($('help').classList.contains('active')) { $('help').classList.remove('active'); return; }
    if (G.phase === 'playing' || G.phase === 'paused') togglePause();
  }
});

$('setShadow').addEventListener('change', (e) => {
  const v = e.target.value;
  renderer.shadowMap.enabled = v !== 'off';
  if (v === 'low') { renderer.shadowMap.type = THREE.BasicShadowMap; sky.sun.shadow.mapSize.set(1024, 1024); }
  else if (v === 'high') { renderer.shadowMap.type = THREE.PCFSoftShadowMap; sky.sun.shadow.mapSize.set(2048, 2048); }
  if (sky.sun.shadow.map) { sky.sun.shadow.map.dispose(); sky.sun.shadow.map = null; }
});
$('setDpr').addEventListener('change', (e) => {
  renderer.setPixelRatio(parseFloat(e.target.value));
  onResize();
});
$('setFx').addEventListener('change', (e) => {
  fire.density = e.target.value === 'low' ? 0.45 : e.target.value === 'medium' ? 0.75 : 1;
});
$('setVol').addEventListener('change', (e) => { audio.setVolume(e.target.value / 100); });
$('setTime').addEventListener('change', (e) => {
  const v = e.target.value;
  sky.apply(v);
  city.setNight(v === 'night');
  city.setDusk(v === 'dusk');
});

/* ══════════════════ resize ══════════════════ */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

/* ══════════════════ boot ══════════════════ */
async function boot() {
  const fill = $('loadFill'), msg = $('loadMsg');
  const setP = (p, t) => { fill.style.width = p + '%'; if (t) msg.textContent = t; };
  setP(15, '正在生成城市…');
  await new Promise(r => setTimeout(r, 30));
  setP(45, '正在装载 ' + (pack.name || '车辆') + ' 模型…');
  await new Promise(r => setTimeout(r, 30));
  const res = await truck.loadModel(pack.model.url, pack.model.meta);
  setP(80, '正在组装车辆…');
  await new Promise(r => setTimeout(r, 20));
  truck.bindPhysics(vehicle);
  setP(100, res.ok ? '准备就绪' : '使用备用车辆模型');
  await new Promise(r => setTimeout(r, 260));
  $('loading').classList.remove('active');
  // 只在没有任务已经开始时才回到主菜单：模型加载较慢时，
  // 用户可能已经用 Enter 直接进任务了，这时再弹菜单会盖住游戏画面。
  if (G.phase === 'loading') {
    $('menu').classList.add('active');
    G.phase = 'menu';
  }
  if (!res.ok) hud.toast('未能加载 GLB 模型，已启用程序化备用车辆', 6);
}

// expose state for automated testing / debugging
window.GAME = { G, vehicle, truck, city, fire, water, missions, camera, scene, renderer, hud, audio, input, sky, registry, pack, BUILD,
  updateCamera,
  get phase() { return G.phase; },
  start: (m) => startMission(m || G.selectedMission) };

boot();

/* ══════════════════ main loop ══════════════════ */
let last = performance.now();
let acc = 0;
const FIXED = 1 / 120;

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.06, (now - last) / 1000);
  last = now;

  if (G.phase === 'playing') {
    acc += dt;
    let steps = 0;
    while (acc >= FIXED && steps < 10) {
      vehicle.step(FIXED, readControls());
      acc -= FIXED; steps++;
    }
    // safety net: never let the truck fall out of the world
    if (vehicle.position.y < -6) {
      const p = city.station ? city.station.pos.clone() : new THREE.Vector3(-36, 0, 70);
      vehicle.reset(new THREE.Vector3(p.x, 1.0, p.z + 22), 0);
      vehicle.velocity.set(0, 0, 0);
      hud.toast('车辆复位到消防站');
    }
    updateGame(dt);
    updateCamera(dt);
  } else {
    // idle camera in menus
    if (G.phase === 'menu' || G.phase === 'results') {
      const t = G.time * 0.08;
      camera.position.set(-36 + Math.cos(t) * 46, 14 + Math.sin(t * 0.7) * 4, 46 + Math.sin(t) * 46);
      camera.lookAt(-36, 3, 30);
      G.time += dt;
    }
    fire.update(dt * 0.4, camera.position);
    truck.update(dt, vehicle, G.time);
  }

  input.endFrame();
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
