// ─────────────────────────────────────────────────────────────
//  textures.js — procedural canvas textures (no external art)
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c, { repeat = 1, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
}
function noise(ctx, w, h, amount, size = 1) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

export function asphaltTexture(size = 512) {
  const c = canvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#33363b'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i++) {
    const g = 40 + Math.random() * 70;
    x.fillStyle = `rgba(${g},${g + 2},${g + 5},${0.1 + Math.random() * 0.35})`;
    x.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  // faint cracks
  x.strokeStyle = 'rgba(20,22,26,.55)'; x.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    x.beginPath();
    let px = Math.random() * size, py = Math.random() * size;
    x.moveTo(px, py);
    for (let k = 0; k < 7; k++) { px += (Math.random() - 0.5) * 70; py += (Math.random() - 0.5) * 70; x.lineTo(px, py); }
    x.stroke();
  }
  noise(x, size, size, 22);
  return tex(c, { repeat: 1 });
}

export function concreteTexture(size = 512) {
  const c = canvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#8d9095'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const g = 120 + Math.random() * 70;
    x.fillStyle = `rgba(${g},${g},${g + 3},${0.06 + Math.random() * 0.2})`;
    x.beginPath();
    x.arc(Math.random() * size, Math.random() * size, 1 + Math.random() * 7, 0, 7);
    x.fill();
  }
  x.strokeStyle = 'rgba(70,72,76,.5)'; x.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    x.beginPath(); x.moveTo(0, i * size / 4); x.lineTo(size, i * size / 4); x.stroke();
    x.beginPath(); x.moveTo(i * size / 4, 0); x.lineTo(i * size / 4, size); x.stroke();
  }
  noise(x, size, size, 26);
  return tex(c, { repeat: 1 });
}

export function grassTexture(size = 512) {
  const c = canvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#3d5c31'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 6000; i++) {
    const g = 60 + Math.random() * 90;
    x.strokeStyle = `rgba(${g * 0.55},${g},${g * 0.4},${0.25 + Math.random() * 0.5})`;
    x.lineWidth = 1;
    const px = Math.random() * size, py = Math.random() * size;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + (Math.random() - 0.5) * 5, py - 3 - Math.random() * 5); x.stroke();
  }
  noise(x, size, size, 18);
  return tex(c, { repeat: 1 });
}

/**
 * Building facade. Returns { map, emissiveMap } — emissive holds lit windows.
 * style: 0..3 different palettes / window grids.
 */
export function facadeTexture(style = 0, w = 512, h = 512) {
  const c = canvas(w, h), x = c.getContext('2d');
  const e = canvas(w, h), xe = e.getContext('2d');
  xe.fillStyle = '#000'; xe.fillRect(0, 0, w, h);

  const palettes = [
    { wall: '#8d8579', trim: '#6e675d', glass: '#2b3a46' },
    { wall: '#9c9a95', trim: '#7a7873', glass: '#33414c' },
    { wall: '#7d6f62', trim: '#5f544a', glass: '#2f3d47' },
    { wall: '#a4a9ae', trim: '#82878c', glass: '#26333d' },
  ];
  const p = palettes[style % palettes.length];

  x.fillStyle = p.wall; x.fillRect(0, 0, w, h);
  xe.fillStyle = '#000'; xe.fillRect(0, 0, w, h);

  const cols = 4 + (style % 3);
  const rows = 4 + ((style + 1) % 3);
  const cw = w / cols, ch = h / rows;
  const winW = cw * 0.52, winH = ch * 0.46;

  for (let r = 0; r < rows; r++) {
    for (let cI = 0; cI < cols; cI++) {
      const wx = cI * cw + (cw - winW) / 2;
      const wy = r * ch + ch * 0.28;
      // frame
      x.fillStyle = p.trim; x.fillRect(wx - 3, wy - 3, winW + 6, winH + 6);
      // glass
      x.fillStyle = p.glass; x.fillRect(wx, wy, winW, winH);
      // reflection streak
      x.fillStyle = 'rgba(255,255,255,.07)';
      x.beginPath(); x.moveTo(wx, wy + winH); x.lineTo(wx + winW * 0.5, wy); x.lineTo(wx + winW * 0.85, wy); x.lineTo(wx + winW * 0.35, wy + winH); x.closePath(); x.fill();
      // lit window (emissive)
      if (Math.random() < 0.22) {
        const warm = Math.random() < 0.7;
        const col = warm ? [255, 208, 140] : [170, 210, 255];
        xe.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        xe.fillRect(wx, wy, winW, winH);
        x.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},.55)`;
        x.fillRect(wx, wy, winW, winH);
      }
    }
    // floor separator
    x.fillStyle = 'rgba(0,0,0,.16)';
    x.fillRect(0, r * ch + ch - 4, w, 4);
  }
  // grime at the bottom
  const grd = x.createLinearGradient(0, h * 0.72, 0, h);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.28)');
  x.fillStyle = grd; x.fillRect(0, 0, w, h);
  noise(x, w, h, 16);

  return { map: tex(c, { repeat: 1 }), emissiveMap: tex(e, { repeat: 1 }) };
}

export function roofTexture(size = 256) {
  const c = canvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#4a4d52'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 3000; i++) {
    const g = 60 + Math.random() * 80;
    x.fillStyle = `rgba(${g},${g},${g + 4},${0.15 + Math.random() * 0.4})`;
    x.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  x.strokeStyle = 'rgba(35,37,40,.6)'; x.lineWidth = 3;
  for (let i = 0; i <= 3; i++) { x.beginPath(); x.moveTo(i * size / 3, 0); x.lineTo(i * size / 3, size); x.stroke(); }
  noise(x, size, size, 24);
  return tex(c, { repeat: 1 });
}

export function metalTexture(size = 256) {
  const c = canvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#9aa0a6'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    x.strokeStyle = `rgba(255,255,255,${Math.random() * 0.12})`;
    x.beginPath(); const y = Math.random() * size; x.moveTo(0, y); x.lineTo(size, y); x.stroke();
  }
  noise(x, size, size, 20);
  return tex(c, { repeat: 1 });
}

/* ── particle sprites ── */
export function flameSprite(size = 128) {
  const c = canvas(size, size), x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,235,1)');
  g.addColorStop(0.22, 'rgba(255,214,110,.95)');
  g.addColorStop(0.5, 'rgba(255,140,30,.72)');
  g.addColorStop(0.78, 'rgba(200,60,10,.28)');
  g.addColorStop(1, 'rgba(120,30,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function smokeSprite(size = 128) {
  const c = canvas(size, size), x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(190,190,195,.55)');
  g.addColorStop(0.45, 'rgba(120,120,128,.3)');
  g.addColorStop(1, 'rgba(60,60,66,0)');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function dropletSprite(size = 64) {
  const c = canvas(size, size), x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,.95)');
  g.addColorStop(0.4, 'rgba(190,228,255,.6)');
  g.addColorStop(1, 'rgba(150,200,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function glowSprite(size = 128) {
  const c = canvas(size, size), x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function waterNormal(size = 256) {
  const c = canvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#8080ff'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const px = Math.random() * size, py = Math.random() * size, r = 6 + Math.random() * 26;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(150,150,255,.55)'); g.addColorStop(1, 'rgba(128,128,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
  }
  return tex(c, { repeat: 1, srgb: false });
}
