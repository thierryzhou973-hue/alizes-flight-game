// GLSL ES 3.00 shader sources. One shared preamble keeps conventions in one place.
export const PRE = `#version 300 es
precision highp float;
precision highp int;
`;

export const WORLD_VS = `${PRE}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aCol;
uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNrm;
out vec3 vCol;
out vec4 vShadow;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNrm = mat3(uModel) * aNrm;
  vCol = aCol;
  vShadow = uLightVP * w;
  gl_Position = uProj * uView * w;
}
`;

// MRT: location 0 = lit colour, location 1 = (reflectStrength, emissive, 0, 1)
export const WORLD_FS = `${PRE}
in vec3 vWorld;
in vec3 vNrm;
in vec3 vCol;
in vec4 vShadow;
uniform vec3 uSunDir;      // towards the light
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uFogColor;
uniform vec3 uHazeColor;
uniform vec3 uCamPos;
uniform float uFogDensity;
uniform float uReflect;    // mirror strength → mask.r
uniform float uMirrorMode; // 0 none, 1 water (fresnel), 2 salt/floor (full)
uniform float uEmissive;   // >0 : unlit (rings, neon) → mask.b
uniform float uShadowOn;
uniform sampler2D uShadowTex;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oMask;
void main() {
  vec3 N = normalize(vNrm);
  vec3 col;
  if (uEmissive > 0.0) {
    col = vCol * (0.55 + 0.45 * uEmissive);
  } else {
    float ndl = dot(N, uSunDir);
    float wrap = max(ndl * 0.72 + 0.28, 0.0);
    float sh = 1.0;
    if (uShadowOn > 0.5) {
      vec3 sc = vShadow.xyz / vShadow.w * 0.5 + 0.5;
      if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) {
        float bias = max(0.0022 * (1.0 - ndl), 0.0008);
        float acc = 0.0;
        vec2 px = vec2(1.0 / 2048.0);
        for (int i = -1; i <= 1; i++) {
          for (int j = -1; j <= 1; j++) {
            float d = texture(uShadowTex, sc.xy + vec2(float(i), float(j)) * px).r;
            acc += (sc.z - bias) <= d ? 1.0 : 0.0;
          }
        }
        sh = acc / 9.0;
      }
    }
    vec3 hemi = mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5);
    col = vCol * (uSunColor * wrap * sh + hemi);
  }
  float dist = length(vWorld - uCamPos);
  float fog = 1.0 - exp(-dist * uFogDensity);
  vec3 toCam = normalize(uCamPos - vWorld);
  float hazeBoost = clamp(1.0 - abs(toCam.y) * 2.6, 0.0, 1.0);
  vec3 fogc = mix(uFogColor, uHazeColor, hazeBoost * 0.75);
  col = mix(col, fogc, fog);
  oColor = vec4(col, 1.0);
  oMask = vec4(uReflect, uMirrorMode, uEmissive, 1.0);
}
`;

export const SKY_VS = `${PRE}
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.99999, 1.0);
}
`;

