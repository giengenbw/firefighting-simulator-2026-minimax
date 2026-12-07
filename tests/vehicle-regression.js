import * as THREE from 'three';
import { Vehicle, Wheel } from '../public/src/systems/vehicle.js';
import { Truck } from '../public/src/systems/truck.js';
import { Input } from '../public/src/core/input.js';

const results = document.querySelector('#results');
let failures = 0;
function check(name, passed, detail) {
  const li = document.createElement('li');
  li.className = passed ? 'pass' : 'fail';
  li.textContent = `${passed ? 'PASS' : 'FAIL'} — ${name}${detail ? `: ${detail}` : ''}`;
  results.append(li);
  console[passed ? 'info' : 'error']('[Regression]', li.textContent);
  if (!passed) failures++;
}

const vehicle = new Vehicle({ mass: 12800, halfExtents: [1.3, 1.65, 4], boxCenterY: 1.65,
  comOffset: [0, 0.7, -0.3], steerMax: 0.62, drag: 3 });
for (const w of [
  { position: [-0.901, -0.055, -2.242], steer: true, stiffness: 235000 },
  { position: [0.901, -0.055, -2.242], steer: true, stiffness: 235000 },
  { position: [-0.761, -0.052, 2.006], stiffness: 205000 },
  { position: [0.761, -0.052, 2.006], stiffness: 205000 }
]) vehicle.addWheel(new Wheel({ ...w, drive: true, radius: 0.456, restLength: 0.30,
  travel: 0.25, damping: 27000, friction: 1.05 }));
vehicle.reset(new THREE.Vector3(-36, 0.8, 70), -Math.PI / 2);
vehicle.collision.groundY = 0;

// Let suspension settle before measuring parked drift.
for (let i = 0; i < 240; i++) vehicle.step(1 / 120, { throttle: 0, brake: 0, steer: 0, handbrake: 0, engineOn: true });
const start = vehicle.position.clone();
for (let i = 0; i < 1200; i++) vehicle.step(1 / 120, { throttle: 0, brake: 0, steer: 0, handbrake: 0, engineOn: true });
const drift = vehicle.position.distanceTo(start);
check('10 秒无输入保持停车', drift < 0.02 && vehicle.speedKmh < 0.5,
  `位移 ${drift.toFixed(3)} m，速度 ${vehicle.speedKmh.toFixed(2)} km/h`);

for (let i = 0; i < 240; i++) vehicle.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: 0, engineOn: true });
const speedBeforeBrake = vehicle.speedKmh;
check('W / 油门输入能驱动车辆', vehicle.speedKmh > 2,
  `2 秒后速度 ${vehicle.speedKmh.toFixed(1)} km/h；位置 ${vehicle.position.toArray().map(n=>n.toFixed(2)).join('/')}, 速度矢量 ${vehicle.velocity.toArray().map(n=>n.toFixed(2)).join('/')}; 接地 ${vehicle.wheels.filter(w=>w.contact).length}/4，挡位 ${vehicle.powertrain.gearLabel}，转速 ${vehicle.powertrain.rpm.toFixed(0)} rpm，轮速 ${vehicle.wheels.map(w=>w.omega.toFixed(1)).join('/')}，滑移 ${vehicle.wheels.map(w=>w.slip.toFixed(2)).join('/')}`);
for (let i = 0; i < 360; i++) vehicle.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: 0, engineOn: true });
check('S / 服务制动能降低车速', vehicle.speedKmh < speedBeforeBrake,
  `${speedBeforeBrake.toFixed(1)} → ${vehicle.speedKmh.toFixed(1)} km/h`);
for (let i = 0; i < 360; i++) vehicle.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: 0, engineOn: true });
check('停车后持续按 S 可挂倒挡', vehicle.forwardSpeed < -0.5,
  `纵向速度 ${vehicle.forwardSpeed.toFixed(2)} m/s，挡位 ${vehicle.powertrain.gearLabel}`);

const canvas = document.createElement('canvas');
document.body.append(canvas);
const input = new Input(canvas);
const move = new MouseEvent('mousemove', { clientX: 100, clientY: 100 });
Object.defineProperties(move, { movementX: { value: 32 }, movementY: { value: -12 } });
window.dispatchEvent(move);
check('鼠标移动产生自由视角增量', input.mouse.dx === 32 && input.mouse.dy === -12,
  `dx ${input.mouse.dx}, dy ${input.mouse.dy}`);
input.endFrame();
check('每帧清空鼠标增量', input.mouse.dx === 0 && input.mouse.dy === 0);

const truck = new Truck(new THREE.Scene());
const loaded = await truck.loadModel('../public/models/lizard_hlf20.glb', '../public/models/lizard_hlf20.meta.json');
const glass = [];
for (const name of ['symmetry_glass', 'glass', 'exterior_unwrap_window', 'exterior_unwrap_glass',
  'unwrap_glass', 'front_left_door_window_1.001', 'front_left_door_window_2']) {
  const node = truck.model?.getObjectByName(name);
  node?.traverse(o => {
    if (o.isMesh) for (const material of (Array.isArray(o.material) ? o.material : [o.material])) glass.push(material);
  });
}
check('真实 HLF 20 模型加载成功', loaded.ok);
check('驾驶室窗玻璃可透视', glass.length > 0 && glass.every(m => m.transparent && m.opacity <= 0.25 && !m.depthWrite),
  `${glass.length} 个玻璃材质已设透明`);

check('回归检查无失败项', failures === 0, `${failures} 项失败`);
document.title = failures ? '回归检查失败' : '回归检查通过';
