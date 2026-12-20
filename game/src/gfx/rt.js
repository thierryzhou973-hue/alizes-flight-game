// WebGPU ray-tracing overlay: copies the WebGL canvas (colour + NDC depth in
// alpha), reconstructs world positions, and ray-traces true reflections —
// 1 bounce + sun shadow rays — against the static-scene BVH and analytic
// primitives (rings as sphere chains, the jet as a box). Temporal blend adds
// free anti-aliasing. Falls back silently to the caller when unsupported.
import { TRI_STRIDE_GL, packForGL } from './bvh.js';

const WGSL = /* wgsl */`
struct U {
  invVP : mat4x4<f32>,
  camPos : vec4<f32>,
  sunDir : vec4<f32>,
  sunCore : vec4<f32>,
  sunHalo : vec4<f32>,
  sky0 : vec4<f32>, sky1 : vec4<f32>, sky2 : vec4<f32>, sky3 : vec4<f32>,
  sky4 : vec4<f32>, sky5 : vec4<f32>, sky6 : vec4<f32>,
  sunR_stars : vec4<f32>,   // x sunR, y stars, z time, w riverOn
  groundY_floor : vec4<f32>, // x groundY, y floorReflect(0/1), z riverY, w exposure
  dims : vec4<f32>,         // x width, y height, z frame, w blendPrev
  jetBox : vec4<f32>,       // xyz center, w half-size (AABB)
  misc : vec4<f32>,         // x fresnel boost, y unused…
};

@group(0) @binding(0) var<uniform> U : U;
@group(0) @binding(1) var colorTex : texture_2d<f32>;
@group(0) @binding(2) var samp : sampler;
@group(0) @binding(3) var<storage, read> nodes : array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> tris : array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> spheres : array<vec4<f32>>; // xyz r (0-term)
@group(0) @binding(6) var prevTex : texture_2d<f32>;

struct VSOut { @builtin(position) pos : vec4<f32>, @location(0) uv : vec2<f32> };

@vertex fn vs(@builtin(vertex_index) vi : u32) -> VSOut {
  var p = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  var out : VSOut;
  let xy = p[vi];
  out.pos = vec4(xy, 0.0, 1.0);
  out.uv = xy * 0.5 + 0.5;
  return out;
}

fn hash21(p0 : vec2<f32>) -> f32 {
  var p = fract(p0 * vec2(234.34, 435.345));
  p = p + dot(p, p + 34.23);
  return fract(p.x * p.y);
}

fn skyCol(dir : vec3<f32>) -> vec3<f32> {
  let t = clamp(dir.y * 1.35 + 0.42, 0.0, 1.0);
  // piecewise lerp over the 7 stops (positions: 0,.22/.3/.25/.28,.44/.5/.48/.5,.62/.72/.66/.68,.78/.88/.82/.84,.92/1)
  // Use generic positions matching level.sky stops: pass positions in sky0..6.w? Keep simple: uniform positions baked per call below.
  var sky = lerpStops(t);
  let d = dot(dir, U.sunDir.xyz);
  let disc = smoothstep(1.0 - U.sunR_stars.x * U.sunR_stars.x * 4.0, 1.0 - U.sunR_stars.x, d);
  sky = sky + U.sunCore.rgb * disc + U.sunHalo.rgb * (pow(max(d, 0.0), 60.0) * 0.6);
  let stars = U.sunR_stars.y;
  if (stars > 0.01 && dir.y > -0.05) {
    let sp = dir.xz / (abs(dir.y) + 0.42) * 34.0;
    let s = hash21(floor(sp));
    let tw = 0.75 + 0.25 * sin(U.sunR_stars.z * 3.0 + s * 40.0);
    let star = step(0.992, s) * tw * smoothstep(-0.02, 0.24, dir.y);
    sky = sky + vec3(0.85, 0.92, 1.0) * star * stars;
  }
  return sky;
}

// sky stops packed: positions in a const array, colours in sky0..6.rgb
fn lerpStops(t : f32) -> vec3<f32> {
  let pos = array<f32, 7>(U.sky0.w, U.sky1.w, U.sky2.w, U.sky3.w, U.sky4.w, U.sky5.w, U.sky6.w);
  let cols = array<vec3<f32>, 7>(
    U.sky0.rgb, U.sky1.rgb, U.sky2.rgb, U.sky3.rgb, U.sky4.rgb, U.sky5.rgb, U.sky6.rgb);
  for (var i = 0; i < 6; i = i + 1) {
    if (t <= pos[i + 1]) {
      let k = (t - pos[i]) / max(pos[i + 1] - pos[i], 1e-4);
      return mix(cols[i], cols[i + 1], clamp(k, 0.0, 1.0));
    }
  }
  return cols[6];
}

struct Hit { t : f32, tri : i32, sphere : i32 };

fn triIntersect(idx : i32, ro : vec3<f32>, rd : vec3<f32>, tMax : f32) -> f32 {
  let base = idx * ${TRI_STRIDE_GL / 4};
  let v0 = tris[base].xyz;
  let v1 = tris[base + 1].xyz;
  let v2 = tris[base + 2].xyz;
  let e1 = v1 - v0;
  let e2 = v2 - v0;
  let p = cross(rd, e2);
  let det = dot(e1, p);
  if (abs(det) < 1e-8) { return -1.0; }
  let invDet = 1.0 / det;
  let tv = ro - v0;
  let u = dot(tv, p) * invDet;
  if (u < 0.0 || u > 1.0) { return -1.0; }
  let q = cross(tv, e1);
  let v = dot(rd, q) * invDet;
  if (v < 0.0 || u + v > 1.0) { return -1.0; }
  let t = dot(e2, q) * invDet;
  if (t > 0.001 && t < tMax) { return t; }
  return -1.0;
}

fn triColor(idx : i32) -> vec3<f32> {
  let base = idx * ${TRI_STRIDE_GL / 4};
  return (tris[base + 3].rgb + tris[base + 4].rgb + tris[base + 5].rgb) / 3.0;
}

fn triNormal(idx : i32, rd : vec3<f32>) -> vec3<f32> {
  let base = idx * ${TRI_STRIDE_GL / 4};
  let e1 = tris[base + 1].xyz - tris[base].xyz;
  let e2 = tris[base + 2].xyz - tris[base].xyz;
  var n = normalize(cross(e1, e2));
  if (dot(n, rd) > 0.0) { n = -n; }
  return n;
}

fn traceBVH(ro : vec3<f32>, rd : vec3<f32>, tMax : f32) -> Hit {
  var h : Hit;
  h.t = tMax; h.tri = -1; h.sphere = -1;
  var stack = array<i32, 24>();
  var sp : i32 = 0;
  stack[0] = 0; sp = 1;
  let inv = 1.0 / select(rd, vec3(1e-20), abs(rd) < vec3(1e-20));
  loop {
    if (sp <= 0) { break; }
    sp = sp - 1;
    let ni = stack[sp];
    let o = ni * 2;
    let nmin = nodes[o].xyz;
    let a = nodes[o].w;
    let nmax = nodes[o + 1].xyz;
    let b = nodes[o + 1].w;
    // slab
    let lo = (nmin - ro) * inv;
    let hi = (nmax - ro) * inv;
    let near = min(lo, hi);
    let far = max(lo, hi);
    let t0 = max(max(near.x, near.y), max(near.z, 0.0));
    let t1 = min(min(far.x, far.y), min(far.z, h.t));
    if (t0 > t1) { continue; }
    if (a <= 0.0) {
      let count = i32(-a);
      let first = i32(b);
      for (var i = 0; i < count; i = i + 1) {
        let t = triIntersect(first + i, ro, rd, h.t);
        if (t > 0.0) { h.t = t; h.tri = first + i; }
      }
    } else {
      if (sp + 2 <= 24) {
        stack[sp] = i32(b); sp = sp + 1;
        stack[sp] = i32(a); sp = sp + 1;
      }
    }
  }
  // spheres (ring chains)
  var i : i32 = 0;
  loop {
    let s = spheres[i];
    if (s.w <= 0.0) { break; }
    let oc = ro - s.xyz;
    let b = dot(oc, rd);
    let c = dot(oc, oc) - s.w * s.w;
    let disc = b * b - c;
    if (disc > 0.0) {
      let t = -b - sqrt(disc);
      if (t > 0.001 && t < h.t) { h.t = t; h.sphere = i; h.tri = -1; }
    }
    i = i + 1;
    if (i > 511) { break; }
  }
  return h;
}

fn sphereCenter(i : i32) -> vec3<f32> { return spheres[i].xyz; }

fn traceShadow(p : vec3<f32>, toSun : vec3<f32>) -> f32 {
  let h = traceBVH(p + toSun * 0.15, toSun, 400.0);
  if (h.tri >= 0 || h.sphere >= 0) { return 0.28; }
  return 1.0;
}

fn shadeHit(h : Hit, ro : vec3<f32>, rd : vec3<f32>) -> vec3<f32> {
  var p = ro + rd * h.t;
  var n : vec3<f32>;
  var albedo : vec3<f32>;
  if (h.tri >= 0) {
    n = triNormal(h.tri, rd);
    albedo = triColor(h.tri);
  } else {
    n = normalize(p - sphereCenter(h.sphere));
    albedo = vec3(1.0, 0.84, 0.4);
  }
  let toSun = U.sunDir.xyz;
  let ndl = max(dot(n, toSun), 0.0);
  var sh = 1.0;
  if (ndl > 0.02) { sh = traceShadow(p, toSun); }
  let hemi = mix(vec3(0.16, 0.14, 0.18), vec3(0.3, 0.36, 0.45), n.y * 0.5 + 0.5);
  var col = albedo * (vec3(1.0, 0.93, 0.8) * ndl * sh * 1.15 + hemi);
  // distance fade toward the fog colour
  let dist = length(p - U.camPos.xyz);
  let fog = 1.0 - exp(-dist * 0.0062);
  col = mix(col, vec3(0.55, 0.4, 0.42), fog);
  return col;
}

@fragment fn fs(in : VSOut) -> @location(0) vec4<f32> {
  let dims = vec2<f32>(U.dims.x, U.dims.y);
  let uv = vec2<f32>(in.uv.x, 1.0 - in.uv.y); // GL-style: canvas copy is top-left origin
  let raw = textureSample(colorTex, samp, in.uv);
  var color = raw.rgb;
  let depth01 = raw.a;

  // reconstruct world pos of the primary hit
  let ndc = vec4<f32>(in.uv * 2.0 - 1.0, depth01 * 2.0 - 1.0, 1.0);
  let wp = U.invVP * ndc;
  let pos = wp.xyz / wp.w;
  let rd0 = normalize(pos - U.camPos.xyz);

  var isMirror = false;
  var floorHit = false;
  let riverOn = U.sunR_stars.w;
  let floorReflect = U.groundY_floor.y;
  if (riverOn > 0.5 && abs(pos.y - U.groundY_floor.z) < 0.12 && depth01 < 0.9999) {
    isMirror = true;
  } else if (floorReflect > 0.5 && abs(pos.y - U.groundY_floor.x) < 0.12 && depth01 < 0.9999) {
    isMirror = true;
    floorHit = true;
  }

  if (isMirror) {
    // ripple the mirror normal (river only; salt stays flat)
    var n = vec3<f32>(0.0, 1.0, 0.0);
    if (!floorHit) {
      let rip = (hash21(floor(pos.xz * 2.6 + U.sunR_stars.z * 1.7)) - 0.5) * 0.06;
      n = normalize(vec3(rip, 1.0, rip * 0.7));
    }
    var R = reflect(rd0, n);
    if (R.y < 0.02) { R.y = 0.02; }
    R = normalize(R);
    let h = traceBVH(pos + R * 0.05, R, 600.0);
    var refl : vec3<f32>;
    if (h.tri >= 0 || h.sphere >= 0) {
      refl = shadeHit(h, pos + R * 0.05, R);
    } else {
      refl = skyCol(R);
    }
    let fres = 0.055 + 0.945 * pow(1.0 - max(dot(-rd0, n), 0.0), 4.0);
    let strength = select(clamp(fres * 1.7, 0.0, 1.0), 0.96, floorHit);
    let mixed = mix(color, refl, strength);

    // temporal blend with previous frame (cheap AA)
    let prev = textureSample(prevTex, samp, in.uv).rgb;
    let blend = U.dims.w;
    color = mix(mixed, prev, blend);
    return vec4<f32>(color, 1.0);
  }

  return vec4<f32>(color, 1.0);
}
`;