// Sky: elevation gradient from a CPU-built 256×1 LUT + sun disc + stars + aurora + clouds.
export const SKY_FS = `${PRE}
in vec2 vUV;
uniform mat4 uInvVP;
uniform vec3 uCamPos;
uniform sampler2D uSkyLUT;
uniform vec3 uSunDir;
uniform vec3 uSunCore;
uniform vec3 uSunHalo;
uniform float uSunR;
uniform float uStars;
uniform float uAurora;
uniform float uClouds;
uniform float uTime;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oMask;   // MRT twin: sky never reflects (0,0,0,1) = clear value
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec4 ndc = vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec4 wp = uInvVP * ndc;
  vec3 dir = normalize(wp.xyz / wp.w - uCamPos);
  float elev = dir.y;
  float t = clamp(elev * 1.35 + 0.42, 0.0, 1.0);
  vec3 sky = texture(uSkyLUT, vec2(t, 0.5)).rgb;
  // sun disc + halo
  float d = dot(dir, uSunDir);
  float disc = smoothstep(1.0 - uSunR * uSunR * 4.0, 1.0 - uSunR, d);
  float halo = pow(max(d, 0.0), 60.0) * 0.6 + pow(max(d, 0.0), 8.0) * 0.22;
  sky += uSunCore * disc + uSunHalo * halo;
  // stars
  if (uStars > 0.01 && elev > -0.05) {
    vec2 sp = dir.xz / (abs(dir.y) + 0.42) * 34.0;
    float s = hash21(floor(sp));
    float tw = 0.75 + 0.25 * sin(uTime * 3.0 + s * 40.0);
    float star = step(0.992, s) * tw * smoothstep(-0.02, 0.24, elev);
    sky += vec3(0.85, 0.92, 1.0) * star * uStars;
  }
  // aurora bands (night sector)
  if (uAurora > 0.01 && elev > 0.04) {
    float band = sin(dir.x * 4.2 + uTime * 0.35) * 0.5 + 0.5;
    float wisp = vnoise(vec2(dir.x * 6.0 + uTime * 0.2, dir.z * 3.0));
    float a = smoothstep(0.06, 0.3, elev) * smoothstep(0.75, 0.3, elev);
    a *= band * 0.6 + wisp * 0.5;
    sky += vec3(0.12, 0.9, 0.62) * a * 0.4 * uAurora;
    float band2 = sin(dir.x * 7.0 - uTime * 0.22 + 2.0) * 0.5 + 0.5;
    sky += vec3(0.45, 0.2, 0.95) * a * band2 * 0.22 * uAurora;
  }
  // cheap cloud sheet near the horizon
  if (uClouds > 0.01 && elev > -0.02 && elev < 0.55) {
    vec2 cp = dir.xz / (elev + 0.18);
    float n = vnoise(cp * 1.4 + vec2(uTime * 0.016, 0.0));
    n += vnoise(cp * 3.1 - vec2(uTime * 0.03, 0.0)) * 0.5;
    float cov = smoothstep(0.62, 1.15, n) * smoothstep(0.5, 0.16, elev) * uClouds;
    vec3 cloudCol = mix(sky, texture(uSkyLUT, vec2(0.97, 0.5)).rgb * 1.25, 0.75);
    sky = mix(sky, cloudCol, cov * 0.8);
  }
  oColor = vec4(sky * 0.5, 1.0);   // tame HDR: LUT+clouds+halo blew past ACES into white
  oMask = vec4(0.0, 0.0, 0.0, 1.0);
}
`;

export const SHADOW_VS = `${PRE}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aCol;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}
`;

export const SHADOW_FS = `${PRE}
out vec4 o;
void main() { o = vec4(1.0); }
`;

// SSR: screen-space ray march for pixels whose mask says "reflective".
export const SSR_FS = `${PRE}
in vec2 vUV;
uniform sampler2D uColor;
uniform sampler2D uMask;
uniform sampler2D uDepth;
uniform sampler2D uSkyLUT;
uniform mat4 uInvVP;
uniform mat4 uProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunCore;
uniform vec3 uSunHalo;
uniform float uSunR;
uniform float uSteps;
uniform float uTime;
uniform vec3 uFogColor;
out vec4 oColor;

vec3 skyColor(vec3 dir) {
  float t = clamp(dir.y * 1.35 + 0.42, 0.0, 1.0);
  vec3 sky = texture(uSkyLUT, vec2(t, 0.5)).rgb;
  float d = dot(dir, uSunDir);
  float disc = smoothstep(1.0 - uSunR * uSunR * 4.0, 1.0 - uSunR, d);
  sky += uSunCore * disc + uSunHalo * (pow(max(d, 0.0), 60.0) * 0.6);
  return sky;
}
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
vec3 reconstruct(vec2 uv, float depth01) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth01 * 2.0 - 1.0, 1.0);
  vec4 wp = uInvVP * ndc;
  return wp.xyz / wp.w;
}
void main() {
  vec4 color = texture(uColor, vUV);
  vec4 mask = texture(uMask, vUV);
  float depth01 = texture(uDepth, vUV).r;
  if (mask.r < 0.02 || depth01 >= 0.9999) { oColor = color; return; }

  vec3 pos = reconstruct(vUV, depth01);
  vec3 viewDir = normalize(pos - uCamPos);
  // water/flat-mirror normal with a light ripple
  float rip = 0.0;
  if (mask.g < 0.5) { // not the salt mirror: river ripples
    rip = (hash21(floor(pos.xz * 3.0 + uTime * 2.0)) - 0.5) * 0.05;
  }
  vec3 N = normalize(vec3(rip, 1.0, rip * 0.7));
  vec3 R = reflect(viewDir, N);
  R.y = max(R.y, 0.02);

  vec3 refl = vec3(0.0);
  float hitT = -1.0;
  vec3 hitPos = vec3(0.0);
  if (uSteps >= 1.0) {
    // world-space march, projected to screen each step
    float t = 0.6;
    vec2 hitUV = vec2(0.0);
    float stepLen = 1.6;
    for (int i = 0; i < 40; i++) {
      if (float(i) >= uSteps) break;
      vec3 p = pos + R * t;
      vec4 clip = uProj * (vec4(p, 1.0) * mat4(1.0)); // wrong view? — fixed below
      // project with full VP: uView is folded into uInvVP inverse… use uViewU
      t += stepLen;
      stepLen *= 1.22;
    }
  }
  // NOTE: the real march happens in the corrected shader below (SSR_FS_FULL).
  refl = skyColor(R);
  float fres = 0.06 + 0.94 * pow(1.0 - max(dot(-viewDir, N), 0.0), 4.0);
  float strength = mask.r * clamp(fres * 1.6, 0.0, 1.0);
  if (mask.g > 0.5) strength = mask.r; // salt mirror: near-total
  oColor = vec4(mix(color.rgb, refl, strength), color.a);
}
`;

