// WebGL2 pipeline: shadow map → MRT scene (colour + reflect mask, depth texture)
// → screen-space ray-marched reflections → bloom → ACES composite.
// The final pass packs NDC depth into alpha so the WebGPU ray-tracing overlay
// can reconstruct world positions from a single canvas copy.
import {
  compileProgram, createFullscreenVAO, createTexture, mat4Invert, mat4LookAt,
  mat4Multiply, mat4Ortho, mat4Perspective, uniformCache,
} from './glutil.js';
import {
  BLUR_FS, BRIGHT_FS, COMPOSITE_FS, SHADOW_FS, SHADOW_VS, SKY_FS, SKY_VS,
  SSR_FS_FULL, WORLD_FS, WORLD_VS,
} from './shaders.js';
import { hexRGB } from './mesh.js';

const SHADOW_SIZE = 2048;

function gradientLUT(gl, stops) {
  const w = 256;
  const data = new Uint8Array(w * 4);
  const cols = stops.map(([t, hex]) => [t, hexRGB(hex)]);
  for (let x = 0; x < w; x += 1) {
    const t = x / (w - 1);
    let i = 0;
    while (i < cols.length - 2 && cols[i + 1][0] < t) i += 1;
    const [t0, c0] = cols[i];
    const [t1, c1] = cols[Math.min(i + 1, cols.length - 1)];
    const k = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
    for (let ch = 0; ch < 3; ch += 1) {
      data[x * 4 + ch] = Math.round(255 * (c0[ch] + (c1[ch] - c0[ch]) * Math.max(0, Math.min(1, k))));
    }
    data[x * 4 + 3] = 255;
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function uploadMesh(gl, mesh) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
  const stride = 9 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.i, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, vbo, ibo, count: mesh.indices, type: mesh.big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}

function freeMesh(gl, m) {
  if (!m) return;
  gl.deleteVertexArray(m.vao);
  if (m.vbo) gl.deleteBuffer(m.vbo);
  if (m.ibo) gl.deleteBuffer(m.ibo);
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: true, antialias: false, depth: true, stencil: false,
      premultipliedAlpha: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 indisponible');
    this.gl = gl;
    this.canvas = canvas;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float');

    this.progWorld = compileProgram(gl, WORLD_VS, WORLD_FS, 'world');
    this.progSky = compileProgram(gl, SKY_VS, SKY_FS, 'sky');
    this.progShadow = compileProgram(gl, SHADOW_VS, SHADOW_FS, 'shadow');
    this.progSSR = compileProgram(gl, SKY_VS, SSR_FS_FULL, 'ssr');
    this.progBright = compileProgram(gl, SKY_VS, BRIGHT_FS, 'bright');
    this.progBlur = compileProgram(gl, SKY_VS, BLUR_FS, 'blur');
    this.progComposite = compileProgram(gl, SKY_VS, COMPOSITE_FS, 'composite');
    this.u = {
      world: uniformCache(gl, this.progWorld),
      sky: uniformCache(gl, this.progSky),
      shadow: uniformCache(gl, this.progShadow),
      ssr: uniformCache(gl, this.progSSR),
      bright: uniformCache(gl, this.progBright),
      blur: uniformCache(gl, this.progBlur),
      comp: uniformCache(gl, this.progComposite),
    };
    this.quadVAO = createFullscreenVAO(gl);

    // shadow map
    this.shadowTex = createTexture(gl, SHADOW_SIZE, SHADOW_SIZE, {
      internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT,
      filter: gl.NEAREST,
    });
    this.shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.scene = null; // { color, mask, depth, fbo, w, h }
    this.bloomA = null;
    this.bloomB = null;
    this.skyLUT = null;
    this.level = null;
    this.W = 0;
    this.H = 0;
    this.meshCache = new Map(); // scenery window → {mesh, glMesh}
    this.bvhVersion = 0;
    this.onSceneryRebuild = null; // set by main: builds the RT BVH from the same data
  }

  setLevel(level) {
    if (this.level === level) return;
    this.level = level;
    if (this.skyLUT) this.gl.deleteTexture(this.skyLUT);
    this.skyLUT = gradientLUT(this.gl, level.sky);
    this.meshCache.clear(); // force scenery + BVH rebuild for the new sector
    this.bvhVersion += 1;
  }

  _allocTargets(w, h) {
    const gl = this.gl;
    const del = (t) => t && gl.deleteTexture(t);
    if (this.scene) {
      del(this.scene.color); del(this.scene.mask); del(this.scene.depth);
      gl.deleteFramebuffer(this.scene.fbo);
    }
    const hdrIf = this.hdr ? gl.RGBA16F : gl.RGBA;
    const hdrT = this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const mk = (internal, format, type, filter) => createTexture(gl, w, h, { internal, format, type, filter });
    const color = mk(hdrIf, gl.RGBA, hdrT, gl.LINEAR);
    const mask = mk(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    const depth = mk(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, mask, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('scene FBO incomplet');
    }
    this.scene = { color, mask, depth, fbo, w, h };

    const delB = (b) => { if (b) { gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.fbo); } };
    delB(this.bloomA); delB(this.bloomB);
    if (this.ssrTex) {
      gl.deleteTexture(this.ssrTex.tex);
      gl.deleteFramebuffer(this.ssrTex.fbo);
      this.ssrTex = null;
    }
    const bw = Math.max(2, w >> 1), bh = Math.max(2, h >> 1);
    const mkBloom = () => {
      const tex = mk(hdrIf, gl.RGBA, hdrT, gl.LINEAR);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo: f, w: bw, h: bh };
    };
    this.bloomA = mkBloom();
    this.bloomB = mkBloom();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.W = w; this.H = h;
  }

  resize(w, h) {
    if (w === this.W && h === this.H) return;
    this._allocTargets(w, h);
    this.canvas.width = w;
    this.canvas.height = h;
  }

  /** Sliding window of static geometry; rebuild + notify BVH when it moves. */
  sceneryFor(z0) {
    const gl = this.gl;
    const step = 400;
    const key = Math.floor(z0 / step) * step;
    let entry = this.meshCache.get(key);
    if (!entry) {
      // buildSceneryFn is injected by main so mesh + BVH stay in sync
      const parts = this.buildSceneryFn(this.level, key, key + 800);
      entry = {
        z0: key,
        parts,
        gl: {
          main: uploadMesh(gl, parts.main),
          ground: uploadMesh(gl, parts.ground),
          river: parts.river.indices ? uploadMesh(gl, parts.river) : null,
        },
      };
      this.meshCache.set(key, entry);
      for (const [k, v] of this.meshCache) {
        if (Math.abs(k - key) > step * 2) {
          freeMesh(gl, v.gl.main);
          freeMesh(gl, v.gl.ground);
          freeMesh(gl, v.gl.river);
          this.meshCache.delete(k);
        }
      }
      this.bvhVersion += 1;
      if (this.onSceneryRebuild) this.onSceneryRebuild(parts);
    }
    return entry;
  }

  /** Persistent per-frame dynamic mesh (rings, gates, stars, hazards, traffic). */
  updateDynamic(mesh) {
    const gl = this.gl;
    if (!this._dyn) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const stride = 9 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bindVertexArray(null);
      this._dyn = { vao, vbo, ibo, count: 0, type: gl.UNSIGNED_SHORT };
    }
    const d = this._dyn;
    gl.bindVertexArray(d.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, d.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, d.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.i, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    d.count = mesh.indices;
    d.type = mesh.big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    return d;
  }

  uploadStatic(mesh) {
    return uploadMesh(this.gl, mesh);
  }

  drawMesh(prog, meshGl, model) {
    const gl = this.gl;
    const u = this.u;
    gl.uniformMatrix4fv(u.world('uModel'), false, model || IDENT);
    gl.bindVertexArray(meshGl.vao);
    gl.drawElements(gl.TRIANGLES, meshGl.count, meshGl.type, 0);
  }

  /**
   * @param {object} f frame inputs from main
   */
  render(f) {
    const gl = this.gl;
    const level = this.level;
    const { eye, look, up, proj, time, field, state } = f;
    const view = mat4LookAt(eye, look, up);
    const vp = mat4Multiply(proj, view);
    const invVP = mat4Invert(vp);

    // ---- shadow pass --------------------------------------------------------
    const shadowOn = f.tier >= 1;
    if (shadowOn) {
      const toSun = f.sunDir;
      const center = [eye[0] + toSun[0] * 60, eye[1] + 4, eye[2] + 60];
      const lightView = mat4LookAt(
        [center[0] - toSun[0] * 130, center[1] - toSun[1] * 130, center[2] - toSun[2] * 130],
        center, [0, 1, 0],
      );
      const lightProj = mat4Ortho(-75, 75, -55, 55, 12, 300);
      this.lightVP = mat4Multiply(lightProj, lightView);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.useProgram(this.progShadow);
      gl.uniformMatrix4fv(this.u.shadow('uLightVP'), false, this.lightVP);
      gl.uniformMatrix4fv(this.u.shadow('uModel'), false, IDENT);
      const scenery = this.sceneryFor(state.dist - 60);
      gl.bindVertexArray(scenery.gl.main.vao);
      gl.drawElements(gl.TRIANGLES, scenery.gl.main.count, scenery.gl.main.type, 0);
      gl.bindVertexArray(scenery.gl.ground.vao);
      gl.drawElements(gl.TRIANGLES, scenery.gl.ground.count, scenery.gl.ground.type, 0);
      if (scenery.gl.river) {
        gl.bindVertexArray(scenery.gl.river.vao);
        gl.drawElements(gl.TRIANGLES, scenery.gl.river.count, scenery.gl.river.type, 0);
      }
      if (f.dynamicGl) {
        gl.bindVertexArray(f.dynamicGl.vao);
        gl.drawElements(gl.TRIANGLES, f.dynamicGl.count, f.dynamicGl.type, 0);
      }
      if (f.jetGl && f.showJet) {
        gl.uniformMatrix4fv(this.u.shadow('uModel'), false, f.jetModel);
        gl.bindVertexArray(f.jetGl.vao);
        gl.drawElements(gl.TRIANGLES, f.jetGl.count, f.jetGl.type, 0);
      }
    } else {
      this.lightVP = IDENT;
    }

    // ---- scene pass (MRT) ---------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
    gl.viewport(0, 0, this.scene.w, this.scene.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(this.progWorld);
    const wu = this.u.world;
    gl.uniformMatrix4fv(wu('uProj'), false, proj);
    gl.uniformMatrix4fv(wu('uView'), false, view);
    gl.uniformMatrix4fv(wu('uLightVP'), false, this.lightVP);
    gl.uniform3fv(wu('uSunDir'), f.sunDir);
    gl.uniform3fv(wu('uSunColor'), f.sunColor);
    gl.uniform3fv(wu('uAmbSky'), f.ambSky);
    gl.uniform3fv(wu('uAmbGround'), f.ambGround);
    gl.uniform3fv(wu('uFogColor'), f.fogColor);
    gl.uniform3fv(wu('uHazeColor'), f.hazeColor);
    gl.uniform3fv(wu('uCamPos'), eye);
    gl.uniform1f(wu('uFogDensity'), f.fogDensity);
    gl.uniform1f(wu('uShadowOn'), shadowOn ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(wu('uShadowTex'), 0);

    // walls / towers: matte
    gl.uniform1f(wu('uReflect'), 0);
    gl.uniform1f(wu('uMirrorMode'), 0);
    gl.uniform1f(wu('uEmissive'), 0);
    const scenery = this.sceneryFor(state.dist - 60);
    gl.bindVertexArray(scenery.gl.main.vao);
    gl.drawElements(gl.TRIANGLES, scenery.gl.main.count, scenery.gl.main.type, 0);

    // ground: full mirror on salt/city, matte elsewhere
    gl.uniform1f(wu('uReflect'), f.groundReflect);
    gl.uniform1f(wu('uMirrorMode'), f.groundMode);
    gl.bindVertexArray(scenery.gl.ground.vao);
    gl.drawElements(gl.TRIANGLES, scenery.gl.ground.count, scenery.gl.ground.type, 0);

    // river: fresnel water mirror (unless the level has no river)
    if (scenery.gl.river) {
      gl.uniform1f(wu('uReflect'), f.riverReflect);
      gl.uniform1f(wu('uMirrorMode'), f.riverMode);
      gl.bindVertexArray(scenery.gl.river.vao);
      gl.drawElements(gl.TRIANGLES, scenery.gl.river.count, scenery.gl.river.type, 0);
    }

    // dynamic: rings/gates/stars/hazards/traffic (emissive)
    if (f.dynamicGl) {
      gl.uniform1f(wu('uReflect'), 0);
      gl.uniform1f(wu('uMirrorMode'), 0);
      gl.uniform1f(wu('uEmissive'), 1);
      gl.bindVertexArray(f.dynamicGl.vao);
      gl.drawElements(gl.TRIANGLES, f.dynamicGl.count, f.dynamicGl.type, 0);
    }

    // jet (lit, not emissive)
    if (f.jetGl && f.showJet) {
      gl.uniform1f(wu('uEmissive'), 0);
      gl.uniformMatrix4fv(wu('uModel'), false, f.jetModel);
      gl.bindVertexArray(f.jetGl.vao);
      gl.drawElements(gl.TRIANGLES, f.jetGl.count, f.jetGl.type, 0);
      if (f.flameGl && f.boosting) {
        gl.uniform1f(wu('uEmissive'), 1);
        gl.uniformMatrix4fv(wu('uModel'), false, f.flameModel);
        gl.bindVertexArray(f.flameGl.vao);
        gl.drawElements(gl.TRIANGLES, f.flameGl.count, f.flameGl.type, 0);
      }
    }
    gl.uniformMatrix4fv(wu('uModel'), false, IDENT);

    // ---- sky (last, depth LEQUAL at far) ------------------------------------
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.useProgram(this.progSky);
    const su = this.u.sky;
    gl.uniformMatrix4fv(su('uInvVP'), false, invVP);
    gl.uniform3fv(su('uCamPos'), eye);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.skyLUT);
    gl.uniform1i(su('uSkyLUT'), 1);
    gl.uniform3fv(su('uSunDir'), f.sunDir);
    gl.uniform3fv(su('uSunCore'), f.sunCore);
    gl.uniform3fv(su('uSunHalo'), f.sunHalo);
    gl.uniform1f(su('uSunR'), f.sunR);
    gl.uniform1f(su('uStars'), f.stars);
    gl.uniform1f(su('uAurora'), f.aurora);
    gl.uniform1f(su('uClouds'), f.clouds);
    gl.uniform1f(su('uTime'), time);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);

    // ---- SSR ----------------------------------------------------------------
    // read scene → write sceneB (reuse bloomB? no: dedicated via bloomA swap)
    // Simpler: SSR into bloomA's buffer at full res? bloom is half-res.
    // Use a dedicated full-res ping: render SSR into a texture we then composite.
    if (!this.ssrTex) {
      const mk = () => {
        const tex = createTexture(gl, this.scene.w, this.scene.h, {
          internal: this.hdr ? gl.RGBA16F : gl.RGBA,
          type: this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, filter: gl.LINEAR,
        });
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return { tex, fbo };
      };
      this.ssrTex = mk();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ssrTex.fbo);
    gl.viewport(0, 0, this.scene.w, this.scene.h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.progSSR);
    const ru = this.u.ssr;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene.color);
    gl.uniform1i(ru('uColor'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.scene.mask);
    gl.uniform1i(ru('uMask'), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.scene.depth);
    gl.uniform1i(ru('uDepth'), 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.skyLUT);
    gl.uniform1i(ru('uSkyLUT'), 3);
    gl.uniformMatrix4fv(ru('uInvVP'), false, invVP);
    gl.uniformMatrix4fv(ru('uView'), false, view);
    gl.uniformMatrix4fv(ru('uProj'), false, proj);
    gl.uniform3fv(ru('uCamPos'), eye);
    gl.uniform3fv(ru('uSunDir'), f.sunDir);
    gl.uniform3fv(ru('uSunCore'), f.sunCore);
    gl.uniform3fv(ru('uSunHalo'), f.sunHalo);
    gl.uniform1f(ru('uSunR'), f.sunR);
    gl.uniform1f(ru('uSteps'), f.ssrSteps);
    gl.uniform1f(ru('uTime'), time);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- bloom --------------------------------------------------------------
    gl.enable(gl.DEPTH_TEST); // not needed for post; keep state predictable
    gl.disable(gl.DEPTH_TEST);
    const srcTex = this.ssrTex.tex;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
    gl.viewport(0, 0, this.bloomA.w, this.bloomA.h);
    gl.useProgram(this.progBright);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(this.u.bright('uColor'), 0);
    gl.uniform1f(this.u.bright('uThreshold'), f.bloomThreshold);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(this.progBlur);
    gl.uniform1i(this.u.blur('uColor'), 0);
    for (let i = 0; i < 2; i += 1) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB.fbo);
      gl.viewport(0, 0, this.bloomB.w, this.bloomB.h);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
      gl.uniform2f(this.u.blur('uDir'), 1 / this.bloomA.w, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
      gl.viewport(0, 0, this.bloomA.w, this.bloomA.h);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomB.tex);
      gl.uniform2f(this.u.blur('uDir'), 0, 1 / this.bloomB.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ---- composite → canvas (alpha = NDC depth for the WebGPU overlay) ------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.progComposite);
    const cu = this.u.comp;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(cu('uColor'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform1i(cu('uBloom'), 1);
    gl.uniform1f(cu('uBloomAmt'), f.bloomAmt);
    gl.uniform1f(cu('uExposure'), f.exposure);
    gl.uniform1f(cu('uTime'), time);
    gl.uniform1f(cu('uFlash'), f.flash);
    gl.uniform1f(cu('uHitFlash'), f.hitFlash);
    gl.uniform1f(cu('uFade'), f.fade);
    gl.uniform1f(cu('uSpeed'), f.speedFx);
    gl.uniform1f(cu('uAspect'), this.canvas.width / this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // depth into alpha: re-run composite? No — blit depth as alpha via a tiny
    // pass would cost another draw; instead the WebGPU overlay reconstructs
    // from a dedicated encode pass only when active (rtActive).
    if (f.rtActive) this._encodeDepthAlpha(view, invVP, proj, eye);
  }

  /** Second composite run writing NDC depth into alpha (only when RT is on). */
  _encodeDepthAlpha() {
    // The composite already wrote RGB; overwrite alpha by sampling depth in a
    // final fullscreen pass with blending set to (ZERO, ONE) on alpha only.
    const gl = this.gl;
    if (!this.depthEncProg) {
      this.depthEncProg = compileProgram(gl, SKY_VS, `${'#version 300 es'}
precision highp float;
in vec2 vUV;
uniform sampler2D uDepth;
out vec4 oColor;
void main() { oColor = vec4(0.0, 0.0, 0.0, texture(uDepth, vUV).r); }
`, 'depthEnc');
      this.depthEncU = uniformCache(gl, this.depthEncProg);
    }
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ZERO, gl.ONE, gl.ONE, gl.ZERO); // keep RGB, replace A
    gl.useProgram(this.depthEncProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.scene.depth);
    gl.uniform1i(this.depthEncU('uDepth'), 0);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  /** Rebuild the RT BVH hook target — returns scenery mesh data for main. */
  sceneryMeshData(z0) {
    const step = 400;
    const key = Math.floor(z0 / step) * step;
    const entry = this.meshCache.get(key);
    return entry ? entry.mesh : null;
  }
}

const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export { IDENT };
