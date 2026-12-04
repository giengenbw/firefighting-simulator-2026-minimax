// ─────────────────────────────────────────────────────────────
//  sky.js — sky dome, sun, fog, day/dusk/night presets
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

const PRESETS = {
  day: {
    top: 0x2f6fb5, horizon: 0xa9c8e4, sun: 0xfff4e0, sunI: 3.1,
    hemiSky: 0xbcd7f2, hemiGround: 0x50504a, hemiI: 0.85,
    amb: 0x6a7684, ambI: 0.35, fog: 0xbcd0e4, fogNear: 90, fogFar: 460,
    sunElev: 58, sunAzim: 128, exposure: 1.0
  },
  dusk: {
    top: 0x1d2b4d, horizon: 0xf08a3c, sun: 0xffb268, sunI: 2.3,
    hemiSky: 0x5d6f96, hemiGround: 0x3a3028, hemiI: 0.6,
    amb: 0x4a4356, ambI: 0.35, fog: 0xb9713e, fogNear: 70, fogFar: 380,
    sunElev: 6.5, sunAzim: 285, exposure: 1.05
  },
  night: {
    top: 0x05070f, horizon: 0x121c30, sun: 0x9fb4e0, sunI: 0.42,
    hemiSky: 0x1b2740, hemiGround: 0x101216, hemiI: 0.35,
    amb: 0x27324a, ambI: 0.3, fog: 0x0a1020, fogNear: 60, fogFar: 330,
    sunElev: 42, sunAzim: 200, exposure: 1.15
  }
};

const VERT = `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
varying vec3 vWorld;
void main() {
  vec3 dir = normalize(vWorld);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  float t = pow(clamp(dir.y, 0.0, 1.0), 0.42);
  vec3 col = mix(horizonColor, topColor, t);
  float sun = pow(max(dot(dir, normalize(sunDir)), 0.0), 340.0);
  float glow = pow(max(dot(dir, normalize(sunDir)), 0.0), 7.0);
  col += sunColor * sun * 2.4;
  col += sunColor * glow * 0.20;
  float below = smoothstep(0.0, -0.12, dir.y);
  col = mix(col, horizonColor * 0.55, below);
  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.preset = 'dusk';
    this.p = { ...PRESETS.dusk };

    const geo = new THREE.SphereGeometry(1400, 32, 20);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color() },
        horizonColor: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunColor: { value: new THREE.Color() }
      },
      vertexShader: VERT, fragmentShader: FRAG,
      side: THREE.BackSide, depthWrite: false, fog: false
    });
    this.dome = new THREE.Mesh(geo, this.mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 320;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    const sc = this.sun.shadow.camera;
    sc.left = -85; sc.right = 85; sc.top = 85; sc.bottom = -85;
    sc.updateProjectionMatrix();
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.7);
    scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xffffff, 0.35);
    scene.add(this.amb);

    scene.fog = new THREE.Fog(0xbcd0e4, 90, 460);
    this.apply('dusk');
  }

  apply(name) {
    const p = PRESETS[name] || PRESETS.dusk;
    this.preset = name;
    this.p = p;
    this.mat.uniforms.topColor.value.setHex(p.top);
    this.mat.uniforms.horizonColor.value.setHex(p.horizon);
    this.mat.uniforms.sunColor.value.setHex(p.sun);
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunI;
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemiI;
    this.amb.color.setHex(p.amb);
    this.amb.intensity = p.ambI;
    this.scene.fog.color.setHex(p.fog);
    this.scene.fog.near = p.fogNear;
    this.scene.fog.far = p.fogFar;
    this.renderer.toneMappingExposure = p.exposure;
    this.updateSun();
  }

  updateSun() {
    const p = this.p;
    const el = THREE.MathUtils.degToRad(p.sunElev);
    const az = THREE.MathUtils.degToRad(p.sunAzim);
    const dir = new THREE.Vector3(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az)
    );
    this.sunDir = dir;
    this.mat.uniforms.sunDir.value.copy(dir);
    this._sunOffset = dir.clone().multiplyScalar(160);
  }

  /** keep the shadow frustum around the player */
  follow(target) {
    if (!this._sunOffset) this.updateSun();
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).add(this._sunOffset);
    this.dome.position.copy(target);
  }

  get isNight() { return this.preset === 'night'; }
  get isDusk() { return this.preset === 'dusk'; }
}