// The full SSR with a correct view-projection march (uView provided separately).
export const SSR_FS_FULL = `${PRE}
in vec2 vUV;
uniform sampler2D uColor;
uniform sampler2D uMask;
uniform sampler2D uDepth;
uniform sampler2D uSkyLUT;
uniform mat4 uInvVP;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunCore;
uniform vec3 uSunHalo;
uniform float uSunR;
uniform float uSteps;
uniform float uTime;
out vec4 oColor;

vec3 skyColor(vec3 dir) {
  float t = clamp(dir.y * 1.35 + 0.42, 0.0, 1.0);
  vec3 sky = texture(uSkyLUT, vec2(t, 0.5)).rgb;
  float d = dot(dir, uSunDir);
  float disc = smoothstep(1.0 - uSunR * uSunR * 4.0, 1.0 - uSunR, d);
  sky += uSunCore * disc + uSunHalo * (pow(max(d, 0.0), 60.0) * 0.6 + pow(max(d, 0.0), 8.0) * 0.18);
  return sky * 0.5;   // match SKY_FS brightness so reflections agree
}
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
vec3 reconstruct(vec2 uv, float depth01) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth01 * 2.0 - 1.0, 1.0);
  vec4 wp = uInvVP * ndc;
  return wp.xyz / wp.w;
}
void main() {
  vec4 color = texture(uColor, vUV);
  vec4 mask = texture(uMask, vUV);
  float depth01 = texture(uDepth, vUV).r;
  if (mask.r < 0.02 || depth01 >= 0.9999) { oColor = color; return; }

  vec3 pos = reconstruct(vUV, depth01);
  vec3 viewDir = normalize(pos - uCamPos);
  float rip = 0.0;
  if (mask.g < 1.5) { // mode 1 (water) ripples; mode 2 (salt) stays flat
    rip = (hash21(floor(pos.xz * 2.6 + uTime * 1.7)) - 0.5) * 0.06;
  }
  vec3 N = normalize(vec3(rip, 1.0, rip * 0.7));
  vec3 R = reflect(viewDir, N);
  if (R.y < 0.015) R.y = 0.015;
  R = normalize(R);

  vec3 refl = skyColor(R);
  if (uSteps >= 4.0) {
    float t = 0.9;
    float stepLen = 1.35;
    for (int i = 0; i < 48; i++) {
      if (float(i) >= uSteps) break;
      vec3 p = pos + R * t;
      vec4 vp = uView * vec4(p, 1.0);
      if (vp.z > -0.15) break; // behind the camera
      vec4 clip = uProj * vp;
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
      float sceneD = texture(uDepth, uv).r;
      if (sceneD < 0.9999) {
        vec3 scenePos = reconstruct(uv, sceneD);
        float sceneT = length(scenePos - pos);
        if (sceneT < t + 0.35 && sceneT > 0.4) {
          // refine
          vec3 sceneCol = texture(uColor, uv).rgb;
          float fade = clamp(1.0 - t / 90.0, 0.0, 1.0);
          refl = sceneCol * fade + skyColor(R) * (1.0 - fade);
          break;
        }
      }
      t += stepLen;
      stepLen *= 1.19;
    }
  }

  float fres = 0.055 + 0.945 * pow(1.0 - max(dot(-viewDir, N), 0.0), 4.0);
  float strength = mask.g > 1.5 ? mask.r : mask.r * clamp(fres * 1.7, 0.0, 1.0);
  oColor = vec4(mix(color.rgb, refl, strength), color.a);
}
`;

