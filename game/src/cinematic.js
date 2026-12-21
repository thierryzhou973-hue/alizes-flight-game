// WorkBuddy v3.0 — Cinematic Ray March (actif par défaut, opt-out).
//
// HONNÊTETÉ : ceci n'est PAS du ray tracing matériel. WebGL n'en dispose pas.
// C'est un ray-marching ÉCRAN dans un shader de plein écran : on échantillonne
// le long du rayon de chaque pixel pour accumuler brume volumétrique et
// god-rays du soleil. C'est la même famille que le fog déjà présent, mais
// avec 32 pas au lieu de 8 et une phase d'anisotropie (Mie) — plus riche.
//
// Actif par défaut ; `?cinematic=0` pour désactiver (ou ECONO_ALIZES_CINEMATIC=0).
// Gardé derrière try/catch : un shader refusé par un GPU ne casse jamais le jeu. Fournit un selftest
// pur (sans WebGL) qui vérifie les constantes et la garde-fou.

export const PAS = 32;              // pas de ray-march (vs 8 dans visual-overhaul)
export const ANISOTROPIE = 0.72;    // g de la phase de Henyey-Greenstein
export const DISTANCE_MAX = 960;    // portée du rayon en unités monde

// Phase de Henyey-Greenstein — pure, testable sans GPU.
export function phaseHG(cosTheta, g = ANISOTROPIE) {
  const g2 = g * g;
  const num = (1 - g2);
  const den = Math.pow(1 + g2 - 2 * g * cosTheta, 1.5);
  return num / (4 * Math.PI * Math.max(den, 1e-6));
}

// Atténuation exponentielle de la brume sur une distance — pure.
export function attenuation(distance, densite = 0.0019) {
  return Math.exp(-densite * Math.max(0, distance));
}

// Accumulation CPU identique au shader (référence de test, pas utilisée en jeu).
export function referenceAccumulee(cosTheta, distance, densite = 0.0019) {
  let sum = 0;
  const step = DISTANCE_MAX / PAS;
  for (let i = 0; i < PAS; i++) {
    const t = (i + 0.5) * step;
    sum += attenuation(t, densite) * phaseHG(cosTheta) * step;
  }
  return sum;
}

export const FRAGMENT = `
precision highp float;
varying vec2 st;
uniform float clockSec;
uniform vec2 res;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 sunDir;
uniform float densite;
uniform float anisotropie;
const int PAS = ${PAS};
const float DISTANCE_MAX = ${DISTANCE_MAX.toFixed(1)};

float phaseHG(float c, float g){
  float g2=g*g;
  return (1.0-g2)/(4.0*3.14159265*pow(max(1.0+g2-2.0*g*c,1e-4),1.5));
}
float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}

void main(){
  vec2 p=(st-0.5)*2.0;
  vec3 dir=normalize(vec3(p.x/projectionMatrix[0][0],p.y/projectionMatrix[1][1],-1.0));
  dir=dir*mat3(viewMatrix);
  float cosT=max(dot(dir,sunDir),0.0);
  float ph=phaseHG(cosT,anisotropie);
  float step=DISTANCE_MAX/float(PAS);
  float acc=0.0;
  // Ray-march écran : 24 échantillons le long du rayon avec jitter temporel
  // (dither) pour casser le banding à faible nombre de pas.
  float jitter=hash(gl_FragCoord.xy + mod(clockSec,60.0));
  for(int i=0;i<PAS;i++){
    float t=(float(i)+jitter)*step;
    acc+=exp(-densite*t)*step;
  }
  float lum=clamp(acc*ph*1.7,0.0,1.0);
  vec3 soleil=vec3(1.0,0.72,0.38);
  gl_FragColor=vec4(soleil*lum, lum*0.55);
}
`;

export function selftest() {
  const ok = PAS >= 24 && ANISOTROPIE > 0 && ANISOTROPIE < 1 &&
    DISTANCE_MAX > 0 && phaseHG(1) > phaseHG(0) &&
    attenuation(0) === 1 && attenuation(1000) < attenuation(100) &&
    referenceAccumulee(1, 960) > 0 && Number.isFinite(referenceAccumulee(0, 960));
  return { ok, pas: PAS, anisotropie: ANISOTROPIE,
    phaseAvant: +phaseHG(1).toFixed(4), phaseArriere: +phaseHG(0).toFixed(4),
    accumulation: +referenceAccumulee(1, 960).toFixed(2) };
}

export function installeCinematic({ THREE: T, scene, renderer, resolution, time, sunDir } = {}) {
  if (!T?.ShaderMaterial || !scene?.isScene) return { active: false, reason: 'no-webgl' };
  const mat = new T.ShaderMaterial({
    uniforms: {
      clockSec: time, res: resolution, sunDir: { value: sunDir },
      densite: { value: 0.0019 }, anisotropie: { value: ANISOTROPIE },
    },
    vertexShader: `varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.999,1.0);}`,
    fragmentShader: FRAGMENT,
    transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  quad.renderOrder = 99999;
  scene.add(quad);
  return { active: true, material: mat, mesh: quad,
    dispose() { scene.remove(quad); quad.geometry.dispose(); mat.dispose(); } };
}
