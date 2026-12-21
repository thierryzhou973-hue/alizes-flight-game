import '../vendor/three.min.js';
import { installVisualOverhaul } from './visual-overhaul.js';
import {
  SECTORS, WORLD_LENGTH, centerX, centerDX, floorY, channelHalfWidth,
  canyonLeftEdge, canyonRightEdge, wallProfile, groundProfile,
  fbm, hash2, clamp, lerp, sectorIndexAt,
} from './world.js';

const TAU = Math.PI * 2;
const DPR_CAP = 2;
// Relief monumental des parois : pas de relief plus fin (14 m) pour
// +14,5% d'étages -> parois de 1109 marches contre 970 (WALL_STEP 16).
const WALL_STEP = 14;
const WORLD_STEP = 22;
const TRAIL_POINTS = 72;
const SPEED_STREAKS = 150;
const DUST_POINTS = 780;
const SPARK_POINTS = 190;
// Canevas procéduraux cinéma : plus de pixels source pour des strates nettes
// en gros plan 1280x720 (1536 -> 2048 paroi, 1024 -> 2048 normale, 512 -> 1536 sol).
const ROCK_TEX_SIZE = 2048;
const ROCK_NORMAL_TEX_SIZE = 2048;
const FLOOR_TEX_SIZE = 1536;
const WING_GRAIN_SIZE = 1024;
const FUSELAGE_GRAIN_SIZE = 2600;

// Parois monumentales : 24 colonnes de strates (+85 %) contre 13, crêtes de
// 26 marches de plus (max 1422 m contre 604 m) pour des marches lisibles en gros plan.
const WALL_COLUMNS = [0, .014, .028, .042, .058, .074, .091, .109, .128, .148, .170, .193, .218, .244, .272, .302, .333, .366, .401, .438, .476, .516, .557, .600, .644, .690, .737, 1];
const WALL_LIFT = [-18, 4, 14, 28, 44, 62, 82, 104, 128, 154, 182, 212, 244, 278, 314, 352, 392, 434, 478, 524, 572, 622, 674, 728, 784, 842, 902, 1422];

// Set-pieces monumentaux positionnees a des z fixes du canyon (deterministes).
const ARCH_Z = [1900, 4100, 6200, 8200, 10400, 12700, 14300];
const RUIN_ARCH_Z = [4600, 11600, 14600];
const BRIDGE_Z = 7200;
const BRIDGE_Z_LOW = 3900;
const WATERFALL_Z = 10450;
const FOUNTAIN_Z = [5600, 12300];
const CAVERN_MOUTHS = [3300, 12900];
const VILLAGE_Z = [2700, 6400, 8500, 9900, 11900, 13600, 15400];
const GODRAY_COUNT = 32;

function colorFromHex(hex) {
  return globalThis.THREE ? new globalThis.THREE.Color(hex) : null;
}

function smoothFactor(dt, rate) {
  return 1 - Math.exp(-Math.max(0, dt) * rate);
}