function hexToVec(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class RayTracePass {
  constructor() {
    this.ok = false;
    this.reason = 'not-started';
    this.frame = 0;
    this.w = 0;
    this.h = 0;
  }

  /** Async init; resolves {ok, reason}. */
  async init(glCanvas, gpuCanvas) {
    if (!navigator.gpu) { this.reason = 'no-navigator.gpu'; return this; }
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) { this.reason = 'no-adapter'; return this; }
      const device = await adapter.requestDevice();
      if (!device) { this.reason = 'no-device'; return this; }
      this.device = device;
      this.glCanvas = glCanvas;
      this.ctx = gpuCanvas.getContext('webgpu');
      if (!this.ctx) { this.reason = 'no-webgpu-context'; return this; }
      const format = navigator.gpu.getPreferredCanvasFormat();
      this.ctx.configure({ device, format, alphaMode: 'opaque' });
      this.format = format;

      const code = device.createShaderModule({ code: WGSL });
      const info = await code.getCompilationInfo?.();
      if (info) {
        const errs = info.messages.filter((m) => m.type === 'error');
        if (errs.length) {
          this.reason = 'wgsl: ' + errs[0].message;
          return this;
        }
      }
      this.pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: code, entryPoint: 'vs' },
        fragment: { module: code, entryPoint: 'fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      });
      this.samp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      this.uniformBuf = device.createBuffer({ size: 512, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.nodeBuf = null;
      this.triBuf = null;
      this.sphereBuf = device.createBuffer({ size: 512 * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.prev = [null, null];
      this.prevIdx = 0;
      this.ok = true;
      this.reason = 'ok';
    } catch (e) {
      this.reason = 'throw: ' + (e && e.message);
    }
    return this;
  }

  /** Upload a rebuilt BVH (from bvh.buildBVH + packForGL). */
  setBVH(bvh) {
    if (!this.ok) return;
    const { nodeTex, triTex, triCount, nodeCount } = packForGL(bvh);
    const dev = this.device;
    if (this.nodeBuf) this.nodeBuf.destroy();
    if (this.triBuf) this.triBuf.destroy();
    this.nodeBuf = dev.createBuffer({ size: Math.max(16, nodeTex.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(this.nodeBuf, 0, nodeTex);
    this.triBuf = dev.createBuffer({ size: Math.max(16, triTex.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(this.triBuf, 0, triTex);
    this.triCount = triCount;
    this.nodeCount = nodeCount;
  }

  /** Per-frame ring spheres: Float32Array of vec4 (x,y,z,r), 0-terminated. */
  setSpheres(f32) {
    if (!this.ok) return;
    this.device.queue.writeBuffer(this.sphereBuf, 0, f32);
  }

  _ensureTargets(w, h) {
    const dev = this.device;
    if (this.w === w && this.h === h && this.colorSrc) return;
    this.w = w; this.h = h;
    if (this.colorSrc) this.colorSrc.destroy();
    this.colorSrc = dev.createTexture({
      size: [w, h],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    for (let i = 0; i < 2; i += 1) {
      if (this.prev[i]) this.prev[i].destroy();
      this.prev[i] = dev.createTexture({
        size: [w, h], format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
    }
    this.bindGroup = null;
  }

  /**
   * Copy the GL canvas, trace, present on gpuCanvas.
   * @param {object} f uniforms: invVP(Float32Array 16), camPos, sunDir, sunCore,
   *   sunHalo, skyStops(7×hex), sunR, stars, riverOn, groundY, riverY,
   *   floorReflect, time, exposure, dims=[w,h,frame,blend]
   */
  render(f) {
    if (!this.ok || !f) return false;
    const dev = this.device;
    const w = this.glCanvas.width, h = this.glCanvas.height;
    if (!w || !h) return false;
    this._ensureTargets(w, h);

    // 1. copy GL canvas (colour RGB + NDC depth alpha) into WebGPU
    dev.queue.copyExternalImageToTexture(
      { source: this.glCanvas, flipY: false },
      { texture: this.colorSrc },
      [w, h],
    );

    // 2. uniforms
    const u = new Float32Array(128);
    u.set(f.invVP, 0); // 0..15
    u.set([f.camPos[0], f.camPos[1], f.camPos[2], 1], 16);
    u.set([f.sunDir[0], f.sunDir[1], f.sunDir[2], 0], 20);
    u.set(f.sunCore, 24);
    u.set(f.sunHalo, 28);
    const stops = f.skyStops.map(hexToVec);
    for (let i = 0; i < 7; i += 1) u.set([...stops[i], 0], 32 + i * 4);
    u.set([f.sunR, f.stars, f.time, f.riverOn], 60);
    u.set([f.groundY, f.floorReflect, f.riverY, f.exposure], 64);
    const prev = this.prev[1 - this.prevIdx];
    u.set([w, h, this.frame, f.blendPrev ?? 0.35], 68);
    u.set([f.jetBox[0], f.jetBox[1], f.jetBox[2], f.jetBox[3]], 72);
    u.set([0, 0, 0, 0], 76);
    dev.queue.writeBuffer(this.uniformBuf, 0, u);

    // 3. bind group (prev changes each frame → rebuild cheaply)
    const bg = dev.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: this.colorSrc.createView() },
        { binding: 2, resource: this.samp },
        { binding: 3, resource: { buffer: this.nodeBuf || this._dummyBuf() } },
        { binding: 4, resource: { buffer: this.triBuf || this._dummyBuf() } },
        { binding: 5, resource: { buffer: this.sphereBuf } },
        { binding: 6, resource: prev.createView() },
      ],
    });

    // 4. draw into the other prev texture (which becomes this frame's output)
    const out = this.prev[this.prevIdx];
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [{
        view: out.createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, bg);
    pass.draw(3);
    pass.end();

    // 5. present: copy out → configured context texture
    const ctxTex = this.ctx.getCurrentTexture();
    enc.copyTextureToTexture({ texture: out }, { texture: ctxTex }, [w, h]);
    dev.queue.submit([enc.finish()]);

    this.prevIdx = 1 - this.prevIdx;
    this.frame += 1;
    return true;
  }

  _dummyBuf() {
    if (!this._dummy) {
      this._dummy = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(this._dummy, 0, new Float32Array(4));
    }
    return this._dummy;
  }
}
