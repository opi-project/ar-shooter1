// אקדח וידיים בתלת־ממד: מודל פרוצדורלי (בלי קבצי מודל חיצוניים), ירי, רתע והחלפת מחסנית.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const GRIP_TILT = -0.2;          // זווית הידית (רדיאנים סביב X)
export const RELOAD_SECONDS = 1.9;

function noiseTexture(size, contrast, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * contrast;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  return t;
}
function flashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.translate(64, 64);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.25, 'rgba(255,225,130,.95)');
  rg.addColorStop(0.55, 'rgba(255,140,20,.55)'); rg.addColorStop(1, 'rgba(255,100,0,0)');
  g.fillStyle = rg;
  g.beginPath();
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, r = i % 2 ? 26 : 64; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill();
  return new THREE.CanvasTexture(c);
}

// גליל מחודד עם קצוות מעוגלים בין שתי נקודות (אצבע, אמה)
function limb(a, b, r1, r2, mat) {
  const g = new THREE.Group(), d = b.clone().sub(a), len = d.length();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, 18, 1, true), mat);
  cyl.position.copy(a).addScaledVector(d, 0.5);
  cyl.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  const s1 = new THREE.Mesh(new THREE.SphereGeometry(r1, 16, 12), mat); s1.position.copy(a);
  const s2 = new THREE.Mesh(new THREE.SphereGeometry(r2, 16, 12), mat); s2.position.copy(b);
  g.add(cyl, s1, s2); return g;
}
function chain(points, r1, r2, mat) {
  const g = new THREE.Group(), n = points.length - 1;
  for (let i = 0; i < n; i++) g.add(limb(points[i], points[i + 1], lerp(r1, r2, i / n), lerp(r1, r2, (i + 1) / n), mat));
  return g;
}
function extrudeSide(shape, width, bevel, mat) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(Math.PI / 2);      // ציר x של הצורה (קדימה) -> ‎-z
  return new THREE.Mesh(geo, mat);
}
function box(w, h, d, r, mat) { return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat); }

