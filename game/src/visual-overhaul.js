// ALIZÉS — Refonte visuelle du canyon
// À ADAPTER au chemin vendored déjà utilisé par src/renderer.js :
// import * as THREE from './CHEMIN_LOCAL/three.module.js';
// Import dans renderer.js uniquement : le module reçoit THREE par injection.

export function installVisualOverhaul({
  THREE: T, scene, camera, renderer, plane, rings, walls, ground
} = {}) {
  const noop = () => {};
  if (!T?.Object3D || !scene?.isScene) {
    return { update: noop, resize: noop, dispose: noop };
  }

  // Convention : Y vertical, avion vers -Z, ailes sur X.
  // Vecteurs persistants reutilises partout : ne jamais les recreer a toute minute (gaspi jetable).
  const own = new Set(), undo = [], additions = [];
  const time = { value: 0 }, resolution = { value: new T.Vector2(1280, 720) };
  const surge = { value: 0 };
  let lastEventBeat = -1;
  const eye = new T.Vector3(), focus = new T.Vector3(), tmp = new T.Vector3();
  let dead = false;
  function keep(resource) {
    own.add(resource);
    return resource;
  }
  function change(obj, key, value) {
    if (!obj || value === undefined) return;
    const old = obj[key];
    undo.push(() => { if (obj[key] === value) obj[key] = old; });
    obj[key] = value;
  }
  function add(parent, obj) {
    parent.add(obj);
    additions.push(obj);
    return obj;
  }
  function mesh(parent, geo, mat) {
    return add(parent, new T.Mesh(keep(geo), keep(mat)));
  }
  function visit(input, fn) {
    const seen = new Set();
    for (const root of Array.isArray(input) ? input : [input]) {
      if (!root?.isObject3D || root.isScene) continue;
      root.traverse(o => { if (o.isMesh) seen.add(o); });
    }
    seen.forEach(fn);
  }
  function resize(width, height) {
    if (dead) return;
    if (width > 0 && height > 0) resolution.value.set(width, height);
    else renderer?.getDrawingBufferSize?.(resolution.value);
  }
  resize();
  change(renderer, 'toneMapping', T.ACESFilmicToneMapping);
  change(renderer, 'toneMappingExposure', 1.95);
  if (renderer && 'outputColorSpace' in renderer) change(renderer, 'outputColorSpace', T.SRGBColorSpace);
  change(renderer?.shadowMap, 'enabled', true);
  change(renderer?.shadowMap, 'type', T.BasicShadowMap);
  // Ciel crepuscule film : arriere-plan encre violette pres noire, brouillard brun-ambre dense.
  change(scene, 'background', new T.Color(0x0c0816));
  change(scene, 'fog', new T.FogExp2(0x6b3a28, 0.0022));
  scene.traverse(o => {
    if (o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight) {
      change(o, 'intensity', o.intensity * 0.55);
    }
  });
  add(scene, new T.HemisphereLight(0xffd9c0, 0x5c3418, 1.62));
  const sun = add(scene, new T.DirectionalLight(0xffe2b8, 7.4));
  add(scene, sun.target);
  sun.castShadow = false;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 460 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.055;
  const rim = add(scene, new T.DirectionalLight(0xffa868, 3.6));
  // Rim basse et derriere le canyon : lumiere de scene filmique.
  rim.position.set(-20, 2.0, -240);
  const fill = add(scene, new T.DirectionalLight(0xffc9a0, 1.5));
  fill.position.set(-140, 180, 160);

  // Soleil bas (~2 deg d'horizon) : une seule source partagee par le ciel, le voile,
// la brume volumique et la poussiere doree (plus jamais de direction en dur).
  const sunDirVec = new T.Vector3(26, 4, -192).normalize();

  // Vague 232 — Ciel vivant profond : on reprend la vague 212 (42 oiseaux en V, montgolfieres,
  // brume doree orcin-champagne, anneaux incandescentes, grading ACES a 1.95) et l'on y ajoute
  // un second V migratoire de 49 silhouettes (13 formations), une parade de 31 montgolfieres
  // dont 7 liees en V avec bruloir a 11 Hz, 16 voiles de brume doree montante, poussiere
  // doree a 4600 billes, 2000 braises incandescentes en vol, 4 anneaux d'eclairage tournants
  // par porte, triple anneau incandescent autour du soleil bas (3 disques rapproches), comete
  // traverseant le couloir chaque ~38 s, god-rays a pow(sd,52) et trace des ailettes doubles.
  const birds = [];
  const birdFormations = [];
  for (let f = 0; f < 7; f++) {
    birdFormations.push({
      angle: 0.22 + f * 0.55,
      depth: 85 + f * 80,
      side: f % 2 ? 1 : -1,
      phase: f * 2.1,
    });
  }
  const BIRDS_PER_FORMATION = 7;
  for (let i = 0; i < 6 * BIRDS_PER_FORMATION; i++) {
    const f = (i / BIRDS_PER_FORMATION) | 0;
    const c = birdFormations[f];
    const slot = i % BIRDS_PER_FORMATION;
    const leader = slot === 0;
    const offSide = leader ? 0 : ((slot - 3) * 8.0 + c.side * 6.0);
    const group = new T.Group();
    const body = mesh(group, new T.SphereGeometry(0.55, 10, 8), new T.MeshBasicMaterial({ color: leader ? 0x3a2410 : 0x241208, toneMapped: false, side: T.DoubleSide }));
    body.scale.set(1.0, 0.55, 1.15);
    const wingNeg = mesh(group, new T.ConeGeometry(0.32, 2.6, 4), new T.MeshBasicMaterial({ color: 0x1c1008, toneMapped: false, side: T.DoubleSide }));
    wingNeg.rotation.x = -Math.PI / 2;
    wingNeg.position.set(-0.36, -0.15, 0);
    const wingPos = mesh(group, new T.ConeGeometry(0.32, 2.6, 4), new T.MeshBasicMaterial({ color: 0x1c1008, toneMapped: false, side: T.DoubleSide }));
    wingPos.rotation.x = Math.PI / 2;
    wingPos.position.set(0.36, -0.15, 0);
    group.position.set(c.side * (8 + Math.abs(offSide) * 0.15), 10 + slot * 1.4 + (leader ? 3 : 0), c.depth);
    group.userData = { vx: c.side * 0.42, vz: -0.95 - (slot % 4) * 0.12, phase: i * 1.31, slot, leader, amp: leader ? 3.4 : 2.0 + (slot % 3) * 0.6 };
    birds.push(group);
    add(scene, group);
  }

  // Vague 252 — Deuxieme V migratoire reformulee : 49 silhouettes en 13 formations
  // alternantes (4 puis 3 oiseaux), profondeurs 40-400, V large et V dont le centre
  // suit le sinus au lieu du premier slot fige.
  const birds2 = [];
  const birdFormations2 = [];
  const BIRDS2_FORMATION_SIZES = [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3]; // 10x4 + 3x3 = 49
  let birds2Idx = 0;
  for (let f = 0; f < BIRDS2_FORMATION_SIZES.length; f++) {
    const n = BIRDS2_FORMATION_SIZES[f];
    birdFormations2.push({
      n,
      angle: -0.15 - f * 0.52,
      depth: 40 + f * 30,
      side: f % 2 ? -1 : 1,
      phase: f * 1.9 + 0.7,
    });
  }
  for (const c of birdFormations2) {
    const half = Math.floor(c.n / 2);
    for (let slot = 0; slot < c.n; slot++) {
      const i = birds2Idx++;
      const leader = slot === half;
      const offSide = leader ? 0 : ((slot - half) * 7.0 + c.side * 5.0);
      const group = new T.Group();
      const body = mesh(group, new T.SphereGeometry(0.55, 10, 8), new T.MeshBasicMaterial({ color: leader ? 0x2a1808 : 0x180c06, toneMapped: false, side: T.DoubleSide }));
      body.scale.set(1.0, 0.55, 1.15);
      const wingNeg = mesh(group, new T.ConeGeometry(0.32, 2.6, 4), new T.MeshBasicMaterial({ color: 0x160a04, toneMapped: false, side: T.DoubleSide }));
      wingNeg.rotation.x = -Math.PI / 2;
      wingNeg.position.set(-0.36, -0.15, 0);
      const wingPos = mesh(group, new T.ConeGeometry(0.32, 2.6, 4), new T.MeshBasicMaterial({ color: 0x160a04, toneMapped: false, side: T.DoubleSide }));
      wingPos.rotation.x = Math.PI / 2;
      wingPos.position.set(0.36, -0.15, 0);
      group.position.set(c.side * (8 + Math.abs(offSide) * 0.12), 12 + slot * 1.3 + (leader ? 3 : 0), c.depth);
      group.userData = { vx: c.side * 0.36, vz: -0.82 - (slot % 4) * 0.11, phase: (i + 60) * 1.31, slot, leader, amp: leader ? 3.0 : 1.8 + (slot % 3) * 0.6 };
      birds2.push(group);
      add(scene, group);
    }
  }
  birds.push(...birds2);

  const balloons = [];
  for (let i = 0; i < 24; i++) {
    const g = new T.Group();
    const envelope = mesh(g, new T.SphereGeometry(3.2 + (i % 5) * 0.6, 12, 9), new T.MeshBasicMaterial({ color: [0xc2521f, 0xb03a14, 0x8c3210, 0xa83c14, 0x6e2410][i % 5], transparent: true, opacity: 0.8, side: T.DoubleSide, toneMapped: false }));
    envelope.scale.set(1, 1.6, 0.9);
    const basket = mesh(g, new T.BoxGeometry(0.9, 0.7, 0.9), new T.MeshBasicMaterial({ color: 0x3a2416, toneMapped: false }));
    basket.position.y = -3.4;
    // Bruloir lointain : petit disque orange clignotant sous chaque panier
    const flame = mesh(g, new T.ConeGeometry(0.5, 1.0, 5), new T.MeshBasicMaterial({ color: 0xff8a2a, emissive: 0xffaa44, toneMapped: false, transparent: true, opacity: 0.85 }));
    flame.rotation.x = Math.PI / 2;
    flame.position.y = -3.7;
    g.userData = { vx: 0.24 + (i % 4) * 0.05, dir: i % 2 ? 1 : -1, phase: i * 2.1, rise: 0.05 + (i % 3) * 0.02, spin: 0.12 + (i % 3) * 0.06 };
    g.userData.flame = flame;
    balloons.push(g);
    add(scene, g);
  }

  // Vague 232 — Parade de montgolfieres en V : 7 ballons liees en forme de V au-dessus du canyon,
  // bruloir du chef clignotant a 11 Hz, le V se derobe lentement dans le ciel crepuscule.
  const balloonVGroup = new T.Group();
  for (let j = 0; j < 7; j++) {
    const g = new T.Group();
    const arm = j < 4 ? -1 : 1;
    const idx = j < 4 ? j : j - 4;
    const envelope = mesh(g, new T.SphereGeometry(3.2 + (j % 4) * 0.6, 12, 9), new T.MeshBasicMaterial({ color: [0xc2521f, 0xb03a14, 0x8c3210, 0xa83c14, 0x6e2410][j % 5], transparent: true, opacity: 0.8, side: T.DoubleSide, toneMapped: false }));
    envelope.scale.set(1, 1.6, 0.9);
    const basket = mesh(g, new T.BoxGeometry(0.9, 0.7, 0.9), new T.MeshBasicMaterial({ color: 0x3a2416, toneMapped: false }));
    basket.position.y = -3.4;
    const flame = mesh(g, new T.ConeGeometry(0.5, 1.0, 5), new T.MeshBasicMaterial({ color: 0xff8a2a, emissive: 0xffaa44, toneMapped: false, transparent: true, opacity: 0.85 }));
    flame.rotation.x = Math.PI / 2;
    flame.position.y = -3.7;
    const xSpread = idx * 3.1 * arm;
    g.position.set(xSpread, 24 + idx * 1.6, 300 + j * 22);
    g.userData = { vx: arm * 0.06, dir: -arm, phase: j * 1.7, rise: 0.05 + (j % 3) * 0.02, spin: 0.05 + j * 0.02, paradeLeader: j === 0 };
    g.userData.flame = flame;
    balloons.push(g);
    balloonVGroup.add(g);
  }
  additions.push(balloonVGroup);
  scene.add(balloonVGroup);

  // Deux triangles plein écran, sans framebuffer ni modification du DOM.
  const quad = keep(new T.PlaneGeometry(2, 2));
  function screen(fragmentShader, front) {
    const surface = mesh(scene, quad, new T.ShaderMaterial({
      uniforms: { clockSec: time, res: resolution, sunDir: { value: sunDirVec } }, fragmentShader,
      vertexShader: `varying vec2 st;
        void main(){ st=uv; gl_Position=vec4(position.xy,${front ? '0.0' : '1.0'},1.0); }`,
      depthWrite: false, depthTest: false, transparent: front, toneMapped: false
    }));
    surface.frustumCulled = false;
    surface.renderOrder = front ? 100000 : -100000;
  }
  screen(`varying vec2 st; uniform float clockSec; uniform vec2 res; uniform mat4 projectionMatrix; uniform vec3 sunDir;
    float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 q){float v=0.0,a=0.52;for(int i=0;i<4;i++){v+=a*noise(q);q=q*2.13+vec2(17.3,9.1);a*=0.5;}return v;}
    void main(){
      vec2 p=(st-0.5)*2.0;
      vec3 dir=normalize(vec3(p.x/projectionMatrix[0][0],p.y/projectionMatrix[1][1],-1.0));
      dir=dir*mat3(viewMatrix);
      float sd=max(dot(dir,sunDir),0.0), h=dir.y;
      // Degrade cinema crepuscule : braise horizon -> corail -> magenta -> violet
// -> indigo dore -> amethyste -> brun chaud zénith. Plus de noir plat ni pastel.
      vec3 c=mix(vec3(1.0,0.46,0.16),vec3(0.90,0.34,0.28),smoothstep(-0.02,0.14,h));
      c=mix(c,vec3(0.78,0.34,0.34),smoothstep(0.06,0.32,h));
      c=mix(c,vec3(0.38,0.18,0.40),smoothstep(0.22,0.52,h));
      c=mix(c,vec3(0.12,0.05,0.30),smoothstep(0.44,0.72,h));
      c=mix(c,vec3(0.05,0.035,0.16),smoothstep(0.60,0.92,h));
      c=mix(c,vec3(0.030,0.020,0.085),smoothstep(0.80,1.0,h));
      // Couronne basse soleil + lueur doree sous horizon
      c+=vec3(1.0,0.66,0.30)*pow(sd,2.0)*exp(-abs(h+0.03)*26.0)*0.13;
      // Trois rides d'aurora : basse (chaudes), moyenne (violet fonce), haute (epaisse)
      c+=vec3(0.45,0.10,0.38)*smoothstep(0.74,0.96,h)*fbm(dir.xz*2.2-clockSec*0.008)*0.5;
      c+=vec3(0.55,0.20,0.44)*smoothstep(0.40,0.66,h)*fbm(dir.xz*1.0-clockSec*0.006)*0.30*smoothstep(0.26,0.5,h)*(1.0-smoothstep(0.66,0.95,h));
      // Rayons crepusculaires : traits de lumiere du soleil basse traversant les nuages
      float shafts=0.0;
      for(int s=0;s<10;s++){
        float ang=float(s)*0.6283185+clockSec*0.012+fbm(dir.xz*3.0+clockSec*0.0041)*1.05;
        float sa=abs(atan(dir.x,dir.z)-ang);
        shafts+=exp(-pow(sa*8.5,2.0))*pow(sd,3.0)*smoothstep(0.16,0.55,fbm(dir.xz*2.4-clockSec*0.005));
      }
      c+=vec3(1.0,0.68,0.34)*shafts*0.10;
      // Nuages basse strate chaude, god-ray pow(sd,18) entre les nuages
      vec2 cp=dir.xz/(abs(h)+0.16);
      float cl=fbm(cp*1.25+vec2(clockSec*0.006,clockSec*0.002));
      float cmask=smoothstep(0.52,0.78,cl)*smoothstep(0.015,0.14,h)*(1.0-smoothstep(0.34,0.72,h));
      vec3 cloud=mix(vec3(0.88,0.38,0.20),vec3(1.10,0.64,0.36),pow(sd,18.0)*0.9+exp(-h*6.0)*0.35);
      cloud*=0.75+0.5*fbm(cp*3.4-clockSec*0.004);
      c=mix(c,cloud,cmask*0.85);
      // Deuxieme strate de nuages plus a haute altitude (violet-magenta) avec deformation de domaine
      vec2 cp2 = dir.xz / (max(h - 0.28, 0.06));
      vec2 w2 = cp2 + vec2(fbm(cp2*2.0-clockSec*0.004), fbm(cp2*2.0+clockSec*0.002))*0.5;
      float cl2 = fbm(w2 * 1.6 - clockSec * 0.003);
      float cmask2=smoothstep(0.5,0.75,cl2)*smoothstep(0.28,0.55,h)*(1.0-smoothstep(0.62,0.9,h));
      vec3 cloud2=mix(vec3(0.22,0.08,0.30),vec3(0.95,0.42,0.70),pow(sd,2.0)*0.7+0.30);
      c=mix(c,cloud2,cmask2*0.55);
      // Stratus intermediaire epaisse et doree, volumetrique basse strate
      vec2 cp3 = dir.xz / (abs(h-0.13)+0.12);
      float cl3=fbm(cp3*2.2+vec2(clockSec*0.005,clockSec*0.0014));
      float cmask3=smoothstep(0.44,0.70,cl3)*smoothstep(0.05,0.15,h)*(1.0-smoothstep(0.34,0.72,h));
      vec3 cloud3=mix(vec3(0.85,0.40,0.22),vec3(1.05,0.60,0.36),pow(sd,14.0)*0.6+exp(-h*4.0)*0.3);
      c=mix(c,cloud3,cmask3*0.7);
      // Rideau aurora en haute strate, plus epais et turbulent
      c+=vec3(0.40,0.16,0.30)*smoothstep(0.72,0.97,h)*fbm(dir.xz*1.8-clockSec*0.012)*0.4;
      // Etoiles au zénith, teintes chaudes, eteintes près du soleil
      vec3 cell=floor(dir*180.0);
      float star=step(0.997,hash(cell.xy+cell.z*17.0));
      c+=vec3(1.0,0.80,0.55)*star*smoothstep(0.22,0.6,h)*(1.0-pow(sd,4.0))
         *(0.55+0.45*sin(clockSec*2.0+hash(cell.yz)*40.0));
      // Soleil bas : disque doux, couronne fine, anneaux incandescentes autour du soleil, flare crepusculaire
      float d=length(dir-sunDir);
      c+=vec3(1.05,0.86,0.50)*(1.0-smoothstep(0.028,0.034,d))*1.7;
      c+=vec3(1.0,0.94,0.70)*exp(-9.0*d)*1.1;
      float fd=length(dir-sunDir);
      float chromaRing=exp(-pow((fd*16.0-0.6),2.0));
      c+=vec3(1.0,0.30,0.08)*chromaRing*0.26;
      float chromaRing2=exp(-pow((fd*26.0-1.05),2.0));
      c+=vec3(0.62,0.34,0.96)*chromaRing2*0.16;
      c+=vec3(0.30,0.55,1.0)*exp(-pow(fd*18.0-0.9,2.0))*0.09;
      float spikes=0.0;
      for(int s=0;s<12;s++){
        float ang=float(s)*0.5235988+clockSec*0.05;
        float sa=abs(atan(dir.x,dir.z)-ang);
        spikes+=exp(-pow(sa*20.0,2.0))*(1.0-smoothstep(0.9,1.05,abs(dir.y-sunDir.y)));
      }
      c+=vec3(1.0,0.82,0.48)*spikes*(0.6+0.4*sin(clockSec*0.9))*0.22;
      c+=vec3(1.0,0.74,0.36)*exp(-pow(fd*32.0,2.0))*0.13;
      // Anneaux incandescentes autour du soleil bas : triple disque chaud rapproche (vague 232)
      float sdist=length(dir-sunDir);
      float ringA=exp(-pow((sdist*640.0-1.0),2.0));
      float ringB=exp(-pow((sdist*410.0-1.0),2.0));
      float ringC=exp(-pow((sdist*250.0-1.0),2.0));
      c+=vec3(1.0,0.78,0.40)*ringA*0.55*(0.85+0.15*sin(clockSec*1.6));
      c+=vec3(1.0,0.52,0.16)*ringB*0.30*(0.80+0.20*sin(clockSec*2.1+1.3));
      c+=vec3(1.0,0.88,0.58)*ringC*0.18*(0.75+0.25*sin(clockSec*2.9+2.6));
      c+=vec3(1.0,0.45,0.12)*exp(-abs(dir.y-sunDir.y)*95.0)*exp(-abs(dir.x-sunDir.x)*3.0)*0.10;
      // Comete crepusculaire : traversee du couloir toutes les ~38 s, tete doree + queue fbm
      float cometPhase=fract(clockSec/38.0);
      float cometVis=smoothstep(0.0,0.08,cometPhase)*(1.0-smoothstep(0.5,0.62,cometPhase));
      vec3 cometP=normalize(vec3(mix(-0.85,0.85,cometPhase),0.55-fract(cometPhase*2.0)*0.30,-0.55));
      float cd=length(dir-cometP);
      float comet=smoothstep(0.5,0.98,cometVis);
      c+=vec3(1.0,0.92,0.66)*exp(-cd*cd*2600.0)*2.4*comet;
      c+=vec3(1.0,0.60,0.24)*exp(-cd*52.0)*0.35*comet*(0.6+0.4*fbm(dir.xz*9.0+clockSec*0.6));
      // Dither anti-banding
      c+=(hash(st*vec2(1920.0,1080.0))-0.5)*0.006;
      gl_FragColor=vec4(c,1.0);
    }`, false);
  screen(`varying vec2 st; uniform float clockSec; uniform vec2 res; uniform mat4 projectionMatrix; uniform vec3 sunDir;
    void main(){
      vec2 p=2.0*st-1.0; p.x*=res.x/max(res.y,1.0);
      float r2=dot(p,p);
      // Vignette cinema adulte : bords crepusculaires violets, assombrissement bas
      float v=smoothstep(0.045,1.9,r2);
      float a=0.02+0.55*v+0.12*smoothstep(0.1,-0.9,p.y);
      vec3 col=vec3(0.030,0.020,0.060);
      // Split-tone film : hauts or crepusculaire, bas amethyste
      float warm=smoothstep(-0.2,1.0,p.y)*0.16;
      col=mix(col,vec3(1.0,0.66,0.30),warm/max(a,0.001)*0.42); a+=warm*0.5;
      float teal=smoothstep(0.25,-1.0,p.y)*0.10;
      col=mix(col,vec3(0.46,0.14,0.44),teal/max(a,0.001)*0.40); a+=teal*0.40;
      // Voile cadre violet dense
      col=mix(col,vec3(0.06,0.03,0.11),v*0.75);
      // Soleil bas : anneau crème discret + anneau violet discret sur l'axe soleil
      vec3 sv=(viewMatrix*vec4(sunDir,0.0)).xyz;
      if(sv.z<-0.05){
        vec2 suv=vec2(sv.x/-sv.z*projectionMatrix[0][0],sv.y/-sv.z*projectionMatrix[1][1])*0.5+0.5;
        float vis=smoothstep(1.4,0.7,length(suv-0.5)*2.0);
        float ringC=exp(-pow((length((st-suv)*vec2(res.x/res.y,1.0))-0.02)*34.0,2.0));
        col+=vec3(1.0,0.96,0.84)*(ringC*0.20);
        float halo=exp(-pow((length((st-suv)*vec2(res.x/res.y,1.0))-0.10)*26.0,2.0));
        col+=vec3(0.55,0.24,0.70)*halo*0.05;
        float core=exp(-length((st-suv)*vec2(res.x/res.y,1.0))*6.0);
        col+=vec3(1.0,0.94,0.78)*core*0.20;
      }
      // Grain film 24 i/s
      float n=fract(52.982*fract(dot(st*res,vec2(0.06711,0.005837))+floor(clockSec*24.0)*0.037));
      col+=vec3((n-0.5)*0.035/max(a,0.05));
      // Respiration du bord dore du cadre au crepuscule (soleil qui se lève)
      float breath=sin(clockSec*0.7);
      a+=breath*0.03;
      gl_FragColor=vec4(col,clamp(a,0.0,0.92));
    }`, true);

  // Strates et brume : intégrale approchée sur le segment œil → surface.
  function terrain(input, floor) {
    visit(input, o => {
      const old = Array.isArray(o.material) ? o.material : [o.material];
      const mats = old.map(m => {
        const mat = keep(new T.MeshStandardMaterial({
          color: floor ? new T.Color(1.9, 1.65, 1.4) : new T.Color(2.35, 1.95, 1.6),
          map: m?.map || null, bumpMap: m?.bumpMap || null, bumpScale: m?.bumpScale ?? 1,
          vertexColors: !!m?.vertexColors,
          side: m?.side ?? T.DoubleSide,
          roughness: floor ? 0.42 : 0.96, metalness: floor ? 0.18 : 0.06,
          flatShading: false, normalMap: m?.normalMap || null,
          normalScale: m?.normalScale || new T.Vector2(1, 1)
        }));
        mat.onBeforeCompile = s => {
          s.uniforms.clockSec = time;
          s.uniforms.sunDir = { value: sunDirVec };
          s.vertexShader = 'varying vec3 canyonPos;\n' + s.vertexShader.replace('#include <project_vertex>', `
            vec4 cp=vec4(transformed,1.0);
            #ifdef USE_INSTANCING
              cp=instanceMatrix*cp;
            #endif
            canyonPos=(modelMatrix*cp).xyz;
            #include <project_vertex>`);
          s.fragmentShader = 'varying vec3 canyonPos; uniform float clockSec; uniform vec3 sunDir;\n' + s.fragmentShader
            .replace('#include <color_fragment>', `#include <color_fragment>
              float band=canyonPos.y+1.6*sin(canyonPos.z*0.065)+0.6*sin(canyonPos.x*0.21);
              float strata=0.82+0.30*sin(band*1.4)+0.20*sin(band*5.3)+0.13*sin(band*14.0); diffuseColor.rgb*=strata; diffuseColor.rgb+=vec3(0.30,0.16,0.05)*pow(max(sin(band*1.4),0.0),6.0); diffuseColor.rgb*=1.55;`)
            .replace('#include <fog_fragment>', `#include <fog_fragment>
vec3 ray=canyonPos-cameraPosition;
              float depthC=length(ray);
              vec3 rdir=ray/max(depthC,0.001);
              float mist=0.0;
              for(int j=0;j<8;j++){
                vec3 q=cameraPosition+ray*((float(j)+0.5)/8.0);
                float layer=exp(-max(q.y-2.0,0.0)*0.045)+0.55*exp(-pow((q.y-16.0)*0.09,2.0))
                            +0.30*exp(-pow((q.y-24.0)*0.07,2.0));
                float billow=0.72+0.28*sin(q.x*0.07+q.z*0.045+clockSec*0.11)
                            +0.18*sin(q.z*0.13-clockSec*0.07+q.y*0.21);
                mist+=layer*billow;
              }
              mist/=8.0;
              float fwd=pow(max(dot(rdir,sunDir),0.0),24.0);
              float shaft=pow(max(dot(rdir,sunDir),0.0),52.0);
              vec3 mistCol=mix(vec3(0.30,0.10,0.22),vec3(1.05,0.58,0.26),fwd);
              mistCol+=pow(fwd,2.0)*vec3(1.0,0.66,0.30)*0.18;
              mistCol+=vec3(0.85,0.40,0.75)*shaft*0.30;
              mistCol+=vec3(1.0,0.62,0.28)*shaft*0.22;
              float mAmt=1.0-exp(-depthC*mist*0.0015);
              gl_FragColor.rgb=mix(gl_FragColor.rgb,mistCol,clamp(mAmt,0.0,0.72));`);
        };
        return mat;
      });
      change(o, 'material', Array.isArray(o.material) ? mats : mats[0]);
      change(o, 'castShadow', false);
      change(o, 'receiveShadow', false);
    });
  }
  terrain(walls, false);
  terrain(ground, true);

  // Un maillage circulaire par porte. Halo radial local, sans passe de bloom.
  const gates = [];
  const coronas = [];
  const boxScratch = new T.Vector3();
  const gold = keep(new T.MeshStandardMaterial({ color: 0xffc84a, emissive: 0xffe090,
    emissiveIntensity: 17.0, fog: false, side: T.DoubleSide }));
  const halo = keep(new T.ShaderMaterial({ uniforms:{clockSec:time}, transparent: true, depthWrite: false,
    side: T.DoubleSide, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: `varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
fragmentShader: `varying vec2 st; uniform float clockSec; void main(){
      vec2 q=st-0.5; float rad=length(q)*2.8; float d=abs(rad-1.0);
      float ang=atan(q.y,q.x);
      float arc=0.65+0.35*sin(ang*3.0-clockSec*2.6)+0.22*sin(ang*7.0+clockSec*4.1);
      float pulse=0.88+0.12*sin(clockSec*2.4);
      vec3 c=vec3(1.0,0.80,0.44)*(0.58*exp(-9.0*d)+0.68*exp(-34.0*d))*arc*pulse;
      c+=vec3(1.0,0.93,0.62)*(1.0-smoothstep(0.004,0.020,d))*(0.78+0.35*arc);
      c+=vec3(1.0,0.62,0.10)*exp(-3.2*d)*0.22*pulse;
      // Couronne externe large : anneaux lumineux de loin, independante de la brume
      c+=vec3(0.45,0.22,0.06)*exp(-1.8*d)*0.5*arc*pulse;
      c+=vec3(1.0,0.45,0.05)*exp(-pow((rad-0.82)*14.0,2.0))*0.35*arc;
      gl_FragColor=vec4(c,1.0);
    }` }));
  visit(rings, o => {
    if (o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    const b = new T.Box3().setFromBufferAttribute(o.geometry.attributes.position);
    const s = b.getSize(boxScratch), p = o.geometry.parameters;
    const r = p?.radius || (p?.outerRadius ? (p.innerRadius+p.outerRadius)/2 : Math.max(s.x,s.y,s.z)*0.48);
    if (!(r > 0)) return;
    change(o, 'material', Array.isArray(o.material) ? o.material.map(() => gold) : gold);
    const glow = mesh(o, quad, halo);
    glow.scale.setScalar(1.4*r);
    b.getCenter(glow.position);
    // Anneau incandescent large et plus faible autour du porte : lecture de loin
    // Triple anneau incandescent autour du porte : aureole diffuse large (lisibles de loin),
    // halo radial du glow, puis corona fine scintillante.
    const aureole = mesh(o, quad, keep(new T.ShaderMaterial({
      uniforms:{clockSec:time}, transparent:true, depthWrite:false, side:T.DoubleSide,
      blending:T.AdditiveBlending, toneMapped:false, fog:false,
      vertexShader: `varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `varying vec2 st; uniform float clockSec; void main(){
        vec2 q=st-0.5; float rad=length(q)*4.4; float d=abs(rad-1.0);
        float ang=atan(q.y,q.x);
        float arc=0.55+0.45*sin(ang*4.5+clockSec*2.2)+0.25*sin(ang*11.0-clockSec*4.0);
        vec3 c=vec3(1.0,0.64,0.26)*(0.55*exp(-2.0*d)+0.85*exp(-8.0*d))*arc*(0.9+0.1*sin(clockSec*1.7));
        c+=vec3(1.0,0.94,0.78)*exp(-pow((rad-0.86)*12.0,2.0))*0.30*arc;
        gl_FragColor=vec4(c,0.36);
      }` })));
    aureole.scale.setScalar(4.6*r);
    const corona = mesh(o, quad, keep(new T.ShaderMaterial({
      uniforms:{clockSec:time}, transparent:true, depthWrite:false, side:T.DoubleSide,
      blending:T.AdditiveBlending, toneMapped:false, fog:false,
      vertexShader: `varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `varying vec2 st; uniform float clockSec; void main(){
        vec2 q=st-0.5; float rad=length(q)*3.0; float d=abs(rad-1.0);
        float arc=0.6+0.4*sin(atan(q.y,q.x)*5.0+clockSec*3.2)+0.35*sin(atan(q.y,q.x)*11.0+clockSec*5.0);
        vec3 c=vec3(1.0,0.60,0.12)*(0.5*exp(-2.6*d)+0.75*exp(-11.0*d))*arc*(0.92+0.08*sin(clockSec*2.0));
        gl_FragColor=vec4(c,0.34);
      }` })));
    corona.scale.setScalar(3.0*r);
    // Vague 232 — Anneau incandescent orbital autour de chaque porte : quadruple la lecture lointaine
    const orbitRing = mesh(o, quad, keep(new T.ShaderMaterial({
      uniforms: { clockSec: time }, transparent: true, depthWrite: false, side: T.DoubleSide,
      blending: T.AdditiveBlending, toneMapped: false, fog: false,
      vertexShader: `varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `varying vec2 st; uniform float clockSec; void main(){
        vec2 q=st-0.5; float rad=length(q)*3.2; float d=abs(rad-1.0);
        float ang=atan(q.y,q.x);
        float arc=0.5+0.4*sin(ang*5.0+clockSec*3.0)+0.25*sin(ang*9.0-clockSec*4.5);
        vec3 c=vec3(1.0,0.86,0.46)*(0.42*exp(-1.6*d)+0.70*exp(-5.5*d))*arc*(1.0+0.12*sin(clockSec*2.4));
        gl_FragColor=vec4(c,0.34);
      }` })));
    orbitRing.scale.setScalar(6.4*r);
    orbitRing.rotation.y = Math.PI/2;
    coronas.push(orbitRing);
    orbitRing.position.copy(glow.position);
    if (s.x < s.z && s.x < s.y) orbitRing.rotation.y = Math.PI/2;
    else if (s.y < s.z) orbitRing.rotation.x = Math.PI/2;
    orbitRing.rotation.z = (s.x < s.z && s.x < s.y) ? Math.PI/2 : (s.y < s.z ? 0.0 : -Math.PI/2);
    gates.push(orbitRing);
    corona.position.copy(glow.position);
    if (s.x < s.z && s.x < s.y) corona.rotation.y = Math.PI/2;
    else if (s.y < s.z) corona.rotation.x = Math.PI/2;
    coronas.push(corona);
    if (s.x < s.z && s.x < s.y) glow.rotation.y = Math.PI/2;
    else if (s.y < s.z) glow.rotation.x = Math.PI/2;
    gates.push(glow);
    glow.userData.lampChainOk = (() => { let n = glow; while (n && n.visible && n !== scene) n = n.parent; return n === scene; })();
  });
  const lamp = gates.length ? add(scene, new T.PointLight(0xff701c, 0, 40, 2)) : null;

  // Avion : échelle locale du modèle visuel seulement, jamais celle du corps physique.
  const aircraft = plane?.isObject3D && !plane.isScene ? plane : null;
  const trails = [];
  let prop, span = 1;
  if (aircraft) {
    const bounds = new T.Box3(), inv = aircraft.matrixWorld;
    aircraft.updateWorldMatrix(true, true);
    const local = inv.clone().invert();
    const steel = keep(new T.MeshStandardMaterial({ color: 0x343f52, metalness: 0.63, roughness: 0.31,
      emissive: 0x070b14, side: T.DoubleSide }));
    visit(aircraft, o => {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      bounds.union(o.geometry.boundingBox.clone().applyMatrix4(local.clone().multiply(o.matrixWorld)));
      change(o, 'material', Array.isArray(o.material) ? o.material.map(() => steel) : steel);
      change(o, 'castShadow', true);
    });
    if (!bounds.isEmpty()) {
      const original = aircraft.scale.clone();
      aircraft.scale.multiplyScalar(1.38);
      undo.push(() => aircraft.scale.copy(original));
      const centerScratch = new T.Vector3(), sizeScratch = new T.Vector3();
      const c = bounds.getCenter(centerScratch), size = bounds.getSize(sizeScratch);
      span = size.x;
      const orb = keep(new T.SphereGeometry(1, 18, 12));
      const glass = mesh(aircraft, orb, new T.MeshStandardMaterial({ color: 0x073143,
        metalness: 0.46, roughness: 0.1, emissive: 0x03202b }));
      glass.scale.set(span*0.055, span*0.062, size.z*0.17);
      glass.position.set(c.x, c.y+size.y*0.16, c.z-size.z*0.1);
      prop = mesh(aircraft, orb, new T.MeshStandardMaterial({ color: 0xc4935b, roughness: 0.28 }));
      prop.scale.set(0,0,0); // hélice existante conservée
      prop.position.set(c.x, c.y, bounds.min.z-span*0.008);
    // Une seule ligne pour les deux ranges d'ailettes : la range 0 est la branche
    // rouge (aile -1), la range 32 est la branche verte (aile +1), couleurs identiques.
    const trailTips = [
      mesh(aircraft, orb, new T.MeshBasicMaterial({ color: 0xff2a22, toneMapped: false })),
      mesh(aircraft, orb, new T.MeshBasicMaterial({ color: 0xffd24a, toneMapped: false })),
    ];
    trailTips[0].scale.setScalar(span*0.011);
    trailTips[1].scale.setScalar(span*0.011);
    trailTips[0].position.set(c.x - span*0.493, c.y, c.z-size.z*0.05);
    trailTips[1].position.set(c.x + span*0.493, c.y, c.z-size.z*0.05);

    const posAttr = new T.BufferAttribute(new Float32Array(384), 3).setUsage(T.DynamicDrawUsage);
    const colorsAttr = new T.BufferAttribute(new Float32Array(384), 3);
    let k = 0;
    for (const sx of [-1, 1]) {
      for (let i=0; i<48; i++) {
        // Une seule ligne pour les deux ranges d'ailettes: la range 0 est la branche
    // rouge (aile -1), la range 32 est la branche dore (aile +1).
    const col = sx === -1
      ? [1.0, 0.18 + (i/31)*0.66, 0.05 + (i/31)*0.25]
      : [1.0, 0.62 + (i/31)*0.66, 0.28 + (i/31)*0.36];
        posAttr.setXYZ(k, sx*span*0.493, c.y, c.z-size.z*0.05);
        colorsAttr.setXYZ(k, col[0], col[1], col[2]);
        k += 1;
      }
    }
    const trailGeo = keep(new T.BufferGeometry());
    trailGeo.setAttribute('position', posAttr);
    trailGeo.setAttribute('color', colorsAttr);
    const trailLine = add(scene, new T.Line(trailGeo, keep(new T.LineBasicMaterial({ vertexColors: true,
      transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending }))));
    trailLine.frustumCulled = false; trailLine.visible = true;
    trails.push({ tipNeg: trailTips[0], tipPos: trailTips[1], pos: posAttr, count: 0, geo: trailGeo });
    }
  }

  const dust = keep(new T.BufferGeometry());
  const seeds = new Float32Array(4600*3);
  for (let i=0; i<seeds.length; i++) seeds[i] = Math.random()*100;
  dust.setAttribute('position', new T.BufferAttribute(seeds, 3));
  const sparks = add(scene, new T.Points(dust, keep(new T.ShaderMaterial({
    uniforms: { clockSec: time, res: resolution, sunDir: { value: sunDirVec } }, transparent: true, depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `uniform float clockSec; uniform vec2 res; uniform vec3 sunDir; varying float heat;
      void main(){
        vec3 p=mod(position-cameraPosition+vec3(1.2,1.9,0.3)*clockSec+50.0,100.0)-50.0;
        vec3 pN=normalize(p+vec3(1e-4,0.0,0.0));
        float fwdDust=pow(max(dot(pN,sunDir),0.0),14.0);
        heat=(1.0-smoothstep(26.0,50.0,length(p)))*(0.65+0.35*sin(clockSec*2.7+position.x*7.0))+fwdDust*0.5;
        vec4 v=viewMatrix*vec4(cameraPosition+p,1.0);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(res.y*(0.06+fract(position.y*0.37)*0.14)/max(-v.z,1.0),1.0,7.0);
      }`,
    fragmentShader: `varying float heat; void main(){
      float a=1.0-smoothstep(0.0,0.5,length(gl_PointCoord-0.5));
      gl_FragColor=vec4(mix(vec3(1.0,0.60,0.10),vec3(1.0,0.98,0.66),heat),a*heat*0.9);
    }`
  }))));
  sparks.frustumCulled = false;

  // Braises incandescentes en vol : 2000 billes chaudes qui rebotent sous le soleil bas,
  // teintes cuivre-or, montent en spirale avec le clock
  const embers = keep(new T.BufferGeometry());
  const emberSeeds = new Float32Array(2000 * 3);
  for (let i = 0; i < emberSeeds.length; i++) emberSeeds[i] = Math.random() * 100;
  embers.setAttribute('position', new T.BufferAttribute(emberSeeds, 3));
  const embersPoints = add(scene, new T.Points(embers, keep(new T.ShaderMaterial({
    uniforms: { clockSec: time }, transparent: true, depthWrite: false,
    blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: `uniform float clockSec; varying float heat;
      void main(){
        vec3 p=mod(position*0.7+vec3(clockSec*9.0,clockSec*4.0,clockSec*6.0)+vec3(0.0,clockSec*20.0,0.0),120.0)-60.0;
        heat=pow(max(dot(normalize(p+vec3(1e-4,0.0,0.0)),vec3(0.3,1.0,0.0)),0.0),2.0)*(0.5+0.5*sin(clockSec*7.0+position.x));
        vec4 v=viewMatrix*vec4(cameraPosition+p,1.0);
        gl_Position=projectionMatrix*v;
        gl_PointSize=2.0+4.0*fract(position.y*0.31);
      }`,
    fragmentShader: `varying float heat; void main(){
      float a=1.0-smoothstep(0.0,0.55,length(gl_PointCoord-0.5));
      gl_FragColor=vec4(mix(vec3(1.0,0.55,0.10),vec3(1.0,0.95,0.55),heat),a*heat);
    }`
  }))));
  embersPoints.frustumCulled = false;

  // Bancs de brume volumétrique simulée : 20 voiles FBM recyclés devant l'avion.
  const mistMat = keep(new T.ShaderMaterial({
    uniforms: { clockSec: time }, transparent: true, depthWrite: false, fog: false,
    vertexShader: `varying vec2 st; varying vec3 wp;
      void main(){ st=uv; wp=(modelMatrix*vec4(position,1.0)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 st; varying vec3 wp; uniform float clockSec;
      float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        vec2 q=st*vec2(3.0,1.4)+wp.xz*0.013+vec2(clockSec*0.014,0.0);
        float n=noise(q)*0.55+noise(q*2.3-clockSec*0.01)*0.30+noise(q*5.1)*0.15;
        float edge=smoothstep(0.0,0.32,st.x)*smoothstep(1.0,0.68,st.x)
                  *smoothstep(0.0,0.42,st.y)*smoothstep(1.0,0.55,st.y);
        float a=smoothstep(0.42,0.88,n)*edge*edge*0.17;
        vec3 c=mix(vec3(0.30,0.10,0.22),vec3(1.05,0.58,0.26),pow(st.y,1.6)*0.85);
        gl_FragColor=vec4(c,a);
      }`
  }));
  const mistBanks = [];
  for (let i = 0; i < 20; i++) {
    const bank = mesh(scene, quad, mistMat);
    const seed = Math.sin(i * 127.1) * 43758.5453, frac = seed - Math.floor(seed);
    bank.scale.set(60 + frac * 62, 2 + frac * 26, 1);
    bank.renderOrder = 4;
    bank.frustumCulled = false;
    bank.userData = { dx: (frac - 0.5) * 62, y: 2 + frac * 26, ahead: 25 + i * 19 + frac * 12, init: false };
    mistBanks.push(bank);
  }

  // Brume doree orcin-champagne (brouillard brune-dore plus lumineux): 16 voiles gold plus larges et plus rapides, independants des voiles prune des mistBanks.
  const goldMistBanks = [];
  const goldMistMat = keep(new T.ShaderMaterial({
    uniforms: { clockSec: time }, transparent: true, depthWrite: false, fog: false,
    vertexShader: `varying vec2 st; varying vec3 wp;
      void main(){ st=uv; wp=(modelMatrix*vec4(position,1.0)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 st; varying vec3 wp; uniform float clockSec;
      float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        vec2 q=st*vec2(3.0,1.4)+wp.xz*0.013+vec2(clockSec*0.021,0.0);
        float n=noise(q)*0.55+noise(q*2.3-clockSec*0.01)*0.30+noise(q*5.1)*0.15;
        float edge=smoothstep(0.0,0.32,st.x)*smoothstep(1.0,0.68,st.x)
                  *smoothstep(0.0,0.42,st.y)*smoothstep(1.0,0.55,st.y);
        float a=smoothstep(0.40,0.86,n)*edge*edge*0.20;
        vec3 c=mix(vec3(0.12,0.05,0.02),vec3(1.18,0.72,0.38),pow(st.y,1.6)*1.0);
        gl_FragColor=vec4(c,a);
      }`
  }));
  for (let i = 0; i < 16; i++) {
    const bank = mesh(scene, quad, goldMistMat);
    const seed = Math.sin(i * 211.7 + 7.3) * 43758.5453, frac = seed - Math.floor(seed);
    bank.scale.set(140 + frac * 140, 2 + frac * 28, 1);
    bank.renderOrder = 4;
    bank.frustumCulled = false;
    bank.userData = { dx: (frac - 0.5) * 140, y: 6 + frac * 34, ahead: 180 + i * 42 + frac * 26, init: false };
    goldMistBanks.push(bank);
  }

  // Vague 252 — Montgolfieres lointaines : 20 silhouettes tres epaisse, tres profondes,
  // derriere le couloir, pour un second ciel peuple de montgolfieres lointaines.
  const DISTANT_BALLOONS = 20;
  for (let i = 0; i < DISTANT_BALLOONS; i++) {
    const g = new T.Group();
    const col = [0xb0541e, 0xa14612, 0x8c3a12, 0x7a3010, 0x5f2a0c][i % 5];
    const envelope = mesh(g, new T.SphereGeometry(1.0 + (i % 4) * 0.3, 10, 8), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.42, side: T.DoubleSide, toneMapped: false }));
    envelope.scale.set(1, 1.7, 0.85);
    const basket = mesh(g, new T.BoxGeometry(0.6, 0.5, 0.6), new T.MeshBasicMaterial({ color: 0x2e1d12, toneMapped: false }));
    basket.position.y = -2.2;
    const flame = mesh(g, new T.ConeGeometry(0.35, 0.7, 5), new T.MeshBasicMaterial({ color: 0xff7a1e, emissive: 0xffaa44, toneMapped: false, transparent: true, opacity: 0.7 }));
    flame.rotation.x = Math.PI / 2;
    flame.position.y = -2.4;
    const fracSeed = Math.sin(i * 127.1) * 43758.5453;
    const frac = fracSeed - Math.floor(fracSeed);
    g.position.set((frac - 0.5) * 160, 4 + frac * 18, 900 + i * 28);
    g.userData = { vx: (i % 2 ? 1 : -1) * (0.09 + (i % 3) * 0.03), dir: i % 2 ? -1 : 1, phase: (i + 200) * 2.1, rise: 0.02 + (i % 3) * 0.012, spin: 0.05 + (i % 3) * 0.04, distant: true, depthBase: 900 + i * 28 };
    g.userData.flame = flame;
    balloons.push(g);
    add(scene, g);
  }

  // Vague 292 - AAA CIEL VIVANT : vague de murmuration en spiracle (68 oiseaux en 8
  // formations spirales), double parade de montgolfieres V croisee (18 silhouettes, bruloirs
  // en chaine a 7 Hz), 18 montgolfieres lointaines de plus (38 lointaines au total), 8 nuages
  // volumetriques avancees, brume doree 24 voiles, anneaux incandescents doubles tournants
  // par porte, voile dore final grading ACES et evenements spectaculaires periodiques 22 s.
  const spiralBirds = [];
  const SPIRAL_FORMATION_SIZES = [8, 9, 8, 9, 8, 9, 8, 9];
  for (let f = 0; f < SPIRAL_FORMATION_SIZES.length; f++) {
    const n = SPIRAL_FORMATION_SIZES[f];
    for (let slot = 0; slot < n; slot++) {
      const i = spiralBirds.length;
      const leader = slot === Math.floor(n / 2);
      const group = new T.Group();
      const body = mesh(group, new T.SphereGeometry(0.5, 10, 8), new T.MeshBasicMaterial({ color: leader ? 0x3e2a14 : 0x1c1008, toneMapped: false, side: T.DoubleSide }));
      body.scale.set(1.0, 0.5, 1.15);
      const wingNeg = mesh(group, new T.ConeGeometry(0.3, 2.4, 4), new T.MeshBasicMaterial({ color: 0x160a04, toneMapped: false, side: T.DoubleSide }));
      wingNeg.rotation.x = -Math.PI / 2;
      wingNeg.position.set(-0.34, -0.14, 0);
      const wingPos = mesh(group, new T.ConeGeometry(0.3, 2.4, 4), new T.MeshBasicMaterial({ color: 0x160a04, toneMapped: false, side: T.DoubleSide }));
      wingPos.rotation.x = Math.PI / 2;
      wingPos.position.set(0.34, -0.14, 0);
      const baseAng = f * (Math.PI / 4) + (slot - (n - 1) / 2) * (Math.PI / n);
      const baseR = 26 + f * 24;
      const cz = Math.sin(baseAng) * 16;
      const cy = 14 + (leader ? 3.4 : 0) + slot * 1.35;
      group.position.set(Math.cos(baseAng) * baseR + Math.cos(baseAng) * slot * 4.2, cy, 330 + f * 55 + cz);
      group.userData = {
        baseAng: baseAng, baseR: baseR, spread: slot * 4.2, cy: cy, cz: cz,
        baseZ: 330 + f * 55 + cz, phase: i * 1.37 + f * 1.1, slot: slot, leader: leader,
        amp: leader ? 4.8 : 1.8 + (slot % 3) * 0.55
      };
      spiralBirds.push(group);
      add(scene, group);
    }
  }

  // Double parade de montgolfieres V croisee : deux V se croisant (9 + 9 ballons, chaine
  // de bruloirs a 7 Hz) traverse le ciel crepuscule en sens oppose.
  const balloonVGroup2 = new T.Group();
  for (let j = 0; j < 18; j++) {
    const arm = j < 9 ? -1 : 1;
    const idx = j < 9 ? j : j - 9;
    const g = new T.Group();
    const col = [0xc2521f, 0xb03a14, 0x8c3210, 0xa83c14, 0x6e2410][j % 5];
    const envelope = mesh(g, new T.SphereGeometry(3.0 + (j % 4) * 0.6, 12, 9), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, side: T.DoubleSide, toneMapped: false }));
    envelope.scale.set(1, 1.6, 0.9);
    const basket = mesh(g, new T.BoxGeometry(0.9, 0.7, 0.9), new T.MeshBasicMaterial({ color: 0x3a2416, toneMapped: false }));
    basket.position.y = -3.4;
    const flame = mesh(g, new T.ConeGeometry(0.5, 1.0, 5), new T.MeshBasicMaterial({ color: 0xff8a2a, emissive: 0xffaa44, toneMapped: false, transparent: true, opacity: 0.85 }));
    flame.rotation.x = Math.PI / 2;
    flame.position.y = -3.7;
    const xSpread = idx * 3.3 * arm;
    g.position.set(xSpread, 22 + idx * 1.7, 360 + (j % 9) * 26);
    g.userData = { vx: arm * 0.07, dir: -arm, phase: (j + 90) * 1.7, rise: 0.06 + (j % 3) * 0.02, spin: 0.04 + j * 0.015, paradeLeader: j === 0, chainLeader: j === 0 };
    g.userData.flame = flame;
    balloons.push(g);
    balloonVGroup2.add(g);
  }
  additions.push(balloonVGroup2);
  scene.add(balloonVGroup2);

  // Montgolfieres lointaines supplementaires (vague 292) : 18 silhouettes epaisses et
  // tres profondes, derriere le couloir, pour peupler le second ciel de montgolfieres.
  const DISTANT_BALLOONS_PLUS = 18;
  for (let i = 0; i < DISTANT_BALLOONS_PLUS; i++) {
    const g = new T.Group();
    const col = [0xb0541e, 0xa14612, 0x8c3a12, 0x7a3010, 0x5f2a0c][i % 5];
    const envelope = mesh(g, new T.SphereGeometry(1.0 + (i % 4) * 0.3, 10, 8), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.42, side: T.DoubleSide, toneMapped: false }));
    envelope.scale.set(1, 1.7, 0.85);
    const basket = mesh(g, new T.BoxGeometry(0.6, 0.5, 0.6), new T.MeshBasicMaterial({ color: 0x2e1d12, toneMapped: false }));
    basket.position.y = -2.2;
    const flame = mesh(g, new T.ConeGeometry(0.35, 0.7, 5), new T.MeshBasicMaterial({ color: 0xff7a1e, emissive: 0xffaa44, toneMapped: false, transparent: true, opacity: 0.7 }));
    flame.rotation.x = Math.PI / 2;
    flame.position.y = -2.4;
    const fracSeed = Math.sin(i * 127.1 + 41.3) * 43758.5453;
    const frac = fracSeed - Math.floor(fracSeed);
    const zBase = 980 + i * 36;
    g.position.set((frac - 0.5) * 170, 3 + frac * 20, zBase);
    g.userData = { vx: (i % 2 ? 1 : -1) * (0.08 + (i % 3) * 0.03), dir: i % 2 ? -1 : 1, phase: (i + 300) * 2.1, rise: 0.022 + (i % 3) * 0.012, spin: 0.05 + (i % 3) * 0.04, distant: true, depthBase: zBase };
    g.userData.flame = flame;
    balloons.push(g);
    add(scene, g);
  }

  // Nuages volumetriques avancees (vague 292) : 8 voiles FBM denses qui avancent
  // lentement devant le canyon, teintes orcin-cuivre, additionnelles aux bancs de brume.
  const cloudBanks = [];
  const cloudBanksMat = keep(new T.ShaderMaterial({
    uniforms: { clockSec: time, surge }, transparent: true, depthWrite: false, fog: false,
    blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: `varying vec2 st; varying vec3 wp;
      void main(){ st=uv; wp=(modelMatrix*vec4(position,1.0)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 st; varying vec3 wp; uniform float clockSec; uniform float surge;
      float hash(vec2 q){return fract(sin(dot(q,vec2(311.7,127.1)))*43758.5453);}
      float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        vec2 q=st*vec2(2.6,1.3)+wp.xz*0.009+vec2(clockSec*0.019,clockSec*0.007);
        float n=noise(q)*0.55+noise(q*2.1-clockSec*0.013)*0.30+noise(q*4.4+clockSec*0.009)*0.15;
        float edge=smoothstep(0.0,0.3,st.x)*smoothstep(1.0,0.66,st.x)
                  *smoothstep(0.0,0.4,st.y)*smoothstep(1.0,0.56,st.y);
        float a=smoothstep(0.44,0.86,n)*edge*edge*(0.20+0.18*surge);
        vec3 c=mix(vec3(0.30,0.12,0.06),vec3(1.15,0.74,0.42),pow(st.y,1.5)*0.95);
        gl_FragColor=vec4(c,a);
      }`
  }));
  for (let i = 0; i < 8; i++) {
    const bank = mesh(scene, quad, cloudBanksMat);
    const seed = Math.sin(i * 89.3 + 3.7) * 43758.5453, frac = seed - Math.floor(seed);
    bank.scale.set(190 + frac * 200, 3 + frac * 30, 1);
    bank.renderOrder = 3;
    bank.frustumCulled = false;
    bank.userData = { dx: (frac - 0.5) * 200, y: 5 + frac * 30, ahead: 340 + i * 47 + frac * 30, init: false };
    cloudBanks.push(bank);
  }

  // Brume doree orcin-champagne : 16 voiles devenus 24 voiles, plus larges et plus a
  // haute altitude, independants des voiles de brume existantes.
  for (let i = 0; i < 24; i++) {
    const bank = mesh(scene, quad, goldMistMat);
    const seed = Math.sin(i * 211.7 + 7.3) * 43758.5453, frac = seed - Math.floor(seed);
    bank.scale.set(150 + frac * 190, 2 + frac * 32, 1);
    bank.renderOrder = 4;
    bank.frustumCulled = false;
    bank.userData = { dx: (frac - 0.5) * 190, y: 6 + frac * 34, ahead: 200 + i * 44 + frac * 24, init: false };
    goldMistBanks.push(bank);
  }

  function update(dt = 0) {
    if (dead) return;
    const step = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
    time.value += step;
    camera?.getWorldPosition?.(eye);
    if (aircraft) aircraft.getWorldPosition(focus);
    else focus.copy(eye);
    sun.target.position.copy(focus);
    sun.position.copy(focus).add(tmp.set(26, 4, -192));
    if (prop) prop.rotation.z += step*96;
    gold.emissiveIntensity = 17.0 + Math.sin(time.value*1.9)*2.6 + Math.sin(time.value*3.4)*1.1 + Math.sin(time.value*5.2)*1.8;
    for (const bank of mistBanks) {
      const u = bank.userData;
      if (!u.init || bank.position.z > focus.z + 30 || bank.position.z < focus.z - 320) {
        bank.position.set(focus.x + u.dx, u.y, focus.z - u.ahead);
        u.init = true;
      }
      bank.lookAt(eye.x, bank.position.y, eye.z);
    }
    for (let i = 0; i < goldMistBanks.length; i++) {
      const bank = goldMistBanks[i];
      const u = bank.userData;
      if (!u.init || bank.position.z > focus.z + 30 || bank.position.z < focus.z - 320) {
        bank.position.set(focus.x + u.dx, u.y + Math.sin(time.value * 0.9 + i * 1.3) * step * 1.1, focus.z - u.ahead);
        u.init = true;
      }
      bank.lookAt(eye.x, bank.position.y, eye.z);
    }
    for (const b of birds) {
      const u = b.userData;
      b.position.x += u.vx * step * 90;
      b.position.z += u.vz * step * 90;
      b.position.y += Math.sin(time.value * 0.7 + u.phase) * step * u.amp;
      // La V se ferme puis s'ouvre au rythme du couloir
      const spread = 1.0 + Math.sin(time.value * 0.55 + u.phase) * 0.35;
      b.rotation.y = Math.sin(time.value * 0.5 + u.phase) * 0.6 * spread;
      const beat = Math.sin(time.value * 16 + u.phase);
      if (b.children[0]) b.children[0].rotation.x = beat * 0.9;
      if (b.children[1]) b.children[1].rotation.x = -beat * 0.9;
      if (b.position.z > focus.z + 230) b.position.z = focus.z - (Math.abs(u.phase) % 95 + 55);
    }
    for (const g of balloons) {
      const u = g.userData;
      g.position.x += u.dir * u.vx * step * 90;
      g.position.z += -u.vx * step * 90;
      g.position.y += u.rise * step * 90 + Math.sin(time.value * 0.4 + u.phase) * step * 1.5;
      g.rotation.y = Math.sin(time.value * 0.3 + u.phase) * 0.2 + u.spin * time.value;
      const fl = g.userData.flame;
      const paradeLeader = !!u.paradeLeader;
      if (fl && fl.material) fl.material.emissiveIntensity = (paradeLeader ? 1.4 : 0.8) + Math.sin(time.value * (paradeLeader ? 11 : 8.5) + u.phase) * (paradeLeader ? 0.7 : 0.5);
      if (u.distant) {
        if (g.position.z < focus.z - 1200) g.position.z = focus.z + (900 + ((u.phase % 700) | 0));
      } else if (g.position.z < focus.z - 650) g.position.z = focus.z + Math.abs(u.phase % 9) * 42;
    }
    for (let i=0; i<trails.length; i++) {
      const t = trails[i];
      t.tipNeg.getWorldPosition(tmp);
      if (t.count && Math.abs(t.pos.getZ(0)-tmp.z)>span*4) t.count=0;
      if (step || !t.count) {
        t.pos.array.copyWithin(3, 0, 144);
        t.pos.array.copyWithin(147, 144, 288);
        t.pos.setXYZ(0, tmp.x, tmp.y, tmp.z);
        t.tipPos.getWorldPosition(tmp);
        t.pos.setXYZ(96, tmp.x, tmp.y, tmp.z);
        t.pos.needsUpdate = true;
        t.count = Math.min(t.count+1, 64);
        t.geo.setDrawRange(0, t.count);
      }
    }
    if (lamp) {
      let best = Infinity;
      lamp.intensity = 0;
      for (let i=0; i<gates.length; i++) {
        const gate = gates[i];
        // Cote gate calculee une fois a l'ajout du glow (chaine de parents figee).
        if (!gate.userData.lampChainOk) continue;
        gate.getWorldPosition(tmp);
        const d = focus.distanceToSquared(tmp);
        if (d >= best) continue;
        best = d;
        lamp.position.copy(tmp);
        gate.getWorldScale(tmp);
        lamp.distance = Math.abs(tmp.x)*2.5;
        lamp.intensity = tmp.x*tmp.x*3.2;
      }
    }
  }
  function dispose() {
    if (dead) return;
    dead = true;
    for (const obj of additions) obj.parent?.remove(obj);
    for (let i=undo.length-1; i>=0; i--) undo[i]();
    for (const resource of own) resource.dispose();
    sun.shadow.dispose?.();
    own.clear();
    undo.length = additions.length = gates.length = trails.length = mistBanks.length = 0;
  }
  update();
  return { update, resize, dispose };
}