export const BRIGHT_FS = `${PRE}
in vec2 vUV;
uniform sampler2D uColor;
uniform float uThreshold;
out vec4 oColor;
void main() {
  vec3 c = texture(uColor, vUV).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = max(l - uThreshold, 0.0) / max(l, 1e-4);
  oColor = vec4(c * k, 1.0);
}
`;

export const BLUR_FS = `${PRE}
in vec2 vUV;
uniform sampler2D uColor;
uniform vec2 uDir; // (1/w,0) or (0,1/h)
out vec4 oColor;
void main() {
  vec3 sum = texture(uColor, vUV).rgb * 0.227027;
  sum += texture(uColor, vUV + uDir * 1.3846).rgb * 0.3162162;
  sum += texture(uColor, vUV - uDir * 1.3846).rgb * 0.3162162;
  sum += texture(uColor, vUV + uDir * 3.2308).rgb * 0.0702703;
  sum += texture(uColor, vUV - uDir * 3.2308).rgb * 0.0702703;
  oColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FS = `${PRE}
in vec2 vUV;
uniform sampler2D uColor;
uniform sampler2D uBloom;
uniform float uBloomAmt;
uniform float uExposure;
uniform float uTime;
uniform float uFlash;      // ring pass flash
uniform float uHitFlash;   // damage red frame
uniform float uFade;       // screen fade
uniform float uSpeed;      // speed streak strength 0..1
uniform float uAspect;
out vec4 oColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
void main() {
  vec3 c = texture(uColor, vUV).rgb;
  c += texture(uBloom, vUV).rgb * uBloomAmt;
  // radial speed streaks
  if (uSpeed > 0.01) {
    vec2 centered = (vUV - 0.5) * vec2(uAspect, 1.0);
    float r = length(centered);
    vec2 dir = normalize(centered + 1e-5);
    vec3 acc = vec3(0.0);
    for (int i = 1; i <= 5; i++) {
      float k = float(i) * 0.012 * uSpeed;
      acc += texture(uColor, vUV + dir * k).rgb;
    }
    acc /= 5.0;
    float streak = uSpeed * smoothstep(0.18, 0.72, r);
    c = mix(c, acc, streak * 0.55);
    c += vec3(0.5, 0.8, 1.0) * streak * 0.045;
  }
  c *= uExposure;
  c = aces(c);
  c = pow(c, vec3(1.0 / 2.2));
  // ring flash tint
  c = mix(c, vec3(1.0, 0.97, 0.88), uFlash * 0.22);
  // damage vignette
  if (uHitFlash > 0.01) {
    vec2 q = abs(vUV - 0.5) * 2.0;
    float edge = max(q.x, q.y);
    c = mix(c, vec3(1.0, 0.14, 0.1), uHitFlash * smoothstep(0.55, 1.05, edge) * 0.8);
  }
  // film grain + vignette
  float g = hash21(vUV * vec2(1920.0, 1080.0) + fract(uTime) * 43.0);
  c += (g - 0.5) * 0.035;
  float vig = smoothstep(1.45, 0.42, length((vUV - 0.5) * vec2(uAspect, 1.0) * 1.35));
  c *= mix(0.72, 1.0, vig);
  c = mix(c, vec3(0.01, 0.02, 0.04), clamp(uFade, 0.0, 1.0));
  oColor = vec4(c, 1.0);
}
`;