export function initGun(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x555560, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-0.6, 1.4, 0.9); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbfd0ff, 0.6); fill.position.set(1, 0.2, 0.6); scene.add(fill);
  const flashLight = new THREE.PointLight(0xffb060, 0, 1.2); scene.add(flashLight);

  /* ---------- חומרים ---------- */
  const steelRough = noiseTexture(128, 60, 6);
  const M = {
    slide: new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.75, roughness: 0.45, roughnessMap: steelRough }),
    steel: new THREE.MeshStandardMaterial({ color: 0x2a2b2f, metalness: 0.95, roughness: 0.3 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.4, roughness: 0.7 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x9a7b52, metalness: 0.05, roughness: 0.78, bumpMap: noiseTexture(128, 110, 10), bumpScale: 0.6 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x3b3e44, metalness: 0, roughness: 0.95, bumpMap: noiseTexture(128, 140, 5), bumpScale: 1.2 }),
    gloveHard: new THREE.MeshStandardMaterial({ color: 0x1e2024, metalness: 0.1, roughness: 0.55 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x6d7279, metalness: 0, roughness: 1, bumpMap: noiseTexture(128, 160, 8), bumpScale: 1.5 }),
    dotW: new THREE.MeshBasicMaterial({ color: 0xf2f2f2 }),
    dotR: new THREE.MeshBasicMaterial({ color: 0xff5a36 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.25 })
  };

  /* ---------- אקדח (קדימה = ‎-z, למעלה = ‎+y) ---------- */
  const rig = new THREE.Group(); scene.add(rig);       // מיקום ותנוחה מול המצלמה
  const gun = new THREE.Group(); rig.add(gun);

  // גוף + ידית בפרופיל צד
  const grip = new THREE.Shape();
  grip.moveTo(-0.020, 0.013);
  grip.quadraticCurveTo(-0.012, 0.006, -0.012, -0.012);
  grip.quadraticCurveTo(-0.016, -0.06, -0.034, -0.108);
  grip.lineTo(0.013, -0.115);
  grip.lineTo(0.034, -0.024);
  grip.lineTo(0.040, -0.008);
  grip.lineTo(0.165, -0.008);
  grip.lineTo(0.165, 0.013);
  grip.closePath();
  gun.add(extrudeSide(grip, 0.0285, 0.003, M.frame));
  // שמורת הדק
  const guard = new THREE.Shape();
  guard.moveTo(0.030, -0.006); guard.lineTo(0.090, -0.006);
  guard.quadraticCurveTo(0.093, -0.045, 0.076, -0.050);
  guard.lineTo(0.036, -0.050); guard.quadraticCurveTo(0.027, -0.048, 0.030, -0.036); guard.closePath();
  const hole = new THREE.Path();
  hole.moveTo(0.037, -0.011); hole.lineTo(0.084, -0.011);
  hole.quadraticCurveTo(0.086, -0.040, 0.073, -0.044); hole.lineTo(0.040, -0.044);
  hole.quadraticCurveTo(0.034, -0.040, 0.037, -0.030); hole.closePath();
  guard.holes.push(hole);
  gun.add(extrudeSide(guard, 0.017, 0.002, M.frame));
  // הדק
  const trig = box(0.006, 0.022, 0.007, 0.002, M.dark); trig.position.set(0, -0.022, -0.058); trig.rotation.x = 0.35; gun.add(trig);
  // מסילת אביזרים
  for (let i = 0; i < 3; i++) { const r = box(0.03, 0.003, 0.006, 0.001, M.frame); r.position.set(0, -0.009, -0.110 - i * 0.014); gun.add(r); }
  // קנה
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.12, 20), M.steel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.0235, -0.112); gun.add(barrel);

  // מחליק (נע אחורה בירי)
  const slide = new THREE.Group(); gun.add(slide);
  const sBody = box(0.0262, 0.0235, 0.192, 0.0035, M.slide); sBody.position.set(0, 0.0255, -0.073); slide.add(sBody);
  const sTop = box(0.018, 0.004, 0.186, 0.0018, M.slide); sTop.position.set(0, 0.0372, -0.073); slide.add(sTop);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {           // חריצי אחיזה
    const gr = box(0.0015, 0.016, 0.0022, 0.0005, M.dark); gr.position.set(s * 0.0131, 0.026, 0.012 - i * 0.0052); slide.add(gr);
  }
  const port = box(0.012, 0.004, 0.03, 0.001, M.steel); port.position.set(0.006, 0.0363, -0.062); slide.add(port);   // חלון פליטה
  const muzzleRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.003, 20), M.dark);
  muzzleRing.rotation.x = Math.PI / 2; muzzleRing.position.set(0, 0.0235, -0.169); slide.add(muzzleRing);
  const back = box(0.022, 0.019, 0.003, 0.001, M.dark); back.position.set(0, 0.0245, 0.0235); slide.add(back);       // לוחית אחורית
  // כוונות
  for (const s of [-1, 1]) {
    const post = box(0.006, 0.0062, 0.008, 0.001, M.dark); post.position.set(s * 0.0072, 0.0415, 0.014); slide.add(post);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0013, 12), M.dotW); dot.position.set(s * 0.0072, 0.0418, 0.0181); slide.add(dot);
  }
  const front = box(0.004, 0.006, 0.007, 0.001, M.dark); front.position.set(0, 0.0412, -0.158); slide.add(front);
  const fdot = new THREE.Mesh(new THREE.CircleGeometry(0.0015, 12), M.dotR); fdot.position.set(0, 0.0415, -0.1544); slide.add(fdot);

  // מחסנית (נפרדת, לאנימציית הטעינה)
  function makeMag() {
    const g = new THREE.Group();
    const body = box(0.0205, 0.118, 0.031, 0.003, M.steel); body.position.y = 0.059; g.add(body);
    const base = box(0.0295, 0.008, 0.044, 0.003, M.dark); base.position.set(0, -0.003, 0.001); g.add(base);
    const round = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.024, 12), M.brass);
    round.rotation.x = Math.PI / 2; round.position.set(0, 0.121, -0.002); g.add(round);
    return g;
  }
  const magPivot = new THREE.Group(); magPivot.position.set(0, -0.110, 0.0105); magPivot.rotation.x = GRIP_TILT; gun.add(magPivot);
  const mag = makeMag(); magPivot.add(mag);
  const oldMag = makeMag(); oldMag.visible = false; magPivot.add(oldMag);

  /* ---------- יד ימין (אוחזת) ---------- */
  const rh = new THREE.Group(); gun.add(rh);
  // גב כף היד: לוח מעוגל בצד ימין של הידית, קרום האגודל מאחורי הידית, ושורש כף היד
  const palm = box(0.024, 0.088, 0.066, 0.011, M.glove); palm.position.set(0.021, -0.052, 0.016); palm.rotation.set(GRIP_TILT, 0.12, 0); rh.add(palm);
  const web = box(0.044, 0.026, 0.024, 0.011, M.glove); web.position.set(0.004, -0.010, 0.027); web.rotation.x = -0.25; rh.add(web);
  const heel = box(0.040, 0.060, 0.024, 0.011, M.glove); heel.position.set(0.008, -0.066, 0.043); heel.rotation.x = GRIP_TILT; rh.add(heel);
  const strap = box(0.0255, 0.012, 0.05, 0.004, M.gloveHard); strap.position.set(0.0215, -0.094, 0.030); strap.rotation.set(GRIP_TILT, 0.12, 0); rh.add(strap);   // רצועת פרק היד
  // אגודל (בצד שמאל של האקדח)
  rh.add(chain([V(-0.004, -0.012, 0.026), V(-0.019, -0.004, 0.006), V(-0.0205, 0.001, -0.022), V(-0.0195, 0.003, -0.044)], 0.0105, 0.0078, M.glove));
  // אצבע מורה לאורך הגוף אל ההדק
  rh.add(chain([V(0.021, -0.014, 0.012), V(0.0215, -0.013, -0.018), V(0.0195, -0.017, -0.044), V(0.008, -0.025, -0.058)], 0.0092, 0.0070, M.glove));
  // שלוש אצבעות עוטפות את הידית
  [[-0.036, 0.0, 0.0088], [-0.0545, 0.004, 0.0086], [-0.0725, 0.008, 0.0076]].forEach(([y, dz, r]) => {
    rh.add(chain([V(0.022, y + 0.004, 0.008 + dz), V(0.0225, y, -0.016 + dz), V(0.012, y - 0.003, -0.034 + dz),
      V(-0.008, y - 0.002, -0.036 + dz), V(-0.021, y + 0.002, -0.022 + dz), V(-0.0215, y + 0.004, -0.004 + dz)], r, r * 0.8, M.glove));
  });
  // מגן מפרקים של כפפה טקטית
  const kn = box(0.007, 0.060, 0.020, 0.0035, M.gloveHard); kn.position.set(0.033, -0.052, -0.004); kn.rotation.x = GRIP_TILT; rh.add(kn);
  // שורש כף היד, אמה ושרוול
  const wristR = V(0.020, -0.104, 0.066), elbowR = V(0.10, -0.30, 0.42);
  rh.add(limb(V(0.016, -0.078, 0.040), wristR, 0.027, 0.028, M.glove));
  const cuff = limb(wristR, wristR.clone().lerp(elbowR, 0.10), 0.031, 0.032, M.gloveHard); rh.add(cuff);
  rh.add(limb(wristR.clone().lerp(elbowR, 0.09), elbowR, 0.036, 0.05, M.sleeve));

  /* ---------- יד שמאל (מביאה מחסנית) ---------- */
  const lh = new THREE.Group(); lh.visible = false; magPivot.add(lh);
  const lPalm = box(0.058, 0.026, 0.078, 0.012, M.glove); lPalm.position.set(-0.002, -0.024, 0.010); lh.add(lPalm);
  [-0.018, -0.004, 0.010, 0.022].forEach((z, i) => {            // אצבעות בצד אחד של המחסנית
    lh.add(chain([V(0.012, -0.022, z), V(0.021, 0.0, z), V(0.0195, 0.03, z * 0.9), V(0.016, 0.052 - i * 0.004, z * 0.8)], 0.0092, 0.0072, M.glove));
  });
  lh.add(chain([V(-0.014, -0.02, -0.004), V(-0.021, 0.006, -0.008), V(-0.018, 0.036, -0.008)], 0.0115, 0.0085, M.glove));   // אגודל
  const wristL = V(-0.012, -0.052, 0.030), elbowL = V(-0.17, -0.25, 0.36);
  lh.add(limb(V(-0.006, -0.03, 0.018), wristL, 0.031, 0.029, M.glove));
  lh.add(limb(wristL, wristL.clone().lerp(elbowL, 0.10), 0.031, 0.032, M.gloveHard));
  lh.add(limb(wristL.clone().lerp(elbowL, 0.09), elbowL, 0.036, 0.05, M.sleeve));

  /* ---------- הבזק לוע ---------- */
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11),
    new THREE.MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  flash.position.set(0, 0.0235, -0.185); flash.visible = false; gun.add(flash);

  /* ---------- תנוחה ואנימציה ---------- */
  let W = 1, H = 1, base = { p: V(0, 0, 0), r: new THREE.Euler() };
  function resize() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    const landscape = W >= H;
    camera.aspect = W / H; camera.fov = landscape ? 48 : 74; camera.updateProjectionMatrix();
    base.p.set(landscape ? 0.036 : 0.028, landscape ? -0.050 : -0.105, landscape ? -0.180 : -0.215);
    base.r.set(0.10, 0.16, -0.03);
  }
  window.addEventListener('resize', resize); resize();

  let fireT = -1, reloadT = -1, locked = false, lastTs = 0, clock = 0, onReloadDone = null, lockOnFire = false;
  const SLIDE_BACK = 0.03;

  function pose() {
    let px = base.p.x, py = base.p.y, pz = base.p.z, rx = base.r.x, ry = base.r.y, rz = base.r.z, slideZ = locked ? SLIDE_BACK * 0.9 : 0;
    // נשימה קלה
    py += Math.sin(clock * 1.7) * 0.0012; px += Math.sin(clock * 1.1) * 0.0008;
    // ירי ורתע
    flash.visible = false; flashLight.intensity = 0;
    if (fireT >= 0) {
      const t = fireT, kick = Math.exp(-t * 16) * Math.min(1, t * 60);
      rx += 0.2 * kick; pz += 0.03 * kick; py += 0.008 * kick;
      const s = t < 0.035 ? t / 0.035 : Math.max(0, 1 - (t - 0.035) / 0.075);
      slideZ = Math.max(slideZ, SLIDE_BACK * s);
      if (lockOnFire && t >= 0.035) { locked = true; slideZ = Math.max(slideZ, SLIDE_BACK * 0.9); }
      if (t < 0.05) {
        flash.visible = true; flash.rotation.z = (fireT * 997) % 6.28; flash.scale.setScalar(0.8 + Math.random() * 0.5);
        flashLight.intensity = 3;
      }
      if (t > 0.5) fireT = -1;
    }
    // החלפת מחסנית
    mag.position.set(0, 0, 0); mag.visible = true; oldMag.visible = false; lh.visible = false;
    if (reloadT >= 0) {
      const u = reloadT / RELOAD_SECONDS;
      const tilt = sm(0, 0.16, u) * (1 - sm(0.84, 1, u));      // הטיית האקדח כדי לחשוף את בית המחסנית
      rz += -0.95 * tilt; ry += 0.42 * tilt; rx += 0.30 * tilt;
      px += -0.030 * tilt; py += 0.085 * tilt; pz += -0.07 * tilt;
      // המחסנית הישנה נשמטת
      if (u >= 0.14 && u < 0.42) {
        const q = (u - 0.14) / 0.28;
        oldMag.visible = true; oldMag.position.set(0, -0.06 * Math.min(1, q * 4) - 0.9 * q * q, 0.05 * q * q);
        oldMag.rotation.x = q * q * 1.2;
      }
      mag.visible = u >= 0.36 || u < 0.14;
      if (u >= 0.14 && u < 0.36) mag.visible = false;
      // המחסנית החדשה עולה עם יד שמאל וננעצת
      if (u >= 0.36 && u < 0.70) {
        const rise = sm(0.36, 0.60, u), push = sm(0.62, 0.68, u);
        mag.position.set(lerp(-0.06, 0, rise), lerp(-0.26, -0.085, rise) + 0.085 * push, lerp(0.10, 0, rise));
      }
      if (u >= 0.66 && u < 0.72) { const b = Math.sin((u - 0.66) / 0.06 * Math.PI); py += 0.006 * b; rx += 0.03 * b; }
      // יד שמאל: צמודה למחסנית ואז יורדת
      if (u >= 0.36 && u < 0.86) {
        lh.visible = true;
        const away = sm(0.70, 0.86, u);
        lh.position.copy(mag.position).add(V(-0.07 * away, -0.24 * away, 0.12 * away));
      }
      // שחרור המחליק
      if (locked && u >= 0.80) { locked = false; }
      if (u >= 0.76 && u < 0.80 && locked) slideZ = SLIDE_BACK * 0.9;
      if (u >= 0.80 && u < 0.84) { const b = Math.sin((u - 0.80) / 0.04 * Math.PI); pz -= 0.006 * b; rx -= 0.02 * b; }
      if (u >= 1) { reloadT = -1; const cb = onReloadDone; onReloadDone = null; if (cb) cb(); }
    }
    rig.position.set(px, py, pz); rig.rotation.set(rx, ry, rz);
    slide.position.z = slideZ;
    flashLight.position.copy(rig.localToWorld(V(0, 0.03, -0.2)));
  }
  let running = false;
  function frame(ts) {
    if (!running) return;
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0); lastTs = ts; clock += dt;
    if (fireT >= 0) fireT += dt;
    if (reloadT >= 0) reloadT += dt;
    pose(); renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  return {
    start() { if (!running) { running = true; lastTs = performance.now(); requestAnimationFrame(frame); } },
    stop() { running = false; },
    fire(lastRound) { fireT = 0; lockOnFire = !!lastRound; },
    reload(done) { reloadT = 0; onReloadDone = done || null; },
    reset() { fireT = -1; reloadT = -1; locked = false; lockOnFire = false; },
    resize,
    // לבדיקות: ציור תנוחה בזמן נתון
    debug(opts) {
      fireT = opts.fire ?? -1; reloadT = opts.reload ?? -1; locked = !!opts.locked; lockOnFire = false; clock = 0;
      if (opts.view) { camera.position.set(...opts.view.pos); camera.lookAt(...opts.view.look); } else { camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0); }
      resize(); pose(); renderer.render(scene, camera);
    }
  };
}