function makeCanvasTexture(draw, size = 512, linear = false) {
  const THREE = globalThis.THREE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function paintRockTexture(ctx, size) {
  const gradient = ctx.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, '#e8d3b4');
  gradient.addColorStop(.38, '#c8a37e');
  gradient.addColorStop(.72, '#a87c5c');
  gradient.addColorStop(1, '#8a5f49');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  // Strates croisées monumentales : chaque bande suit une sinusoïde propre
  // (aucune ligne droite ni rayure plate), relief rasant et épais d'un mètre
  // à six : les crêtes hautes capturent la lumière du coucher de soleil rasant.
  // 300 bandes (+125 %) pour une paroi de canyon en relief cinématographique.
  for (let band = 0; band < 300; band++) {
    const y0 = hash2(band, 71) * size;
    const h = .8 + hash2(band, 73) * (3 + hash2(band, 79) * 15);
    const amp = 2 + hash2(band, 83) * 9;
    const freq = .004 + hash2(band, 87) * .012;
    const phase = hash2(band, 89) * TAU;
    const dark = hash2(band, 97) > .42;
    ctx.fillStyle = dark
      ? `rgba(52,30,24,${.05 + hash2(band, 101) * .17})`
      : `rgba(255,236,199,${.04 + hash2(band, 103) * .13})`;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = y0 + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let x = size; x >= 0; x -= 16) {
      ctx.lineTo(x, y0 + h + Math.sin(x * freq + phase) * amp);
    }
    ctx.closePath();
    ctx.fill();
    // Liseré clair sous la strate = arête éclairée rasante.
    if (hash2(band, 107) > .55) {
      ctx.strokeStyle = `rgba(255,214,160,${.1 + hash2(band, 109) * .16})`;
      ctx.lineWidth = 1 + hash2(band, 113) * 1.6;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const y = y0 + h + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  // Vernis rocheux rasant : coulées de strates émergées, dorées sur leurs
// crêtes supérieures, évasées vers le bas vers l'ombre du canyon.
  for (let i = 0; i < 104; i++) {
    const x = hash2(i, 127) * size;
    const w = 4 + hash2(i, 131) * 22;
    const len = size * (.25 + hash2(i, 137) * .8);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, `rgba(255,224,168,${.06 + hash2(i, 139) * .2})`);
    g.addColorStop(.55, `rgba(150,80,40,${.06 + hash2(i, 139) * .14})`);
    g.addColorStop(1, 'rgba(48,24,18,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w * .3, 0);
    ctx.lineTo(x + w * .3, 0);
    ctx.lineTo(x + w, len);
    ctx.lineTo(x - w, len);
    ctx.closePath();
    ctx.fill();
  }
  // Grain minéral rocheux : 52000 particules de poussière et micro-fissures,
  // flecks chaudes sur les zones éclairées rasantes (+64 % de densité).
  for (let i = 0; i < 52000; i++) {
    const x = hash2(i, 149) * size;
    const y = hash2(i, 151) * size;
    const r = .3 + hash2(i, 157) * 2.4;
    ctx.fillStyle = hash2(i, 163) > .48 ? 'rgba(255,220,170,.13)' : (hash2(i, 169) > .58 ? 'rgba(255,240,210,.10)' : 'rgba(58,34,24,.16)');
    ctx.fillRect(x, y, r, r * .7);
  }
  // Fissures verticales ramifiées : 145 fissures sinueuses avec deux branches
  // à 40 % des places, la roche craquelée sous le soleil doré.
  for (let i = 0; i < 145; i++) {
    let x = hash2(i, 167) * size;
    ctx.strokeStyle = `rgba(40,24,20,${.12 + hash2(i, 173) * .2})`;
    ctx.lineWidth = .6 + hash2(i, 179) * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= size; y += size / 8) {
      x += (hash2(i * 17 + y, 181) - .5) * 34;
      ctx.lineTo(x, y);
      if (hash2(i * 5 + y, 191) > .8) {
        ctx.lineTo(x + (hash2(i, 193) - .5) * 28, y + size / 10);
        ctx.moveTo(x + (hash2(i, 193) - .5) * 12, y + size / 10);
        ctx.lineTo(x + (hash2(i * 3 + y, 197) - .5) * 16, y + size / 7);
      }
    }
    ctx.stroke();
  }
  // Crêtes chauffées : chaque marche surélevée capte le soleil rasant en or
  // moutonnant le long du canyon, crêtes de 240 dorées plus larges.
  for (let c = 0; c < 240; c++) {
    const x = hash2(c, 2001) * size;
    const y = hash2(c, 2003) * size * .45;
    const w = 6 + hash2(c, 2007) * 26;
    const g = ctx.createLinearGradient(x, y, x, y + w);
    g.addColorStop(0, `rgba(255,246,214,${.05 + hash2(c, 2011) * .14})`);
    g.addColorStop(1, 'rgba(255,246,214,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - .5, y, 1, w);
  }
}

// Normale procédurale des strates : survit au visual-overhaul (il conserve normalMap
// alors qu'il remplace map/vertexColors) -> relief rasant heure dorée sans passe en plus.
function paintRockNormal(ctx, size) {
  const img = ctx.createImageData(size, size);
  const height = (x, y) => {
    const warp = Math.sin(x * .018) * 6 + Math.sin(x * .004 + 1.7) * 14;
    const band = Math.sin((y + warp) * .16) * .55 + Math.sin((y + warp) * .045) * .8;
    const grain = hash2(Math.floor(x / 3), Math.floor(y / 3)) * .35;
    const crack = Math.pow(Math.abs(Math.sin(x * .055 + Math.sin(y * .01) * 2.2)), 18) * -.7;
    return band + grain + crack;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = height((x + 1) % size, y) - height((x + size - 1) % size, y);
      const dy = height(x, (y + 1) % size) - height(x, (y + size - 1) % size);
      const inv = 1 / Math.hypot(dx * 1.6, dy * 1.6, 1);
      const o = (y * size + x) * 4;
      img.data[o] = (-dx * 1.6 * inv * .5 + .5) * 255;
      img.data[o + 1] = (dy * 1.6 * inv * .5 + .5) * 255;
      img.data[o + 2] = (inv * .5 + .5) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Normale procédurale du sol : gravier bosselé et rides de sable, pour que la
// lumière rasante accroche chaque caillou au lieu d'une nappe lisse.
function paintFloorNormal(ctx, size) {
  const img = ctx.createImageData(size, size);
  const height = (x, y) => {
    const dune = Math.sin((y + Math.sin(x * .02) * 10) * .11) * .6;
    const ripple = Math.sin(x * .05 + y * .02) * .25;
    const gravel = hash2(Math.floor(x / 2), Math.floor(y / 2)) * .6;
    return dune + ripple + gravel;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = height((x + 1) % size, y) - height((x + size - 1) % size, y);
      const dy = height(x, (y + 1) % size) - height(x, (y + size - 1) % size);
      const inv = 1 / Math.hypot(dx * 1.3, dy * 1.3, 1);
      const o = (y * size + x) * 4;
      img.data[o] = (-dx * 1.3 * inv * .5 + .5) * 255;
      img.data[o + 1] = (dy * 1.3 * inv * .5 + .5) * 255;
      img.data[o + 2] = (inv * .5 + .5) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function paintFloorTexture(ctx, size) {
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#f1e1bf');
  grad.addColorStop(.28, '#dbb98a');
  grad.addColorStop(.55, '#b9864d');
  grad.addColorStop(.82, '#8b5f3a');
  grad.addColorStop(1, '#5b3c24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  // Strates de couches de sol croisées, cohérentes avec les parois du canyon.
  for (let band = 0; band < 150; band++) {
    const y0 = hash2(band, 211) * size;
    const amp = 1.5 + hash2(band, 223) * 8;
    const freq = .005 + hash2(band, 229) * .014;
    const phase = hash2(band, 233) * TAU;
    const dark = hash2(band, 241) > .45;
    ctx.fillStyle = dark
      ? `rgba(62,38,24,${.04 + hash2(band, 251) * .12})`
      : `rgba(255,236,205,${.03 + hash2(band, 257) * .09})`;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 14) {
      const y = y0 + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let x = size; x >= 0; x -= 14) ctx.lineTo(x, y0 + hash2(band, 263) * amp);
    ctx.closePath();
    ctx.fill();
  }
  // Galets et graviers métallisés : 4400 cailloux ronds et ovales, plus de relief.
  for (let i = 0; i < 4400; i++) {
    const x = hash2(i, 271) * size;
    const y = hash2(i, 277) * size;
    const r = .4 + hash2(i, 281) * 3.6;
    ctx.fillStyle = hash2(i, 283) > .52 ? 'rgba(72,46,28,.09)' : 'rgba(255,248,228,.14)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 2.2, r * .72, hash2(i, 287) * TAU, 0, TAU);
    ctx.fill();
  }
  // Traces de roues et pneus usés : 22 sinueosités dorées traversant le sol,
  // éclairées du côté du soleil rasant.
  for (let i = 0; i < 28; i++) {
    const x0 = hash2(i, 293) * size;
    const y0 = size * (.3 + hash2(i, 307) * .6);
    ctx.strokeStyle = `rgba(255,214,148,${.03 + hash2(i, 311) * .07})`;
    ctx.lineWidth = 1 + hash2(i, 313) * 2.4;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 22) {
      const y = y0 + Math.sin(x * .004 + i) * 3;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Rideaux du sol sinusoïdaux : strates cohérentes avec les parois, sans
  // aucune bande droite. 44 -> 120 bandes (+173 %).
  for (let g = 0; g < 120; g++) {
    const y0 = hash2(g, 1009) * size;
    const h = .8 + hash2(g, 1013) * 4;
    const amp = 2 + hash2(g, 1019) * 11;
    const freq = .004 + hash2(g, 1021) * .011;
    const phase = hash2(g, 1031) * TAU;
    ctx.strokeStyle = `rgba(76,46,30,${.02 + hash2(g, 1033) * .06})`;
    ctx.lineWidth = 1 + hash2(g, 1037) * 2.4;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 18) {
      const yy = y0 + h + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

// Grain métallique strié du fuselage : surfaces d'avion satinées, pas pastel.
function paintFuselageGrain(ctx, size) {
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#8f6a40');
  grad.addColorStop(.5, '#d8b27c');
  grad.addColorStop(1, '#9a6c42');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
// Grain métallique strié du fuselage : 3200 striations fines et panneaux rivés.
  for (let g = 0; g < 3200; g++) {
    const y = hash2(g, 4001) * size;
    ctx.fillStyle = hash2(g, 4005) > .5
      ? `rgba(52,32,24,${.03 + hash2(g, 4011) * .05})`
      : `rgba(255,236,192,${.03 + hash2(g, 4013) * .06})`;
    ctx.fillRect(0, y, size, .5 + hash2(g, 4017) * 1.4);
  }
}

// Grain vertical des ailes du héros : métal sombre strié, fini satiné.
function paintWingGrain(ctx, size) {
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#5b3c25');
  grad.addColorStop(.5, '#a3784c');
  grad.addColorStop(1, '#6f4a2d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  // Liserés des ailes : 1200 -> 1800 striations (+50 %) pour le métal héros.
  for (let g = 0; g < 1800; g++) {
    const x = hash2(g, 5001) * size;
    ctx.fillStyle = hash2(g, 5003) > .5
      ? `rgba(40,24,18,${.03 + hash2(g, 5007) * .05})`
      : `rgba(255,226,178,${.03 + hash2(g, 5009) * .05})`;
    ctx.fillRect(x, 0, .4 + hash2(g, 5011) * 1.6, size);
  }
  // Lignes de panneaux rivés : joints structuraux du fuselage héros.
  for (let p = 0; p < 22; p++) {
    const y = hash2(p, 4021) * size;
    ctx.fillStyle = `rgba(40,24,18,${.08 + hash2(p, 4023) * .1})`;
    ctx.fillRect(0, y, size, 1);
    for (let r = 0; r < 90; r++) {
      ctx.fillStyle = 'rgba(255,240,206,.16)';
      ctx.fillRect(hash2(p * 97 + r, 4027) * size, y + .8, 1.2, 1.2);
    }
  }
  // Nervures aluminium broyé + reflets rivets (fusion doublon vague 7+).
  for (let r = 0; r < 90; r++) {
    const y = hash2(r, 5011) * size;
    ctx.fillStyle = `rgba(44,28,20,${.03 + hash2(r, 5013) * .05})`;
    ctx.fillRect(0, y, size, .6 + hash2(r, 5015) * 1.2);
  }
  for (let r = 0; r < 16; r++) {
    const y = hash2(r + 90, 5021) * size;
    ctx.fillStyle = 'rgba(255,232,190,.12)';
    ctx.fillRect(hash2(r, 5031) * size * .5, y, hash2(r + 1, 5033) * size * .5, 1);
  }
}


// Miroir froissé du cockpit : traînées de poussière et reflets dorés.
function paintCockpitReflection(ctx, size) {
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(185,210,224,.16)');
  grad.addColorStop(.5, 'rgba(120,160,180,.05)');
  grad.addColorStop(1, 'rgba(30,50,60,.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = hash2(i, 5041) > .5 ? 'rgba(255,246,226,.16)' : 'rgba(38,68,86,.14)';
    ctx.fillRect(hash2(i, 5043) * size, hash2(i, 5045) * size, 1 + hash2(i, 5047) * 2.2, .8 + hash2(i, 5049));
  }
}

// Pelle d'hélice broyée : grain d'aluminium poli avec reflets dorés.
function paintPropellerGrain(ctx, size) {
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#5c4024');
  grad.addColorStop(.4, '#c89a62');
  grad.addColorStop(1, '#7a5230');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = hash2(i, 5061) > .5 ? 'rgba(60,36,22,.12)' : 'rgba(255,236,196,.14)';
    ctx.fillRect(hash2(i, 5063) * size, hash2(i, 5065) * size, 1 + hash2(i, 5067) * 1.8, .8 + hash2(i, 5069));
  }
}

function paintDecalTexture(ctx, size) {
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(18,47,50,.92)';
  ctx.font = '900 78px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '8px';
  ctx.fillText('ALIZÉS', size * .5, size * .52);
  ctx.fillStyle = 'rgba(238,156,92,.95)';
  ctx.fillRect(size * .16, size * .7, size * .68, 4);
}

// Sections du fuselage du heros (reprenant createPlaneGeometry pour rivets).
// 18 sections au lieu de 14 : plus de rivets et de relief en gros plan.
const PLANE_SECTIONS = [
  [-4.95, .045, .07], [-4.6, .18, .23], [-4.15, .34, .38], [-3.55, .48, .5],
  [-2.6, .54, .58], [-1.25, .58, .62], [-0.55, .565, .61], [0.25, .575, .615],
  [0.95, .545, .585], [1.30, .52, .555], [1.55, .52, .55], [2.75, .46, .5],
  [3.65, .39, .45], [3.95, .42, .44], [4.15, .38, .42], [4.22, .27, .33],
  [4.55, .12, .16], [4.95, .26, .31], [5.35, .10, .14],
];
const FUSELAGE_RIVETS = PLANE_SECTIONS.length * 12;

function createPlaneGeometry(THREE) {
  const sections = PLANE_SECTIONS;
  const radial = 18;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let s = 0; s < sections.length; s++) {
    const [z, rx, ry] = sections[s];
    for (let i = 0; i < radial; i++) {
      const a = i / radial * TAU;
      positions.push(Math.cos(a) * rx, Math.sin(a) * ry + (z > 1 ? .08 : 0), z);
      uvs.push(i / radial, s / (sections.length - 1));
    }
  }
  for (let s = 0; s < sections.length - 1; s++) {
    for (let i = 0; i < radial; i++) {
      const a = s * radial + i;
      const b = s * radial + (i + 1) % radial;
      const c = (s + 1) * radial + i;
      const d = (s + 1) * radial + (i + 1) % radial;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addBeam(parent, from, to, radius, material, radial = 6) {
  const THREE = globalThis.THREE;
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const delta = b.clone().sub(a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * .82, delta.length(), radial), material);
  mesh.position.copy(a).add(b).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  parent.add(mesh);
  return mesh;
}

export class CanyonRenderer {
  constructor(canvas, bus = null) {
    this._canvas = canvas;
    this.bus = bus;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.width = canvas.width || 1280;
    this.height = canvas.height || 720;
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.width = this.width;
    this.glCanvas.height = this.height;
    this.ready = false;
    this.error = null;
    this.frame = 0;
    this.elapsed = 0;
    this.fps = 60;
    this._fpsTime = 0;
    this._fpsFrames = 0;
    this._cameraReady = false;
    this._trailReady = false;
    this._shake = 0;
    this._lastRespawns = 0;
    this._lastRings = 0;
    this._nearMiss = 0;
    this._ringBurst = 0;
    this._ringBurstIndex = -1;
    this._comboPulse = 0;
    this._feedback = 0;
    this._sparkBurst = false;
    this._ringMission = '';
    this._ringGroups = [];
    this.diagnostics = { calls: 0, triangles: 0, dpr: 1, fps: 60 };
    this._ensureThree();
  }

  get canvas() {
    return this._canvas;
  }

  _ensureThree() {
    if (globalThis.THREE?.WebGLRenderer) {
      this._initThree();
      return;
    }
    const script = document.createElement('script');
    script.src = new URL('../vendor/three.min.js', import.meta.url).href;
    script.async = true;
    script.onload = () => {
      if (globalThis.THREE?.WebGLRenderer) this._initThree();
      else this.error = 'Three.js chargé sans WebGLRenderer';
    };
    script.onerror = () => { this.error = 'Three.js introuvable'; };
    document.head.appendChild(script);
  }

  _initThree() {
    const THREE = globalThis.THREE;
    try {
      this.THREE = THREE;
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.glCanvas,
        antialias: true,
        alpha: false,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, DPR_CAP));
      this.renderer.setSize(this.width, this.height, false);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 1.45;
      this._exposureBase = this.renderer.toneMappingExposure;
      this._sunBaseIntensity = 5.6;
      this._hemiBaseIntensity = 0.92;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x8d6955);
      this.scene.fog = new THREE.FogExp2(0x8a5a44, .0021);
      this.camera = new THREE.PerspectiveCamera(65, this.width / this.height, .5, 2400);
      this.camera.position.set(0, 76, -24);
      this._palette = SECTORS.map((sector) => ({
        left: sector.left.map((hex) => new THREE.Color(hex)),
        right: sector.right.map((hex) => new THREE.Color(hex)),
        floor: sector.floor.map((hex) => new THREE.Color(hex)),
        haze: new THREE.Color(sector.haze),
        sky: new THREE.Color(sector.sky),
        sun: new THREE.Color(sector.sun),
      }));
      this._buildMaterials();
      this._buildSky();
      this._buildLighting();
      this._buildTerrain();
      this._buildWorldDetail();
      this._buildSetPieces();
      this._buildHero();
      this._buildTrails();
      this._buildSpeedStreaks();
      this._buildDust();
      this._buildSparks();
      this._buildStartGate();
      this.ready = true;
      globalThis.__alizesRenderer = this;
      if (this.bus?.emit) this.bus.emit('renderer:ready', { renderer: this });
    } catch (error) {
      this.error = error?.message || String(error);
      this.ready = false;
      console.error('ALIZÉS renderer:', error);
    }
  }

  _buildMaterials() {
    const THREE = globalThis.THREE;
    this.rockTexture = makeCanvasTexture(paintRockTexture, ROCK_TEX_SIZE);
    this.rockTexture.repeat.set(3.5, 2.4);
    this.rockTexture.anisotropy = 12;
    // Carte normale rocheuse pleine résolution : relief rasant plus net en lumière dorée.
    this.rockNormal = makeCanvasTexture(paintRockNormal, ROCK_NORMAL_TEX_SIZE, true);
    this.rockNormal.repeat.set(3.5, 2.4);
    this.floorTexture = makeCanvasTexture(paintFloorTexture, FLOOR_TEX_SIZE);
    this.floorTexture.repeat.set(7, 2);
    this.floorNormal = makeCanvasTexture(paintFloorNormal, FLOOR_TEX_SIZE, true);
    this.floorNormal.repeat.set(7, 2);
    this.wallMaterial = new THREE.MeshStandardMaterial({
      map: this.rockTexture,
      normalMap: this.rockNormal,
      normalScale: new THREE.Vector2(.65, .65),
      bumpMap: this.rockTexture,
      bumpScale: .55,
      vertexColors: true,
      roughness: .94,
      metalness: .05,
      side: THREE.DoubleSide,
    });
    this.floorMaterial = new THREE.MeshStandardMaterial({
      map: this.floorTexture,
      normalMap: this.floorNormal,
      normalScale: new THREE.Vector2(.6, .6),
      bumpMap: this.floorTexture,
      bumpScale: .8,
      vertexColors: true,
      roughness: .88,
      metalness: .03,
      side: THREE.DoubleSide,
    });
    this.rockMaterial = new THREE.MeshStandardMaterial({ color: 0x7a4630, roughness: .97, metalness: .04, flatShading: true });
    this.mesaMaterial = new THREE.MeshStandardMaterial({ color: 0x5f382c, roughness: 1, metalness: 0, flatShading: true });
    this.saltMaterial = new THREE.MeshStandardMaterial({ color: 0xe7d6b4, roughness: .58, metalness: .05, transparent: true, opacity: .82 });
    this.goldMaterial = new THREE.MeshStandardMaterial({ color: 0xd79a57, metalness: .82, roughness: .24, emissive: 0x7c350f, emissiveIntensity: .35 });
    this.ringGoldMaterial = new THREE.MeshStandardMaterial({ color: 0xffd596, metalness: .7, roughness: .2, emissive: 0xff8c35, emissiveIntensity: 2.2 });
    this.ringMintMaterial = new THREE.MeshStandardMaterial({ color: 0xa9e0cc, metalness: .58, roughness: .24, emissive: 0x4adbb2, emissiveIntensity: 1.5 });
    this.ringBackMaterial = new THREE.MeshStandardMaterial({ color: 0xc5aa86, metalness: .76, roughness: .35, emissive: 0x6b3c22, emissiveIntensity: .26 });
    this.glowGoldMaterial = new THREE.MeshBasicMaterial({ color: 0xffb45f, transparent: true, opacity: .12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.glowMintMaterial = new THREE.MeshBasicMaterial({ color: 0x8dffd4, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.hullMaterial = new THREE.MeshPhysicalMaterial({ color: 0xe9c9a4, metalness: .28, roughness: .34, clearcoat: .66, clearcoatRoughness: .25 });
    this.copperMaterial = new THREE.MeshStandardMaterial({ color: 0xb35e32, metalness: .88, roughness: .27, emissive: 0x3c1309, emissiveIntensity: .16 });
    this.tealMaterial = new THREE.MeshPhysicalMaterial({ color: 0x24494e, metalness: .42, roughness: .3, clearcoat: .5, clearcoatRoughness: .25, side: THREE.DoubleSide });
    this.darkMaterial = new THREE.MeshStandardMaterial({ color: 0x16262a, metalness: .72, roughness: .32 });
    this.glassMaterial = new THREE.MeshPhysicalMaterial({ color: 0x8ac7c3, metalness: .1, roughness: .08, clearcoat: 1, clearcoatRoughness: .04, transparent: true, opacity: .7, side: THREE.DoubleSide });
        this.archMaterial = new THREE.MeshStandardMaterial({ color: 0xc89a62, roughness: .95, metalness: .02, side: THREE.DoubleSide });
    this.engineGlowMaterial = new THREE.MeshBasicMaterial({ color: 0xffad65, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
    // Cascade et bassin d'eau de la cascade monumentale (shaders procéduraux).
    this.waterfallMaterial = new THREE.ShaderMaterial({
      uniforms: { clockSec: { value: 0 }, cascadeH: { value: 900 } },
      vertexShader: 'varying vec3 vPos; uniform float cascadeH; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float clockSec; uniform float cascadeH; varying vec3 vPos;\nvoid main(){\n  float t = clamp(vPos.y / max(cascadeH, 1.0) + 0.5, 0.0, 1.0);\n  vec3 col = mix(vec3(0.80,0.94,1.0), vec3(0.22,0.50,0.72), t);\n  float streak = 0.85 + 0.15 * sin(vPos.y * 0.5 + clockSec * 5.5);\n  float foam = smoothstep(0.86, 1.0, t) * 0.9;\n  gl_FragColor = vec4(col * streak + vec3(1.0, 0.97, 0.86) * foam, clamp(t * 0.72 + foam * 0.3, 0.0, 0.8));\n}',
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.poolMaterial = new THREE.ShaderMaterial({
      uniforms: { clockSec: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vWP; uniform float clockSec; void main(){ vUv = uv; vWP = position; vec3 p = position; p.y += sin(p.x * 0.5 + clockSec * 1.05) * 0.2 + sin(p.z * 0.38 + clockSec * 0.8) * 0.14; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform float clockSec; varying vec2 vUv; void main(){ float dither = fract(sin(dot(floor(vUv * 40.0), vec2(12.9898, 78.233))) * 43758.5453); vec3 caust = vec3(0.16, 0.42, 0.58) + vec3(0.30, 0.72, 0.95) * smoothstep(0.45, 0.55, dither); float foam = smoothstep(0.5, 0.58, abs(sin(clockSec * 2.0 + vUv.x * 11.0))); gl_FragColor = vec4(caust + vec3(0.9, 0.97, 1.0) * foam * 0.25, 0.85); }',
      transparent: true, depthWrite: false,
    });
    this.caveMaterial = new THREE.MeshBasicMaterial({ color: 0x140c08, emissive: 0xffb15c, emissiveIntensity: 1.3, side: THREE.DoubleSide });
    this.decalMaterial = new THREE.MeshBasicMaterial({ map: makeCanvasTexture(paintDecalTexture, 512), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    // Métal héros : grain strié fuselage + ailes + reflet cockpit (fusion vague 7+).
    this.fuselageGrain = makeCanvasTexture(paintFuselageGrain, FUSELAGE_GRAIN_SIZE, true);
    this.fuselageGrain.repeat.set(7, 1);
    this.wingGrain = makeCanvasTexture(paintWingGrain, WING_GRAIN_SIZE, true);
    this.wingGrain.repeat.set(5, 1);
    this.cockpitReflection = makeCanvasTexture(paintCockpitReflection, 768, true);
    this.hullMaterial.metalnessMap = this.fuselageGrain;
    this.hullMaterial.metalness = 0.6;
    this.hullMaterial.roughness = 0.2;
    this.hullMaterial.clearcoat = 0.95;
    this.hullMaterial.clearcoatRoughness = 0.11;
        this.wingMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x74563c, map: this.wingGrain, metalness: 0.66, roughness: 0.24,
      clearcoat: 0.8, clearcoatRoughness: 0.12,
    });
    this.glassMaterial.map = this.cockpitReflection;
    this.glassMaterial.color = new THREE.Color(0xb6ceda);
  }

  _buildSky() {
    const THREE = globalThis.THREE;
    const geometry = new THREE.SphereGeometry(2400, 44, 30);
    this.skyUniforms = {
      topColor: { value: new THREE.Color(0x3e2a3c) },
      horizonColor: { value: new THREE.Color(0xf0a86c) },
      groundColor: { value: new THREE.Color(0x4a3020) },
      sunColor: { value: new THREE.Color(0xffe6c0) },
      sunDirection: { value: new THREE.Vector3(-0.05, 0.115, -0.995).normalize() },
      time: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      vertexShader: `
        varying vec3 vDirection;
        void main() {
          vDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDirection;
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 groundColor;
        uniform vec3 sunColor;
        uniform vec3 sunDirection;
        uniform float time;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
                     mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
        }

        void main() {
          vec3 d = normalize(vDirection);
          float h = d.y;
          // Dégradé cinéma : braise à l'horizon, or poussiéreux, puis indigo
          // profond au zénith. Le soleil rasant embrase toute la vallée.
          vec3 col = mix(horizonColor, topColor, pow(smoothstep(-0.05, 0.85, h), 0.62));
          col = mix(groundColor, col, smoothstep(-0.34, -0.03, h));
          float sunDot = max(dot(d, sunDirection), 0.0);
          float sun = smoothstep(0.09, 0.38, sunDot);
          float halo = pow(sunDot, 16.0);
          float corona = pow(sunDot, 6.0) * 0.26;
          float rayAngle = atan(h - sunDirection.y, d.x - sunDirection.x);
          float rays = pow(max(0.0, cos(rayAngle * 13.0 + sin(rayAngle * 3.0) * 0.8)), 13.0);
          rays *= pow(sunDot, 9.0) * 0.26;
          col += sunColor * (sun * 3.6 + halo * 0.5 + corona + rays);
          // Deux strates de nuages : bancs bas dorés, cirrus hauts mauve.
          vec2 cloudUv = d.xz / (abs(h) + 0.26);
          float n = noise2(cloudUv * vec2(1.7, 4.2) + vec2(time * 0.006, 0.0));
          n += noise2(cloudUv * vec2(5.1, 9.4) - vec2(time * 0.012, 1.7)) * 0.44;
          n += noise2(cloudUv * vec2(12.0, 21.0) + vec2(time * 0.02, 4.1)) * 0.18;
          float cloudBand = smoothstep(0.22, 0.42, h) * (1.0 - smoothstep(0.58, 0.8, h));
          float cloud = smoothstep(0.56, 0.74, n) * cloudBand;
          vec3 cloudLit = mix(vec3(0.42, 0.2, 0.26), vec3(1.0, 0.62, 0.36), pow(sunDot, 2.5) * 0.85 + exp(-h * 5.0) * 0.25);
          col = mix(col, cloudLit, cloud * 0.42);
          float highBand = smoothstep(0.5, 0.68, h) * (1.0 - smoothstep(0.82, 0.96, h));
          float cirrus = smoothstep(0.6, 0.8, noise2(d.xz * vec2(3.4, 8.6) + vec2(time * 0.003, 0.0))) * highBand;
          col = mix(col, vec3(0.66, 0.42, 0.5), cirrus * 0.2);
          // Étoiles naissantes au zénith quand le crépuscule tombe.
          vec2 starUv = d.xz / (h + 0.5) * 46.0;
          float star = pow(hash21(floor(starUv)), 42.0) * smoothstep(0.45, 0.95, h);
          col += vec3(0.85, 0.9, 1.0) * star * (0.6 + 0.4 * sin(time * 2.0 + hash21(floor(starUv) + 3.7) * 30.0));
          float horizonGlow = exp(-abs(h) * 6.5) * 0.34;
          col += vec3(1.0, 0.4, 0.12) * horizonGlow * (1.0 - sun * 0.8);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.sky = new THREE.Mesh(geometry, material);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }

  _buildLighting() {
    const THREE = globalThis.THREE;
    this.hemi = new THREE.HemisphereLight(0x5d7f9e, 0x2a1611, .82);
    this._hemiBaseIntensity = this.hemi.intensity;
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffa95e, 5.6);
    this._sunBaseIntensity = this.sun.intensity;
    this.sun.castShadow = true;
    // Carte d'ombre du soleil 2048 -> 4096 px (ombres rasantes cinématographiques).
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -.00045;
    this.sun.shadow.normalBias = .045;
    this.sun.shadow.camera.left = -72;
    this.sun.shadow.camera.right = 72;
    this.sun.shadow.camera.top = 72;
    this.sun.shadow.camera.bottom = -72;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 420;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight(0x5d8fb8, .42);
    this.fill.position.set(220, 110, 80);
    this.scene.add(this.fill);
    this.goldRim = new THREE.DirectionalLight(0xffb06a, 2.4);
    this.goldRim.castShadow = false;
    this.scene.add(this.goldRim);
    // Couronne solaire rasante : anneau d'or éclatant autour du soleil de crépuscule.
    const sunCorona = new THREE.Mesh(new THREE.TorusGeometry(150, 1.8, 8, 48), this.ringGoldMaterial);
    sunCorona.rotation.x = Math.PI / 2;
    sunCorona.renderOrder = -12;
    this.scene.add(sunCorona);
    this.sunCorona = sunCorona;
    this._rimBaseIntensity = this.goldRim.intensity;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const environment = new THREE.RoomEnvironment();
      this.environmentTarget = pmrem.fromScene(environment, .04);
      this.scene.environment = this.environmentTarget.texture;
      this.scene.environmentIntensity = .58;
      this._envBase = .58;
      environment.dispose();
      pmrem.dispose();
    } catch {
      // The scene is still fully lit by the sun and hemisphere if PMREM is unavailable.
    }
  }

  _buildTerrain() {
    this._buildWall(-1);
    this._buildWall(1);
    this._buildFloor();
    this._buildSaltRibbon();
  }

  _buildWall(side) {
    const THREE = globalThis.THREE;
    const rows = Math.ceil(WORLD_LENGTH / WALL_STEP) + 1;
    const columns = WALL_COLUMNS.length;
    const positions = [];
    const colors = [];
    const uvs = [];
    const indices = [];
    const tmpColor = new THREE.Color();
    const dark = new THREE.Color(0x2b1b19);
    for (let r = 0; r < rows; r++) {
      const z = r * WORLD_STEP;
      const sectorIndex = sectorIndexAt(z);
      const sector = SECTORS[sectorIndex];
      const pal = side < 0 ? this._palette[sectorIndex].left : this._palette[sectorIndex].right;
      const baseEdge = side < 0 ? canyonLeftEdge(z) : canyonRightEdge(z);
      const profile = wallProfile(z, side);
      const pillar = profile.pillar ? 1 : 0;
      // Contreforts : rythme monumental ~340 m, avancée vers le chenal en bas de paroi.
      const buttress = Math.pow(.5 + .5 * Math.sin(z * .0185 + side * 2.1 + Math.sin(z * .0021) * 2.4), 3);
      const alcove = Math.pow(.5 + .5 * Math.sin(z * .011 - side * 1.3), 2);
      for (let c = 0; c < columns; c++) {
        const t = WALL_COLUMNS[c];
        const strata = fbm(z * .015 + c * .43, c * 1.9 + side * 4.1);
        const fine = fbm(z * .07 + side * 9.2, t * 6.5);
        // Terrasses : hauteur quantifiée par strate -> marches lisibles en lumière rasante.
        const rawLift = WALL_LIFT[c] * (.8 + profile.height / 215);
        const terrace = Math.round(rawLift / 34) * 34 + (rawLift % 34) * .38;
        const height = terrace + strata * (14 + c * 5) + fine * 7 * t
          + profile.pillar * 52 * Math.pow(t, .72) + buttress * 38 * Math.pow(t, 1.4);
        const y = floorY(z) - 12 + height;
        const ledgeStep = Math.sin(height * .045 + strata * 3.2) * 7.5 * (1 - t * .55);
        const lateral = t * (255 + pillar * 62) + profile.ledge * 11 * t
          - buttress * 46 * Math.pow(1 - t, 1.6) - alcove * 13 * (1 - t)
          + ledgeStep + fine * 9 * t;
        const shear = Math.sin(z * .031 + t * 7.4 + side) * (3 + t * 12);
        const x = baseEdge + (side < 0 ? -1 : 1) * (lateral + shear + strata * 15 * t);
        positions.push(x, y, z);
        uvs.push(z / 54, t * 6.8 + Math.sin(z * .025) * .23);
        const band = .5 + .5 * Math.sin(y * .13 + strata * 5.5);
        const bandSharp = Math.pow(band, 3);
        tmpColor.copy(pal[0]).lerp(pal[2], clamp(t * .72 + bandSharp * .34, 0, 1));
        tmpColor.lerp(pal[1], .14 + strata * .26);
        // Occlusion : pied de paroi, alcôves, creux de strate ; crête chauffée au soleil.
        const ao = clamp(.58 + t * .62, 0, 1.15) * (1 - alcove * .3 * (1 - t))
          * (.72 + bandSharp * .38) * (.82 + fine * .3);
        tmpColor.multiplyScalar(ao);
        // Crêtes chauffées d'une strate à l'autre : aucune teinte froide ni noire sur les marches
        // de bord de cale, le canyon brille du soleil doré en entier.
        if (side > 0) tmpColor.offsetHSL(-.014, .075, .028 * (1 - t * .4));
        else tmpColor.offsetHSL(.028, -.05, -.032);
        const facing = side < 0 ? clamp(-centerDX(z), -1, 1) : clamp(centerDX(z), -1, 1);
        tmpColor.offsetHSL(.005 * facing, .02 * band, .03 * (t - .28));
        colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < columns - 1; c++) {
        const a = r * columns + c;
        const b = a + 1;
        const d = (r + 1) * columns + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e); // normales vers le centre des deux cotes
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.wallMaterial);
    mesh.name = side < 0 ? 'canyonWallLeft' : 'canyonWallRight';
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.scene.add(mesh);
    if (side < 0) this.leftWall = mesh; else this.rightWall = mesh;
  }

  _buildFloor() {
    const THREE = globalThis.THREE;
    const rows = Math.ceil(15500 / WORLD_STEP) + 1;
    const columns = 17;
    const positions = [];
    const colors = [];
    const uvs = [];
    const indices = [];
    const tmp = new THREE.Color();
    for (let r = 0; r < rows; r++) {
      const z = r * WORLD_STEP;
      const sectorIndex = sectorIndexAt(z);
      const pal = this._palette[sectorIndex].floor;
      const left = canyonLeftEdge(z) + 2;
      const right = canyonRightEdge(z) - 2;
      for (let c = 0; c < columns; c++) {
        const t = c / (columns - 1);
        const x = lerp(left, right, t);
        const offset = x - centerX(z);
        const n = fbm(x * .025, z * .018);
        const bank = Math.pow(Math.abs(t * 2 - 1), 2.4);
        const y = groundProfile(z, offset) + n * 1.7 - Math.abs(offset) * .012 + bank * 9;
        positions.push(x, y, z);
        uvs.push(t * 3.1, z / 85);
        tmp.copy(pal[0]).lerp(pal[2], .16 + n * .36);
        tmp.multiplyScalar(.52 + bank * .62 + n * .14);
        tmp.offsetHSL(-.01 * bank, .05 * bank, .02 * bank);
        if (r % 9 === 0) tmp.multiplyScalar(.9);
        colors.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < columns - 1; c++) {
        const a = r * columns + c;
        const b = a + 1;
        const d = (r + 1) * columns + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const floor = new THREE.Mesh(geometry, this.floorMaterial);
    floor.name = 'canyonFloor';
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  _buildSaltRibbon() {
    const THREE = globalThis.THREE;
    const rows = Math.ceil(15500 / WORLD_STEP) + 1;
    const positions = [];
    const indices = [];
    for (let r = 0; r < rows; r++) {
      const z = r * WORLD_STEP;
      const center = centerX(z);
      const half = 4.5 + Math.sin(z * .008) * 2.2;
      const y = floorY(z) + 7.2;
      positions.push(center - half, y, z, center + half, y, z);
    }
    for (let r = 0; r < rows - 1; r++) {
      const a = r * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const ribbon = new THREE.Mesh(geometry, this.saltMaterial);
    ribbon.name = 'saltRibbon';
    ribbon.receiveShadow = true;
    this.scene.add(ribbon);
    // Bosselé de galets sur la bande de sel : chaque pierre bosselée capte la lumière rasante,
    // la nappe de sel ne reste plus une lame lisse mais un relief traversé de cailloux.
    const SALT_GRAVEL = 210;
    const pebbleGeometry = new THREE.BoxGeometry(0.7, 0.7, 0.7);
    const gravel = new THREE.InstancedMesh(pebbleGeometry, this.rockMaterial, SALT_GRAVEL);
    const matSalt = new THREE.Matrix4();
    const colSalt = new THREE.Color();
    for (let p = 0; p < SALT_GRAVEL; p++) {
      const pz = hash2(p, 8203) * 15500;
      const halfP = 4.5 + Math.sin(pz * .008) * 2.2;
      const px = centerX(pz) + (hash2(p, 8201) - .5) * (halfP * 2 + 4);
      const py = floorY(pz) + 7.2 + hash2(p, 8205) * 2.2;
      const s = 0.4 + hash2(p, 8207) * 1.5;
      matSalt.compose(
        new THREE.Vector3(px, py, pz),
        new THREE.Quaternion(),
        new THREE.Vector3(s, s * (0.5 + hash2(p, 8209) * 0.7), s),
      );
      gravel.setMatrixAt(p, matSalt);
      colSalt.setHSL(.055 + hash2(p, 8211) * .03, .25 + hash2(p, 8213) * .15, .3 + hash2(p, 8215) * .15);
      gravel.setColorAt(p, colSalt);
    }
    gravel.instanceMatrix.needsUpdate = true;
    if (gravel.instanceColor) gravel.instanceColor.needsUpdate = true;
    gravel.receiveShadow = true;
    this.scene.add(gravel);
    this._saltGravel = gravel;
  }

  _buildWorldDetail() {
    const THREE = globalThis.THREE;
    const boulderGeometry = new THREE.DodecahedronGeometry(1, 0);
    this.boulders = new THREE.InstancedMesh(boulderGeometry, this.rockMaterial, 560);
    this.boulders.name = 'canyonBoulders';
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    for (let i = 0; i < 430; i++) {
      const z = hash2(i, 307) * 15500;
      const side = i % 2 ? -1 : 1;
      const edge = side < 0 ? canyonLeftEdge(z) : canyonRightEdge(z);
      const s = 2 + hash2(i, 311) * 11;
      position.set(edge + side * (4 + hash2(i, 313) * 32), floorY(z) + s * .52, z);
      quaternion.setFromEuler(new THREE.Euler(hash2(i, 317) * .8, hash2(i, 331) * TAU, hash2(i, 337) * .6));
      scale.set(s * (1.1 + hash2(i, 347) * 1.5), s * (.55 + hash2(i, 349) * .9), s);
      matrix.compose(position, quaternion, scale);
      this.boulders.setMatrixAt(i, matrix);
      color.setHSL(.055 + hash2(i, 353) * .025, .26 + hash2(i, 359) * .18, .28 + hash2(i, 367) * .18);
      this.boulders.setColorAt(i, color);
    }
    this.boulders.instanceMatrix.needsUpdate = true;
    if (this.boulders.instanceColor) this.boulders.instanceColor.needsUpdate = true;
    this.boulders.receiveShadow = true;
    this.scene.add(this.boulders);

    const mesaGeometry = new THREE.CylinderGeometry(.42, 1, 1, 7, 3);
    this.mesas = new THREE.InstancedMesh(mesaGeometry, this.mesaMaterial, 180);
    this.mesas.name = 'backgroundMesas';
    for (let i = 0; i < 100; i++) {
      const z = 500 + hash2(i, 401) * 14500;
      const side = i % 2 ? -1 : 1;
      const height = 170 + hash2(i, 409) * 480;
      const width = 48 + hash2(i, 419) * 150;
      position.set(centerX(z) + side * (330 + hash2(i, 421) * 420), floorY(z) + height * .36, z);
      quaternion.setFromEuler(new THREE.Euler(0, hash2(i, 431) * TAU, 0));
      scale.set(width, height, width * (.72 + hash2(i, 433) * .7));
      matrix.compose(position, quaternion, scale);
      this.mesas.setMatrixAt(i, matrix);
      color.setHSL(.045 + hash2(i, 439) * .035, .22 + hash2(i, 443) * .12, .19 + hash2(i, 449) * .12);
      this.mesas.setColorAt(i, color);
    }
    this.mesas.instanceMatrix.needsUpdate = true;
    if (this.mesas.instanceColor) this.mesas.instanceColor.needsUpdate = true;
    this.scene.add(this.mesas);

    // Aiguilles/contreforts instanciés contre les parois : silhouette monumentale,
    // 1 draw call, ombres portées rasantes. Inclus dans `walls` du visual-overhaul.
    const spireGeometry = new THREE.CylinderGeometry(.16, 1, 1, 7, 4);
    const spirePos = spireGeometry.attributes.position;
    for (let i = 0; i < spirePos.count; i++) {
      const yy = spirePos.getY(i) + .5;
      const bulge = 1 + Math.sin(yy * 9.4) * .16 * (1 - yy);
      spirePos.setX(i, spirePos.getX(i) * bulge);
      spirePos.setZ(i, spirePos.getZ(i) * bulge);
    }
    spireGeometry.computeVertexNormals();
    this.spires = new THREE.InstancedMesh(spireGeometry, this.rockMaterial, 380);
    this.spires.name = 'canyonSpires';
    for (let i = 0; i < 290; i++) {
      const z = 180 + hash2(i, 503) * 15100;
      const side = i % 2 ? -1 : 1;
      const edge = side < 0 ? canyonLeftEdge(z) : canyonRightEdge(z);
      const height = 90 + Math.pow(hash2(i, 509), 1.6) * 330;
      const width = 13 + hash2(i, 521) * 30;
      position.set(edge + side * (16 + hash2(i, 523) * 58), floorY(z) + height * .42, z);
      quaternion.setFromEuler(new THREE.Euler((hash2(i, 541) - .5) * .14, hash2(i, 547) * TAU, side * (hash2(i, 557) - .5) * .12));
      scale.set(width, height, width * (.7 + hash2(i, 563) * .65));
      matrix.compose(position, quaternion, scale);
      this.spires.setMatrixAt(i, matrix);
      color.setHSL(.042 + hash2(i, 569) * .028, .34 + hash2(i, 571) * .2, .2 + hash2(i, 577) * .17);
      this.spires.setColorAt(i, color);
    }
    this.spires.instanceMatrix.needsUpdate = true;
    if (this.spires.instanceColor) this.spires.instanceColor.needsUpdate = true;
    this.spires.castShadow = true;
    this.spires.receiveShadow = true;
        this.scene.add(this.spires);
  }

  // Set-pieces monumentaux du canyon (positions fixes, deterministes).
  _buildSetPieces() {
    this._setPieceGroups = [];
    this._shaftMeshes = [];
    this._villageLights = [];
    this._lanternLights = [];
    this._waterSpray = null;
    this._fountainPoints = [];
    this._buildGiantArches();
    this._buildSuspendedBridge();
    this._buildSecondBridge();
    this._buildCavernMouths();
    this._buildWaterfallCascade();
    this._buildFountainCascade();
    this._buildTroglodyteVillage();
    this._buildGodRays();
  }

  _buildGiantArches() {
    const THREE = globalThis.THREE;
    for (let i = 0; i < ARCH_Z.length; i++) {
      const z = ARCH_Z[i];
      const cx = centerX(z);
      const cw = channelHalfWidth(z);
      const span = cw * 2 + 8 + (hash2(i, 9001) - 0.5) * 10;
      const rise = span * (0.55 + hash2(i, 9003) * 0.07);
      const ruin = RUIN_ARCH_Z.includes(z);
      const group = new THREE.Group();
      group.name = ruin ? 'ruinGiantArch' : 'giantArch';
      const shape = new THREE.Shape();
      const half = span / 2;
      shape.moveTo(-half, 0);
      for (let s = 1; s <= 28; s++) {
        const t = s / 28;
        const th = Math.PI * (1 - t);
        shape.lineTo(half * Math.cos(th), rise * (1 - Math.cos(th)));
      }
      shape.lineTo(half, 0);
      shape.closePath();
      const arch = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 11, bevelEnabled: true, bevelThickness: .6, bevelSize: .55, bevelSegments: 2 }),
        this.archMaterial,
      );
      arch.position.set(cx, floorY(z) + rise / 2 + 4, z - 2.75);
      arch.castShadow = true;
      arch.frustumCulled = false;
      group.add(arch);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(span, 4.4, 6), this.goldMaterial);
      lintel.position.set(cx, floorY(z) + rise + 2, z);
      lintel.castShadow = true;
      group.add(lintel);
      const crown = new THREE.Mesh(new THREE.TorusGeometry(half * 0.96, 0.14, 6, 40), this.ringGoldMaterial);
      crown.rotation.x = Math.PI / 2;
      crown.position.set(cx, floorY(z) + rise + 5, z);
      crown.castShadow = true;
      group.add(crown);
      if (ruin) {
        const rubble = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), this.rockMaterial, 140);
        const p = new THREE.Vector3();
        const m = new THREE.Matrix4();
        for (let r = 0; r < 140; r++) {
          const ang = hash2(r, 9101) * TAU;
          const r2 = 2 + hash2(r, 9103) * span * 0.5;
          p.set(cx + Math.cos(ang) * r2, floorY(z) + hash2(r, 9105) * 12 + 1, z + (hash2(r, 9107) - 0.5) * span);
          m.compose(p, new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
          rubble.setMatrixAt(r, m);
          const c = new THREE.Color().setHSL(0.07 + hash2(r, 9109) * 0.03, 0.3 + hash2(r, 9111) * 0.2, 0.2 + hash2(r, 9113) * 0.15);
          rubble.setColorAt(r, c);
        }
        rubble.instanceMatrix.needsUpdate = true;
        rubble.receiveShadow = true;
        rubble.name = 'ruinRubble';
        group.add(rubble);
      }
      this.scene.add(group);
      this._setPieceGroups.push(group);
    }
  }

  _buildSuspendedBridge() {
    const THREE = globalThis.THREE;
    const z = BRIDGE_Z;
    const group = new THREE.Group(); group.name = 'suspendedBridge';
    const zL = canyonLeftEdge(z) + 15;
    const zR = canyonRightEdge(z) - 15;
    const deckY = floorY(z) + 44;
    const pylons = [];
    for (const side of [-1, 1]) {
      const x = side < 0 ? zL : zR;
      const h = 120 + hash2(Math.floor(z / 26) + side * 911, 7201) * 48;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 8.5, h, 10), this.copperMaterial);
      pylon.position.set(x, floorY(z) + h / 2, z);
      pylon.castShadow = true;
      group.add(pylon); pylons.push(pylon);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(6.4, 0), this.goldMaterial);
      cap.position.set(x, floorY(z) + h + 3, z);
      group.add(cap);
      const anchor = side < 0
        ? [canyonLeftEdge(z) - 3, deckY + h + 6, z]
        : [canyonRightEdge(z) + 3, deckY + h + 6, z];
      addBeam(group, anchor, [x, deckY + 6, z], 0.05, this.goldMaterial);
    }
    const deckInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.16, 1), this.goldMaterial, 220);
    const dummy = new THREE.Object3D();
    const plankLen = (zR - zL) / 220;
    for (let i = 0; i < 220; i++) {
      const x = zL + plankLen * (i + 0.5);
      dummy.position.set(x, deckY + Math.sin(i * 0.55 + hash2(i, 7301) * 6) * 0.6, z);
      dummy.scale.set(plankLen, 1, 1);
      dummy.updateMatrix();
      deckInst.setMatrixAt(i, dummy.matrix);
      deckInst.setColorAt(i, new THREE.Color(0xcfa06a));
    }
    deckInst.instanceMatrix.needsUpdate = true;
    if (deckInst.instanceColor) deckInst.instanceColor.needsUpdate = true;
    group.add(deckInst);
    for (const side of [-1, 1]) {
      const railX = side < 0 ? zL - 0.5 : zR + 0.5;
      const rail = new THREE.Mesh(new THREE.BoxGeometry((zR - zL) * 1.02, 0.9, 0.12), this.copperMaterial);
      rail.position.set(railX, deckY + 0.5, z);
      group.add(rail);
    }
    // Lanternes dorees le long du pont (20 au lieu de 10, +100 % de lumieres au pont suspendu)
    for (let i = 0; i < 20; i++) {
      const x = zL + plankLen * (i + 0.5);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.1, 6), this.copperMaterial);
      post.position.set(x, deckY - 0.55, z);
      group.add(post);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), this.engineGlowMaterial);
      lamp.position.set(x, deckY + 0.35, z);
      const pl = new THREE.PointLight(0xffc878, 0.9, 22, 2); pl.position.set(x, deckY + 0.35, z);
      this._lanternLights.push({ light: pl, phase: hash2(i, 7401) * TAU });
      group.add(pl);
      group.add(lamp);
    }
        this.scene.add(group);
    this._setPieceGroups.push(group);
  }

  _buildSecondBridge() {
    const THREE = globalThis.THREE;
    const z = BRIDGE_Z_LOW;
    const group = new THREE.Group(); group.name = 'suspendedBridgeLow';
    const left = canyonLeftEdge(z) + 12;
    const right = canyonRightEdge(z) - 12;
    const deckY = floorY(z) + 20;
    for (const side of [-1, 1]) {
      const x = side < 0 ? left : right;
      const h = 65 + hash2(Math.floor(z / 19) + side * 701, 7301) * 30;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 4.2, h, 8), this.copperMaterial);
      pylon.position.set(x, floorY(z) + h / 2, z);
      pylon.castShadow = true;
      group.add(pylon);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 0), this.goldMaterial);
      cap.position.set(x, floorY(z) + h + 2, z);
      group.add(cap);
      addBeam(group, side < 0 ? [left - 2, deckY + h + 4, z] : [right + 2, deckY + h + 4, z], [x, deckY + 4, z], 0.045, this.goldMaterial);
    }
    const lowDeck = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.13, 1), this.goldMaterial, 100);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 100; i++) {
      const x = left + ((right - left) / 100) * (i + 0.5);
      dummy.position.set(x, deckY + Math.sin(i * 0.7) * .25, z);
      dummy.scale.set((right - left) / 100, 1, 1);
      dummy.updateMatrix();
      lowDeck.setMatrixAt(i, dummy.matrix);
    }
    lowDeck.instanceMatrix.needsUpdate = true;
    group.add(lowDeck);
    // Lanternes de bas-pont : dix points d'or sur le pont inférieur.
    for (let i = 0; i < 10; i++) {
      const x = left + ((right - left) / 9) * i;
      const lamp = new THREE.PointLight(0xffd596, 0.8, 18, 2); lamp.position.set(x, deckY + 0.35, z);
      this._lanternLights.push({ light: lamp, phase: i / 10 * TAU });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.0, 6), this.copperMaterial);
      post.position.set(x, deckY - 0.5, z);
      group.add(post); group.add(lamp);
    }
    this.scene.add(group);
    this._setPieceGroups.push(group);
  }

  _buildCavernMouths() {
    const THREE = globalThis.THREE;
    for (const zc of CAVERN_MOUTHS) {
      const cx = centerX(zc);
      const cw = channelHalfWidth(zc);
      const group = new THREE.Group(); group.name = 'cavernMouth';
      for (const side of [-1, 1]) {
        const edge = side < 0 ? canyonLeftEdge(zc) : canyonRightEdge(zc);
        const baseX = edge + side * (cw * 0.45 - 4);
        const depth = 9 + hash2(Math.floor(zc / 97) + side * 5, 7501) * 7;
        const mouth = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.9, depth + 6, cw * 0.8), this.caveMaterial);
        mouth.position.set(baseX, floorY(zc) + depth / 2, zc);
        mouth.frustumCulled = false;
        const pl = new THREE.PointLight(0xffb15c, 1.0, 18, 2); pl.position.copy(mouth.position);
        this._villageLights.push({ light: pl, base: 1.0, phase: hash2(Math.floor(zc / 11), 8501) * TAU });
        group.add(mouth); group.add(pl);
      }
      this.scene.add(group); this._setPieceGroups.push(group);
    }
  }

  _buildFountainCascade() {
    const THREE = globalThis.THREE;
    for (const zf of FOUNTAIN_Z) {
      const left = canyonLeftEdge(zf) + 12;
      const right = canyonRightEdge(zf) - 12;
      const width = right - left;
      const dropTopY = floorY(zf) + 230;
      const poolY = floorY(zf) + 4;
      const cascade = new THREE.Mesh(new THREE.PlaneGeometry(width, dropTopY - poolY + 12), this.waterfallMaterial);
      cascade.rotation.x = -Math.PI / 2;
      cascade.position.set((left + right) / 2, (dropTopY + poolY) / 2, zf - 10);
      cascade.frustumCulled = false; cascade.renderOrder = 2;
      this.waterfallMaterial.uniforms.cascadeH.value = dropTopY - poolY + 12;
      this.scene.add(cascade);
      const N = 500;
      const positions = new Float32Array(N * 3);
      const speeds = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        positions[i*3] = left + hash2(i, 7901) * width;
        positions[i*3+1] = dropTopY + 6 + hash2(i, 7903) * 14;
        positions[i*3+2] = zf + (hash2(i, 7905) - 0.5) * 60;
        speeds[i] = 5 + hash2(i, 7907) * 7;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbfe6ff, size: .4, transparent:true, opacity:.42, depthWrite:false, blending: THREE.AdditiveBlending }));
      pts.frustumCulled = false; this._fountainPoints.push(pts); this.scene.add(pts);
    }
  }

  _buildWaterfallCascade() {
    const THREE = globalThis.THREE;
    const z = WATERFALL_Z;
    const left = canyonLeftEdge(z) + 18;
    const right = canyonRightEdge(z) - 18;
    const width = right - left;
    const dropTopY = floorY(z) + 880;
    const poolY = floorY(z) + 6;
    const cascadeH = dropTopY - poolY + 16;
    const cascade = new THREE.Mesh(new THREE.PlaneGeometry(width, cascadeH), this.waterfallMaterial);
    cascade.rotation.x = -Math.PI / 2;
    cascade.position.set((left + right) / 2, (dropTopY + poolY) / 2, z - 20);
    cascade.renderOrder = 2; cascade.frustumCulled = false;
    this.waterfallMaterial.uniforms.cascadeH.value = cascadeH;
    this.scene.add(cascade);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.2, 150), this.poolMaterial);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set((left + right) / 2, poolY, z + 75);
    pool.frustumCulled = false;
    this.poolMaterial.uniforms.clockSec.value = 0;
    this.scene.add(pool);
    const N = 1200;
    const positions = new Float32Array(N * 3);
    const speeds = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = left + hash2(i, 7501) * width;
      const y = dropTopY + 6 + hash2(i, 7503) * 22;
      const zz = z + (hash2(i, 7505) - 0.5) * 90;
      positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = zz;
      speeds[i] = 7 + hash2(i, 7507) * 9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xbfe6ff, size: .62, transparent: true, opacity: .5, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    points.frustumCulled = false;
    this._waterSpray = { positions, speeds, left, right, dropTopY, poolY };
    this._waterSprayPoints = points;
    this.scene.add(points);
  }

  _buildTroglodyteVillage() {
    const THREE = globalThis.THREE;
    for (let i = 0; i < VILLAGE_Z.length; i++) {
      const z = VILLAGE_Z[i];
      const cw = channelHalfWidth(z);
      const side = i % 2 ? -1 : 1;
      const edge = side < 0 ? canyonLeftEdge(z) : canyonRightEdge(z);
      const baseX = edge + side * (cw * 0.5 - 10);
      const village = new THREE.Group(); village.name = 'troglodyteVillage';
      for (let c = 0; c < 12; c++) {
        const caveW = 7 + hash2(c + i * 31, 8101) * 6;
        const caveH = 8 + hash2(c + i * 31, 8103) * 6;
        const cave = new THREE.Mesh(new THREE.BoxGeometry(caveW, caveH, caveH * 0.7), this.caveMaterial);
        cave.position.set(baseX + (hash2(c, 8105) - 0.5) * 6, floorY(z) + caveH / 2, z + (hash2(c, 8107) - 0.5) * 8);
        village.add(cave);
        const pl = new THREE.PointLight(0xffb15c, 1.4, 26, 2); pl.position.copy(cave.position);
        this._villageLights.push({ light: pl, base: 1.4, phase: hash2(c + i, 8109) * TAU });
        village.add(pl);
      }
      // Troglodyte huts: 6 cabanes sombres avec lucarnes lumineuses
      for (let h = 0; h < 6; h++) {
        const hx = baseX + (h - 1) * 16 + (hash2(h, 8111) - 0.5) * 8;
        const hut = new THREE.Mesh(new THREE.BoxGeometry(9 + hash2(h, 8113), 6 + hash2(h, 8115), 8 + hash2(h, 8117)), this.rockMaterial);
        hut.position.set(hx, floorY(z) + 3, z + hash2(h, 8119) * 10);
        hut.castShadow = true;
        village.add(hut);
        const windowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), this.caveMaterial);
        windowMesh.position.set(hx, floorY(z) + 5.2, z + 4.2);
        village.add(windowMesh);
      }
      // Beacon de village: tour d'incandescence tournante
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(2.4, 0), this.goldMaterial);
      beacon.position.set(baseX, floorY(z) + 60, z);
      const bLight = new THREE.PointLight(0xffd596, 2.6, 60, 2); bLight.position.copy(beacon.position);
      this._villageLights.push({ light: bLight, base: 2.6, phase: hash2(i, 8121) * TAU });
      village.add(beacon); village.add(bLight);
      this.scene.add(village);
      this._setPieceGroups.push(village);
    }
  }

  _buildGodRays() {
    const THREE = globalThis.THREE;
    const sd = new THREE.Vector3(26, 4, -192).normalize();
    const azimuth = Math.atan2(sd.x, sd.z);
      for (let i = 0; i < GODRAY_COUNT; i++) {
      const geo = new THREE.BoxGeometry(380 + hash2(i, 8001) * 260, 76, 0.9);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0xffd9a0, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      mesh.rotation.y = azimuth;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this._shaftMeshes.push({ mesh, phase: hash2(i, 8003) * WORLD_LENGTH });
    }
  }

  _updateSetPieces(sortie, dt = 0) {
    const THREE = globalThis.THREE;
    const t = this.elapsed;
    for (const v of this._villageLights) {
      v.light.intensity = v.base * (0.72 + 0.28 * Math.sin(t * 2.1 + v.phase));
    }
    for (const ln of this._lanternLights) {
      ln.light.intensity = 0.8 + 0.4 * Math.sin(t * 3.0 + ln.phase);
    }
    const sd = this.skyUniforms?.sunDirection?.value;
    if (sd) {
      for (const sh of this._shaftMeshes) {
        const zr = ((sh.phase + t * 0.7) % WORLD_LENGTH + WORLD_LENGTH) % WORLD_LENGTH;
        sh.mesh.position.set(
          centerX(zr) + (hash2(Math.floor(sh.phase), 8007) - 0.5) * channelHalfWidth(zr) * 0.9,
          floorY(zr) + 160 + hash2(Math.floor(sh.phase), 8011) * 520,
          zr,
        );
        const hVec = new THREE.Vector3(sd.x, 0, sd.z);
        if (hVec.lengthSq() > 1e-4) {
          sh.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), hVec.normalize());
        }
        sh.mesh.material.opacity = 0.045 * clamp((sd.y + 0.02) / 0.05, 0, 1.6);
      }
    }
    if (this._waterSpray) {
      const ws = this._waterSpray;
      const arr = ws.positions;
      for (let i = 0; i < ws.speeds.length; i++) {
        arr[i * 3 + 1] -= ws.speeds[i] * dt;
        if (arr[i * 3 + 1] < ws.poolY + 1) {
          arr[i * 3] = ws.left + hash2(i, 7601) * (ws.right - ws.left);
          arr[i * 3 + 1] = ws.dropTopY + 6 + hash2(i, 7603) * 20;
          arr[i * 3 + 2] = WATERFALL_Z + (hash2(i, 7605) - 0.5) * 90;
        }
      }
      this._waterSprayPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  _buildHero() {
    const THREE = globalThis.THREE;
    const hero = new THREE.Group();
    hero.name = 'heroAircraft';
    const body = new THREE.Mesh(createPlaneGeometry(THREE), this.hullMaterial);
    body.name = 'fuselage';
    body.castShadow = true;
    hero.add(body);

    const belly = new THREE.Mesh(new THREE.CapsuleGeometry(.27, 2.8, 5, 12), this.copperMaterial);
    belly.name = 'heroBelly';
    belly.rotation.x = Math.PI / 2;
    belly.position.set(0, -.42, .2);
    hero.add(belly);
    // Skids de cale : bouchons métalliques sous le ventre du heros pour une silhouette réelle.
    for (const sx of [-1.3, 1.3]) {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(1.5, .06, .42), this.copperMaterial);
      skid.position.set(sx, -.42, -.28);
      hero.add(skid);
      const skidLight = new THREE.PointLight(0xffa060, .7, 16, 2); skidLight.position.set(sx, -.52, -.2);
      hero.add(skidLight);
    }

    const cowling = new THREE.Mesh(new THREE.CylinderGeometry(.53, .47, .9, 28, 3, true), this.copperMaterial);
    cowling.name = 'heroCowling';
    cowling.rotation.x = Math.PI / 2;
    cowling.position.set(0, .06, 3.64);
    cowling.castShadow = true;
    hero.add(cowling);
    const cowlRing = new THREE.Mesh(new THREE.TorusGeometry(.46, .055, 8, 28), this.goldMaterial);
    cowlRing.name = 'cowlRing';
    cowlRing.position.set(0, .06, 4.08);
    hero.add(cowlRing);
    // Bouchons d'admission du moteur : doubles bouchons cuivrés sur les deux bouts du cowl.
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(.07, .11, .55, 8), this.darkMaterial);
      intake.rotation.x = Math.PI / 2;
      intake.position.set(side * .36, -.02, 3.5);
      hero.add(intake);
    }
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(.075, .085, .26, 8), this.darkMaterial);
      head.rotation.x = Math.PI / 2;
      head.position.set(Math.cos(a) * .3, .06 + Math.sin(a) * .23, 4.12);
      hero.add(head);
    }

    const wingShape = new THREE.Shape();
    const wingPoints = [[-.33, 1.45], [-6.4, .62], [-6.7, -.42], [-4.55, -1.54], [-.85, -1.12]];
    wingShape.moveTo(...wingPoints[0]);
    for (let i = 1; i < wingPoints.length; i++) wingShape.lineTo(...wingPoints[i]);
    wingShape.closePath();
    const wingGeometry = new THREE.ExtrudeGeometry(wingShape, { depth: .17, bevelEnabled: true, bevelThickness: .035, bevelSize: .06, bevelSegments: 2 });
    wingGeometry.rotateX(Math.PI / 2);
    wingGeometry.translate(0, .11, 0);
    const leftWing = new THREE.Mesh(wingGeometry, this.wingMaterial);
    leftWing.name = 'leftWing';
    leftWing.castShadow = true;
    hero.add(leftWing);
    const rightWing = leftWing.clone();
    rightWing.scale.x = -1;
    rightWing.name = 'rightWing';
    hero.add(rightWing);

    const aileronGeometry = new THREE.BoxGeometry(2.1, .075, .4);
    for (const side of [-1, 1]) {
      const aileron = new THREE.Mesh(aileronGeometry, this.copperMaterial);
      aileron.position.set(side * 4.35, .065, -.72);
      aileron.rotation.y = side * -.12;
      aileron.castShadow = true;
      hero.add(aileron);
      const tipLight = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), side < 0 ? this.engineGlowMaterial : this.ringMintMaterial);
      tipLight.position.set(side * 6.65, .16, -.48);
      hero.add(tipLight);
    }

    const fairingGeometry = new THREE.SphereGeometry(.52, 16, 10);
    for (const side of [-1, 1]) {
      const fairing = new THREE.Mesh(fairingGeometry, this.hullMaterial);
      fairing.scale.set(1.35, .52, 1.1);
      fairing.position.set(side * .54, .1, .2);
      hero.add(fairing);
    }

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(.56, 24, 14, 0, TAU, 0, Math.PI * .68), this.glassMaterial);
    canopy.scale.set(.86, .80, 1.5);
    canopy.position.set(0, .4, .98);
    canopy.name = 'cockpitGlass';
    hero.add(canopy);
    const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(.4, .018, 5, 20, Math.PI), this.goldMaterial);
    canopyFrame.name = 'canopyFrame';
    canopyFrame.rotation.x = Math.PI / 2;
    canopyFrame.position.set(0, .65, .6);
    hero.add(canopyFrame);
    // Tableau d'instruments rasant : cinq cadrans dorés sous la verrière.
    for (let g3 = 0; g3 < 5; g3++) {
      const gauge = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .34, 8), this.copperMaterial);
      gauge.rotation.z = Math.PI / 2;
      gauge.position.set(-1.05 + g3 * .525, -.32, 1.55);
      hero.add(gauge);
      const needle = new THREE.Mesh(new THREE.BoxGeometry(.38, .01, .01), this.goldMaterial);
      needle.position.set(-1.05 + g3 * .525, -.31, 1.55);
      hero.add(needle);
    }
    const pilot = new THREE.Mesh(new THREE.SphereGeometry(.26, 14, 10), this.darkMaterial);
    pilot.name = 'heroPilot';
    pilot.position.set(0, .47, .56);
    hero.add(pilot);

    const tailShape = new THREE.Shape();
    tailShape.moveTo(-.22, -3.48); tailShape.lineTo(-2.5, -3.78); tailShape.lineTo(-2.72, -4.23); tailShape.lineTo(-.3, -4.06); tailShape.closePath();
    const tailGeometry = new THREE.ExtrudeGeometry(tailShape, { depth: .12, bevelEnabled: true, bevelThickness: .025, bevelSize: .035, bevelSegments: 1 });
    tailGeometry.rotateX(Math.PI / 2);
    tailGeometry.translate(0, .13, 0);
    const tail = new THREE.Mesh(tailGeometry, this.tealMaterial);
    tail.name = 'heroTail';
    tail.castShadow = true;
    hero.add(tail);
    const tailRight = tail.clone();
    tailRight.scale.x = -1;
    hero.add(tailRight);

    const finShape = new THREE.Shape();
    finShape.moveTo(-4.58, 0); finShape.lineTo(-3.46, 1.92); finShape.lineTo(-2.8, 1.76); finShape.lineTo(-2.56, .02); finShape.closePath();
    const finGeometry = new THREE.ExtrudeGeometry(finShape, { depth: .12, bevelEnabled: true, bevelThickness: .025, bevelSize: .035, bevelSegments: 1 });
    finGeometry.rotateY(-Math.PI / 2);
    const fin = new THREE.Mesh(finGeometry, this.tealMaterial);
    fin.name = 'heroFin';
    fin.position.set(.05, .1, 0);
    fin.castShadow = true;
    hero.add(fin);
    const rudderShape = new THREE.Shape();
    rudderShape.moveTo(-4.55, .05); rudderShape.lineTo(-3.48, 1.78); rudderShape.lineTo(-3.36, 1.19); rudderShape.lineTo(-3.28, .04); rudderShape.closePath();
    const rudderGeometry = new THREE.ExtrudeGeometry(rudderShape, { depth: .08, bevelEnabled: false });
    rudderGeometry.rotateY(-Math.PI / 2);
    const rudder = new THREE.Mesh(rudderGeometry, this.copperMaterial);
    rudder.name = 'heroRudder';
    rudder.position.set(-.02, .02, 0);
    hero.add(rudder);

    for (const side of [-1, 1]) {
      addBeam(hero, [side * .4, -.4, 1.7], [side * 2.4, .0, .5], .025, this.goldMaterial, 5);
      addBeam(hero, [side * .42, -.42, -.9], [side * 1.7, .02, -.95], .018, this.goldMaterial, 5);
    }

    const exhaustGeometry = new THREE.CylinderGeometry(.055, .085, .9, 9);
    this.exhaustFlames = [];
    for (const side of [-1, 1]) {
      const exhaust = new THREE.Mesh(exhaustGeometry, this.darkMaterial);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.rotation.z = side * .08;
      exhaust.position.set(side * .42, -.26, 3.1);
      hero.add(exhaust);
      // Flamme de foucade additive en bout d'échappement : chaleur visible.
      const flame = new THREE.Mesh(new THREE.ConeGeometry(.085, .72, 9, 1, true), this.engineGlowMaterial);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(side * .42, -.26, 2.62);
      hero.add(flame);
      this.exhaustFlames.push(flame);
    }

    // Rivets brodes sur le fuselage du heros : 216 rivets (18 sections x 12), une bague a chaque section.
    const rivetGeometry = new THREE.SphereGeometry(.022, 5, 4);
    for (const [z, rx, ry] of PLANE_SECTIONS) {
      for (let v = 0; v < 12; v++) {
        const a = (v / 8) * TAU;
        const rivet = new THREE.Mesh(rivetGeometry, this.goldMaterial);
        rivet.position.set(Math.cos(a) * rx * 1.02, Math.sin(a) * ry * 1.02 + (z > 1 ? .08 : 0), z);
        hero.add(rivet);
      }
    }

    // Mât d'antenne arriere : fil de laiton lu contre le ciel.
    addBeam(hero, [0, .3, -3.4], [0, 1.5, -4.1], .012, this.goldMaterial, 4);
    const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(.05, 6, 5), this.engineGlowMaterial);
    antennaTip.position.set(0, 1.52, -4.12);
    hero.add(antennaTip);

    const prop = new THREE.Group();
    prop.name = 'propeller';
    prop.position.set(0, .06, 4.48);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(.28, 1.0, 26), this.goldMaterial);
    spinner.name = 'spinner';
    spinner.rotation.x = Math.PI / 2;
    spinner.position.z = .29;
    prop.add(spinner);
    // Sept pales pétrissées : hélice héros plus dense, lue en rotation avec twist.
    for (let i = 0; i < 7; i++) {
      const blade = new THREE.Group();
      blade.rotation.z = i * (TAU / 7) + i * .14;
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(.09, 2.15, .26), this.darkMaterial);
      paddle.position.y = .95;
      paddle.rotation.y = .24;
      blade.add(paddle);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(.14, .32, .30), this.goldMaterial);
      tip.position.y = 1.85;
      blade.add(tip);
      prop.add(blade);
    }
    const propDisc = new THREE.Mesh(new THREE.CircleGeometry(1.82, 36), new THREE.MeshBasicMaterial({ color: 0xf3d7ad, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false }));
    prop.add(propDisc);
    hero.add(prop);
    this.propeller = prop;

    const decalGeometry = new THREE.PlaneGeometry(2.8, .7);
    for (const side of [-1, 1]) {
      const decal = new THREE.Mesh(decalGeometry, this.decalMaterial);
      decal.rotation.x = -Math.PI / 2;
      decal.rotation.z = side * .1;
      decal.position.set(side * 3.25, .2, -.05);
      hero.add(decal);
    }

    const engineLight = new THREE.PointLight(0xff8a42, 2.2, 28, 2);
    engineLight.position.set(0, -.1, 4.5);
    hero.add(engineLight);
    this._heroMaterials = {
      fuselage: this.hullMaterial,
      heroBelly: this.copperMaterial,
      heroCowling: this.copperMaterial,
      cowlRing: this.goldMaterial,
      canopyFrame: this.goldMaterial,
      spinner: this.goldMaterial,
      heroPilot: this.darkMaterial,
      heroTail: this.tealMaterial,
      heroFin: this.tealMaterial,
      heroRudder: this.copperMaterial,
      leftWing: this.wingMaterial,
      rightWing: this.wingMaterial,
      cockpitGlass: this.glassMaterial,
    };

    this.engineLight = engineLight;
    this.hero = hero;
    this.scene.add(hero);
  }

  // La passe visuelle (visual-overhaul) efface les textures/vertexColors des
  // parois, remplace l'avion par du matte acier et change les ombres: on
  // repose le canyon monumental, texturé, en strates et heure dorée.
  _reinstateCanyon() {
    const THREE = globalThis.THREE;
    if (this.wallMaterial) {
      this.wallMaterial.map = this.rockTexture;
      this.wallMaterial.vertexColors = true;
    }
    if (this.floorMaterial) this.floorMaterial.map = this.floorTexture;
    [this.leftWall, this.rightWall].forEach((wall) => {
      if (wall) wall.material = this.wallMaterial;
    });
    const floor = this.scene.getObjectByName('canyonFloor');
    if (floor) floor.material = this.floorMaterial;
    const ribbon = this.scene.getObjectByName('saltRibbon');
    if (ribbon) ribbon.material = this.saltMaterial;
    const hero = this.hero;
    if (hero && this._heroMaterials) {
      hero.scale.setScalar(1);
      for (const [name, mat] of Object.entries(this._heroMaterials)) {
        const m = hero.getObjectByName(name);
        if (m) m.material = mat;
      }
    }
    if (this.renderer) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.shadowMap.enabled = true;
      this.renderer.toneMappingExposure = this._exposureBase;
    }
    if (this.sun) this.sun.intensity = this._sunBaseIntensity;
    if (this.hemi) this.hemi.intensity = this._hemiBaseIntensity;
    if (this.goldRim) this.goldRim.intensity = this._rimBaseIntensity;
    if (this._envBase !== undefined) this.scene.environmentIntensity = this._envBase;
    this.scene.background = new THREE.Color(0x8d6955);
    if (this.scene.fog && this.scene.fog.isFogExp2) {
      this.scene.fog.color = new THREE.Color(0x8a5a44);
      this.scene.fog.density = 0.0021;
    } else {
      this.scene.fog = new THREE.FogExp2(0x8a5a44, 0.0021);
    }
  }

  _buildTrails() {
    const THREE = globalThis.THREE;
    this.trails = [];
    for (let i = 0; i < 2; i++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3));
      const material = new THREE.LineBasicMaterial({ color: i ? 0xffd29c : 0xff9d58, transparent: true, opacity: .42, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geometry, material);
      line.frustumCulled = false;
      this.scene.add(line);
      this.trails.push(line);
    }
  }

  _buildSpeedStreaks() {
    const THREE = globalThis.THREE;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPEED_STREAKS * 6), 3));
    this.speedStreakGeometry = geometry;
    this.speedStreaks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xffd7a3, transparent: true, opacity: .2, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.speedStreaks.frustumCulled = false;
    this.scene.add(this.speedStreaks);
  }

  _buildDust() {
    const THREE = globalThis.THREE;
    const positions = new Float32Array(DUST_POINTS * 3);
    this.dustOffsets = new Float32Array(DUST_POINTS * 3);
    for (let i = 0; i < DUST_POINTS; i++) {
      this.dustOffsets[i * 3] = (hash2(i, 701) - .5) * 130;
      this.dustOffsets[i * 3 + 1] = (hash2(i, 709) - .3) * 62;
      this.dustOffsets[i * 3 + 2] = hash2(i, 719) * 260;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({ color: 0xffd6a0, size: .52, transparent: true, opacity: .42, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.dust = new THREE.Points(geometry, material);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  _buildSparks() {
    const THREE = globalThis.THREE;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_POINTS * 3), 3));
    this.sparkGeometry = geometry;
    this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0xffd08a, size: .55, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    this.sparks.frustumCulled = false;
    this.sparkAge = new Float32Array(SPARK_POINTS).fill(1);
    this.sparkVelocity = new Float32Array(SPARK_POINTS * 3);
    this.scene.add(this.sparks);
  }

  _buildStartGate() {
    const THREE = globalThis.THREE;
    const gate = new THREE.Group();
    gate.name = 'startGate';
    const z = 40;
    const left = canyonLeftEdge(z) + 10;
    const right = canyonRightEdge(z) - 10;
    const base = floorY(z);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(right - left), 2.4, 2.2), this.copperMaterial);
    beam.position.set((left + right) / 2, base + 62, z);
    gate.add(beam);
    const glowBeam = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(right - left) * .92, .5, .6), this.glowGoldMaterial);
    glowBeam.position.set((left + right) / 2, base + 60.6, z + 1.2);
    gate.add(glowBeam);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, 66, 8), this.mesaMaterial);
      pillar.position.set(side < 0 ? left : right, base + 33, z);
      gate.add(pillar);
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 0), this.ringGoldMaterial);
      lamp.position.set(side < 0 ? left : right, base + 65, z + 1);
      gate.add(lamp);
    }
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(34, 9), this.decalMaterial);
    banner.position.set((left + right) / 2, base + 48, z - 1.3);
    gate.add(banner);
    this.startGate = gate;
    this.scene.add(gate);
  }

  _syncRings(sortie) {
    const THREE = globalThis.THREE;
    const rings = sortie.mission?.rings ?? [];
    const missionKey = `${sortie.mission?.level?.code ?? 'x'}:${rings.length}:${sortie.levelIndex}`;
    if (missionKey === this._ringMission) return;
    this._ringMission = missionKey;
    for (const group of this._ringGroups) this.scene.remove(group);
    this._ringGroups = [];
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const radius = ring.radius || 70;
      const group = new THREE.Group();
      group.name = `missionRing${i}`;
      group.position.set(ring.x, ring.y, ring.z);
      group.rotation.y = Math.atan2(centerDX(ring.z), 1);
      const torusGeometry = new THREE.TorusGeometry(radius, Math.max(1.25, radius * .034), 10, 64);
      const body = new THREE.Mesh(torusGeometry, this.ringBackMaterial);
      body.castShadow = false;
      group.add(body);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(radius * .89, Math.max(.42, radius * .012), 6, 52), this.ringGoldMaterial);
      group.add(inner);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(radius, Math.max(2.2, radius * .085), 8, 48), this.glowGoldMaterial);
      group.add(halo);
      if (ring.finish) {
        const gateRadius = radius * 1.16;
        const gate = new THREE.Mesh(new THREE.TorusGeometry(gateRadius, radius * .055, 9, 64), this.ringGoldMaterial);
        group.add(gate);
        const postGeometry = new THREE.CylinderGeometry(radius * .045, radius * .075, radius * 1.45, 8);
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(postGeometry, this.ringBackMaterial);
          post.position.set(side * radius * 1.25, -radius * .22, 0);
          group.add(post);
          const cap = new THREE.Mesh(new THREE.OctahedronGeometry(radius * .11, 0), this.ringGoldMaterial);
          cap.position.set(side * radius * 1.25, radius * .53, 0);
          group.add(cap);
        }
      }
      for (let n = 0; n < 8; n++) {
        const a = n / 8 * TAU;
        const vane = new THREE.Mesh(new THREE.BoxGeometry(radius * .075, radius * .17, radius * .045), this.ringBackMaterial);
        vane.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
        vane.rotation.z = a;
        group.add(vane);
      }
      this.scene.add(group);
      this._ringGroups.push({ group, body, inner, halo, ring, index: i });
    }
  }

  _updateRings(sortie) {
    const rings = sortie.mission?.rings ?? [];
    for (const item of this._ringGroups) {
      const { ring, group, inner, halo } = item;
      const distance = ring.z - sortie.air.z;
      const visible = !ring.collected && !ring.miss && distance > -45 && distance < 1250;
      group.visible = visible;
      if (!visible) continue;
      const isNext = ring.finish ? sortie.mission.gateUnlocked : (item.index === 0 || rings.slice(0, item.index).every((r) => r.collected || r.miss));
      const isBonus = !ring.finish && !ring.required;
      const pulse = .95 + .05 * Math.sin(this.elapsed * 3.6 + item.index);
      group.scale.setScalar(isNext ? pulse : 1);
      const material = isNext ? this.ringGoldMaterial : isBonus ? this.ringMintMaterial : this.ringBackMaterial;
      inner.material = isNext ? this.ringGoldMaterial : isBonus ? this.ringMintMaterial : this.ringGoldMaterial;
      halo.material = isBonus ? this.glowMintMaterial : this.glowGoldMaterial;
      halo.material.opacity = isNext
        ? clamp(.12 + this._comboPulse * .34 + .045 * Math.sin(this.elapsed * 5 + item.index), 0, .5)
        : .035;
      const emissive = isNext ? 2.6 + this._comboPulse * 1.8 : isBonus ? 1.4 : .32;
      if (material.emissive) material.emissiveIntensity = emissive;
      group.rotation.z = Math.sin(this.elapsed * .35 + item.index) * .018;
      if (isNext && distance < 180 && Math.abs(ring.x - sortie.air.x) < ring.radius * .6) this._nearMiss = Math.max(this._nearMiss, .22);
    }
  }

  _updatePlane(sortie) {
    const a = sortie.air;
    const hero = this.hero;
    hero.position.set(a.x, a.y, a.z);
    hero.rotation.order = 'YXZ';
    hero.rotation.y = a.heading;
    hero.rotation.x = -a.pitch;
    hero.rotation.z = -a.roll;
    hero.updateMatrixWorld(true);
    if (this.propeller) this.propeller.rotation.z = this.elapsed * (23 + a.throttle * 22) * (sortie.mode === 'paused' ? .05 : 1);
    if (this.exhaustFlames) {
      const flick = .8 + .2 * Math.sin(this.elapsed * 38) + .12 * Math.sin(this.elapsed * 61 + 1.3);
      for (let i = 0; i < this.exhaustFlames.length; i++) {
        const flame = this.exhaustFlames[i];
        const s = clamp(a.throttle * .8 + (a.boost || 0) * .8, .25, 1.6) * (0.85 + flick * .3);
        flame.scale.set(1, s, 1);
      }
    }
    if (this.engineLight) this.engineLight.intensity = 1.6 + a.throttle * 2.6 + Math.sin(this.elapsed * 24) * .28;
    if (this.engineLight) this.engineLight.intensity += this._comboPulse * 1.8;
    this.hero.position.y += Math.sin(this.elapsed * 2.3) * .055;
  }

  _updateCamera(sortie, dt) {
    const THREE = globalThis.THREE;
    const a = sortie.air;
    const time = this.elapsed;
    const speedN = clamp((a.speed - 95) / 110, 0, 1.35);
    const back = 16.5 + speedN * 5.2;
    const up = 5.4 + speedN * .8;
    const forwardX = Math.sin(a.heading);
    const forwardZ = Math.cos(a.heading);
    const rightX = Math.cos(a.heading);
    const rightZ = -Math.sin(a.heading);
    const desired = new THREE.Vector3(
      a.x - forwardX * back - rightX * Math.sin(a.roll) * 4.4,
      a.y + up + Math.sin(a.roll) * 1.25,
      a.z - forwardZ * back - rightZ * Math.sin(a.roll) * 4.4,
    );
    this._shake = Math.max(0, this._shake - Math.max(0, dt) * 2.6);
    if (sortie.respawns > this._lastRespawns) {
      this._shake = 1;
      this._lastRespawns = sortie.respawns;
    }
    const shakeAmount = (this._shake * 1.8 + speedN * .1) * (sortie.mode === 'paused' ? .1 : 1);
    desired.x += Math.sin(time * 31.7) * shakeAmount;
    desired.y += Math.cos(time * 27.3) * shakeAmount * .65;
    if (!this._cameraReady) {
      this.camera.position.copy(desired);
      this._cameraReady = true;
    } else {
      this.camera.position.lerp(desired, smoothFactor(dt, 4.6));
    }
    const look = new THREE.Vector3(
      a.x + forwardX * (46 + speedN * 18),
      a.y + 4.2 + Math.sin(time * 1.4) * .14,
      a.z + forwardZ * (46 + speedN * 18),
    );
    this._cameraLook = this._cameraLook || look.clone();
    this._cameraLook.lerp(look, smoothFactor(dt, 6.2));
    this.camera.lookAt(this._cameraLook);
    const fov = 69 + speedN * 9.5 + clamp(a.boost || 0, 0, 1) * 7.5;
    this.camera.fov += (fov - this.camera.fov) * smoothFactor(dt, 3.4);
    this.camera.updateProjectionMatrix();
    this.sky.position.copy(this.camera.position);
    this.skyUniforms.time.value = time;
    this.skyUniforms.sunDirection.value.set(-.37, .38, .85).normalize();
  }

  _updateEnvironment(sortie) {
    const THREE = globalThis.THREE;
    const a = sortie.air;
    const sectorIndex = sectorIndexAt(a.z);
    const pal = this._palette[sectorIndex];
    this.scene.fog.color.copy(pal.haze).multiplyScalar(.42).lerp(new THREE.Color(0x3a1e1c), .35);
    this.scene.fog.density = .00245;
    this.skyUniforms.topColor.value.copy(pal.sky).multiplyScalar(.37);
    this.skyUniforms.horizonColor.value.copy(pal.sun).lerp(pal.haze, .34);
    this.skyUniforms.groundColor.value.copy(pal.floor[2]).multiplyScalar(.24);
    this.hemi.color.copy(pal.sky).lerp(new THREE.Color(0xffffff), .52);
    this.hemi.groundColor.copy(pal.floor[1]).multiplyScalar(.44);
    this.sun.color.copy(pal.sun);
    this.sun.position.set(a.x - 330, a.y + 165, a.z + 390);
    this.sun.target.position.set(a.x + 20, a.y - 12, a.z + 70);
    this.sun.target.updateMatrixWorld();
    // Lumiere crepusculaire basse : arretes chaudes sur les crêtes de strates.
    this.goldRim.color.copy(pal.sun);
    this.goldRim.intensity = this._rimBaseIntensity * (0.7 + this._comboPulse * 0.8 + this._feedback * 0.6);
    this.goldRim.position.set(a.x - 340, a.y - 25, a.z - 280);
    this.fill.position.set(a.x + 240, a.y + 60, a.z + 40);
  }

  _updateTrails(sortie) {
    const THREE = globalThis.THREE;
    const a = sortie.air;
    const forward = new THREE.Vector3(Math.sin(a.heading), 0, Math.cos(a.heading));
    const right = new THREE.Vector3(Math.cos(a.heading), 0, -Math.sin(a.heading));
    const base = new THREE.Vector3(a.x, a.y - .2, a.z);
    if (!this._trailReady) {
      for (let side = 0; side < 2; side++) {
        const line = this.trails[side];
        const array = line.geometry.attributes.position.array;
        for (let i = 0; i < TRAIL_POINTS; i++) {
          const p = base.clone().addScaledVector(forward, -i * 1.15).addScaledVector(right, (side ? 1 : -1) * .44);
          p.y += Math.sin(i * .42) * .09;
          array[i * 3] = p.x; array[i * 3 + 1] = p.y; array[i * 3 + 2] = p.z;
        }
        line.geometry.attributes.position.needsUpdate = true;
      }
      this._trailReady = true;
      return;
    }
    for (let side = 0; side < 2; side++) {
      const line = this.trails[side];
      const array = line.geometry.attributes.position.array;
      array.copyWithin(3, 0, (TRAIL_POINTS - 1) * 3);
      array[0] = a.x - .42 * right.x;
      array[1] = a.y - .2;
      array[2] = a.z - .42 * right.z;
      line.geometry.attributes.position.needsUpdate = true;
      line.material.opacity = .24 + clamp(a.throttle, 0, 1) * .32 + (a.boost || 0) * .22;
    }
  }

  _updateSpeedStreaks(sortie) {
    const a = sortie.air;
    const speedN = clamp((a.speed - 85) / 110, 0, 1.4);
    const arr = this.speedStreakGeometry.attributes.position.array;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    for (let i = 0; i < SPEED_STREAKS; i++) {
      const phase = (hash2(i, 811) + this.elapsed * (.42 + speedN * 1.4)) % 1;
      const depth = 12 + phase * (120 + speedN * 150);
      const angle = hash2(i, 821) * TAU;
      const radius = 9 + hash2(i, 823) * 54;
      const side = Math.cos(angle) * radius;
      const vertical = Math.sin(angle) * radius * .56;
      const x = this.camera.position.x + forward.x * depth + right.x * side + up.x * vertical;
      const y = this.camera.position.y + forward.y * depth + right.y * side + up.y * vertical;
      const z = this.camera.position.z + forward.z * depth + right.z * side + up.z * vertical;
      const length = 1.5 + speedN * (8 + hash2(i, 827) * 25);
      const o = i * 6;
      arr[o] = x; arr[o + 1] = y; arr[o + 2] = z;
      arr[o + 3] = x - forward.x * length;
      arr[o + 4] = y - forward.y * length;
      arr[o + 5] = z - forward.z * length;
    }
    this.speedStreakGeometry.attributes.position.needsUpdate = true;
    this.speedStreaks.material.opacity = clamp(
      .035 + speedN * .22 + (a.boost || 0) * .15 + this._comboPulse * .18,
      0,
      .48,
    );
  }

  _updateDust(sortie) {
    const a = sortie.air;
    const arr = this.dust.geometry.attributes.position.array;
    for (let i = 0; i < DUST_POINTS; i++) {
      const scroll = (this.dustOffsets[i * 3 + 2] + this.elapsed * (8 + a.speed * .08)) % 260;
      const x = a.x + this.dustOffsets[i * 3] + Math.sin(this.elapsed * .25 + i) * 1.8;
      const y = a.y + this.dustOffsets[i * 3 + 1] + Math.cos(this.elapsed * .21 + i * .4) * 1.4;
      const z = a.z + scroll;
      arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
  }

  _updateEffects(sortie, dt) {
    this._nearMiss = Math.max(0, this._nearMiss - dt * 2.2);
    this._ringBurst = Math.max(0, this._ringBurst - dt * 1.4);
    this._comboPulse = Math.max(0, this._comboPulse - dt * 2.6);
    this._feedback = Math.max(0, this._feedback - dt * 3.0);
    if (sortie.ringsTaken > this._lastRings) {
      const gained = sortie.ringsTaken - this._lastRings;
      this._ringBurst = 1;
      this._ringBurstIndex = sortie.ringsTaken - 1;
      this._comboPulse = 1;
      // Retour joueur immédiat : éclat doré sur les parois au premier ring.
      this._feedback = 1;
      this._shake = Math.max(this._shake, .34 + clamp(gained - 1, 0, 3) * .12);
      this._lastRings = sortie.ringsTaken;
    }
    if (this._nearMiss > .1) this._shake = Math.max(this._shake, this._nearMiss * .36);
    if (this.startGate) this.startGate.visible = sortie.air.z < 520;
  }

  _updateSparks(sortie, dt = 0) {
    const ring = (sortie.mission?.rings ?? [])[this._ringBurstIndex];
    const active = this._ringBurst > 0 && ring;
    if (active && !this._sparkBurst) {
      this._sparkBurst = true;
      const THREE = globalThis.THREE;
      for (let i = 0; i < SPARK_POINTS; i++) {
        const angle = (i / SPARK_POINTS) * TAU + Math.random() * .3;
        const velocity = 24 + Math.random() * 38;
        this.sparkAge[i] = 0;
        this.sparkVelocity[i * 3] = Math.cos(angle) * velocity * (1 + Math.random() * .3);
        this.sparkVelocity[i * 3 + 1] = Math.sin(angle) * velocity * (1 + Math.random() * .3);
        this.sparkVelocity[i * 3 + 2] = -12 - Math.random() * 26;
      }
      this.sparks.position.copy(ring.position ? ring.position : new THREE.Vector3(ring.x, ring.y, ring.z));
    }
    if (!active) this._sparkBurst = false;
    const arr = this.sparkGeometry.attributes.position.array;
    let visible = 0;
    for (let i = 0; i < SPARK_POINTS; i++) {
      this.sparkAge[i] += dt;
      if (this.sparkAge[i] > .58) {
        arr[i * 3] = this.sparks.position.x;
        arr[i * 3 + 1] = this.sparks.position.y - 1000;
        arr[i * 3 + 2] = this.sparks.position.z;
        continue;
      }
      visible++;
      arr[i * 3] += this.sparkVelocity[i * 3] * dt;
      arr[i * 3 + 1] += (this.sparkVelocity[i * 3 + 1] - this.sparkAge[i] * 52) * dt;
      arr[i * 3 + 2] += this.sparkVelocity[i * 3 + 2] * dt;
    }
    this.sparkGeometry.attributes.position.needsUpdate = true;
    this.sparks.material.opacity = visible ? clamp(this._ringBurst * .95, 0, .95) : 0;
  }

  resize() {
    this.width = this._canvas.width || this.width;
    this.height = this._canvas.height || this.height;
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, DPR_CAP));
      this.renderer.setSize(this.width, this.height, false);
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
      if (this._alizesFX) this._alizesFX.resize();
    }
    return this;
  }

  draw(sortie, dt = 0, shotMode = null) {
    if (!this.ready) {
      this._drawLoading(sortie);
      return { camera: null, sector: SECTORS[sectorIndexAt(sortie?.air?.z ?? 0)] };
    }
    const clampedDt = clamp(dt || 0, 0, .045);
    this.elapsed += clampedDt;
    this.frame++;
    this._updateEffects(sortie, clampedDt);
    this._updateEnvironment(sortie);
    this._updateCamera(sortie, clampedDt);
    this._updatePlane(sortie);
    this._syncRings(sortie);
    if (!this._alizesFX && this._ringGroups.length) {
      if (this.sky) this.sky.visible = false;
      this.scene.environmentIntensity = .12;
      this._alizesFX = installVisualOverhaul({
        THREE: globalThis.THREE, scene: this.scene, camera: this.camera, renderer: this.renderer,
        plane: this.hero,
        rings: this._ringGroups.map((r) => r.group),
        walls: [this.leftWall, this.rightWall, this.boulders, this.mesas, this.spires].filter(Boolean),
        ground: [this.scene.getObjectByName('canyonFloor'), this.scene.getObjectByName('saltRibbon')].filter(Boolean),
      });
      this._reinstateCanyon();
    }
    this._updateRings(sortie);
    this._updateTrails(sortie);
    this._updateSpeedStreaks(sortie);
    this._updateDust(sortie);
    this._updateSparks(sortie, clampedDt);
    if (this._alizesFX) this._alizesFX.update(clampedDt);
    this._updateSetPieces(sortie, clampedDt);
    this.render();
    this.ctx.drawImage(this.glCanvas, 0, 0, this.width, this.height);
    const info = this.renderer.info.render;
    this._fpsFrames++;
    this._fpsTime += clampedDt;
    if (this._fpsTime > .5) {
      this.fps = this._fpsFrames / this._fpsTime;
      this._fpsFrames = 0;
      this._fpsTime = 0;
    }
    this.diagnostics = {
      calls: info.calls,
      triangles: info.triangles,
      dpr: this.renderer.getPixelRatio(),
      fps: Math.round(this.fps),
      textures: this.renderer.info.memory.textures,
      geometries: this.renderer.info.memory.geometries,
      shot: shotMode,
    };
    this._canvas.dataset.drawCalls = String(info.calls);
    this._canvas.dataset.triangles = String(info.triangles);
    if (this.frame % 90 === 0 && this.bus?.emit) this.bus.emit('renderer:diagnostics', this.diagnostics);
    return { camera: this.camera, sector: SECTORS[sectorIndexAt(sortie.air.z)], diagnostics: this.diagnostics };
  }

  render() {
    if (!this.renderer || !this.scene || !this.camera) return this;
    this.renderer.render(this.scene, this.camera);
    return this;
  }

  _drawLoading(sortie) {
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#5a3820');
    sky.addColorStop(.52, '#dfa96d');
    sky.addColorStop(1, '#4a3020');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(246,229,197,.82)';
    ctx.font = '700 18px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(this.error || 'PRÉPARATION DU CANYON…', w / 2, h / 2);
  }
}

// Compatibility with the current game.js import. New integrations should use CanyonRenderer.
export class CanyonPainter extends CanyonRenderer {}
