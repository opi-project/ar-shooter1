// נשקים וידיים במבט גוף ראשון מתוך מודלי GLB מונפשים.
// המודלים (ידיים, נשקים ואנימציות): DJMaesen / 3DMaesen, רישיון CC-BY-4.0 — פרטים ב-README.md
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// הגדרות לכל נשק: קובץ, מהירויות ניגון, וזווית מבט
// כל המודלים: DJMaesen (3DMaesen) — ידיים, נשקים ואנימציות מקוריים שלו. כל האנימציות ארוזות בקליפ אחד,
// שמפוצל כאן לפי טווחי פריימים (30 פריימים לשנייה): ירי, החלפת מחסנית ושליפה.
const asset = name => new URL('./assets/' + name + '.glb', import.meta.url).href;
export const WEAPON_DEFS = {
  carbine: { url: asset('carbine'), fps: 30, ranges: { shoot: [0, 8], reload: [9, 68], take: [146, 177] },
    speed: { shoot: 1.3, reload: 1.0, take: 1.4 }, fov: [50, 72], hip: [0.1, 0.07, 0.1], cam: { pos: [0, 0.2, -1], look: [0, 0, 1] } },
  ak: { url: asset('ak'), fps: 30, ranges: { shoot: [0, 7], reload: [8, 97], take: [164, 198] },
    speed: { shoot: 1.2, reload: 1.3, take: 1.4 }, fov: [50, 72], cam: { pos: [0, 0.2, -1], look: [0, 0, 1] } },
  pistol: { url: asset('pistol'), fps: 30, ranges: { shoot: [0, 9], reload: [9, 64], take: [142, 177] },
    speed: { shoot: 1.2, reload: 1.0, take: 1.4 }, fov: [52, 74], relief: 1.5, hip: [0.22, 0.2, -0.75], cam: { pos: [0, 0.2, -1], look: [0, 0, 1] } }
};

function flashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.translate(64, 64);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.25, 'rgba(255,225,130,.95)');
  rg.addColorStop(0.55, 'rgba(255,140,20,.55)'); rg.addColorStop(1, 'rgba(255,100,0,0)');
  g.fillStyle = rg; g.beginPath();
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, r = i % 2 ? 26 : 64; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill();
  return new THREE.CanvasTexture(c);
}
// מיפוי שמות הקליפים בצורה עמידה לקידומות ולאותיות ("Armature|Take" -> take)
function mapClips(animations) {
  const out = {};
  for (const clip of animations) {
    const n = clip.name.toLowerCase();
    for (const key of ['take', 'idle', 'shoot', 'reload', 'hide']) if (n.includes(key) && !out[key]) out[key] = clip;
    if (!out.shoot && (n.includes('fire') || n.includes('shot'))) out.shoot = clip;
    if (!out.take && (n.includes('draw') || n.includes('equip'))) out.take = clip;
  }
  return out;
}
function endPose(clip) {
  const pose = new Map();
  for (const t of clip.tracks) { const s = t.getValueSize(); pose.set(t.name, { values: Array.from(t.values.slice(t.values.length - s)), Type: t.constructor }); }
  return pose;
}
// משלים ערוצים חסרים מתנוחת הבסיס, כדי שכל קליפ יתנגן לבדו בלי שעצמות יקפצו לתנוחת מנוחה
function completeClip(clip, pose, name) {
  const have = new Set(clip.tracks.map(t => t.name)), tracks = clip.tracks.slice();
  pose.forEach((p, trackName) => { if (!have.has(trackName)) tracks.push(new p.Type(trackName, [0], p.values)); });
  return new THREE.AnimationClip(name, clip.duration, tracks);
}
function poseClip(pose, name) {
  const tracks = []; pose.forEach((p, trackName) => tracks.push(new p.Type(trackName, [0, 1], p.values.concat(p.values))));
  return new THREE.AnimationClip(name, 1, tracks);
}
function dominantBone(mesh) {
  const sk = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, cnt = {};
  for (let i = 0; i < sk.count; i += 3) {
    const idx = [sk.getX(i), sk.getY(i), sk.getZ(i), sk.getW(i)], w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
    for (let k = 0; k < 4; k++) if (w[k] > 0.5) cnt[idx[k]] = (cnt[idx[k]] || 0) + 1;
  }
  const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  return best ? mesh.skeleton.bones[+best[0]] : null;
}

export async function initViewmodel(canvas, ids) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;   // תאורת סביבה אחת וזולה, בלי צללים
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 5000);
  scene.add(camera);
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-0.5, 1.2, 0.8); camera.add(key); camera.add(key.target); key.target.position.set(0, 0, -1);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x50505a, 0.7); camera.add(hemi);
  // תאורה מסתגלת לחדר: יעד שמתעדכן מדגימת המצלמה, והתאורה בפועל נעה אליו בהדרגה
  const env = { exposure: 1.2, key: 2.2, tint: new THREE.Color(1, 1, 1) }, envNow = { exposure: 1.2, key: 2.2 }, white = new THREE.Color(1, 1, 1);
  // נדנוד הנשק (מאחר אחרי סיבוב הטלפון וחוזר), ורתע מרוסן של המצלמה בירי
  const sway = { x: 0, y: 0, tx: 0, ty: 0 }, kick = { t: 9, yaw: 0 };
  const flashMap = flashTexture(), loader = new GLTFLoader();
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _t = new THREE.Vector3();

  const W = {};      // נשקים טעונים
  let active = null, onReloadDone = null, clock = 0, flashUntil = 0;
  let adsWanted = false, adsT = 0, locating = false;      // כניסה לכוונות: 0 = מהמותן, 1 = דרך הכוונות
  const hipPos = new THREE.Vector3(), hipQuat = new THREE.Quaternion(), adsM = new THREE.Matrix4(), adsQuat = new THREE.Quaternion();

  async function load(id) {
    const def = WEAPON_DEFS[id]; if (!def) throw new Error('unknown weapon ' + id);
    const gltf = await loader.loadAsync(def.url);
    let clips;
    if (def.ranges) {      // פיצול קליפ אחד ארוך לפי טווחי פריימים
      const src = gltf.animations[0]; clips = { raw: src };
      for (const [k, [a, b]] of Object.entries(def.ranges)) clips[k] = THREE.AnimationUtils.subclip(src, k, a, b, def.fps || 30);
    } else clips = mapClips(gltf.animations);
    console.log(`[viewmodel] ${id}:`, gltf.animations.map(c => `${c.name} (${c.duration.toFixed(2)}s)`).join(', '),
      '→', JSON.stringify(Object.fromEntries(Object.entries(clips).map(([k, c]) => [k, c.name]))));
    if (!clips.shoot || !clips.reload) throw new Error('missing shoot/reload clips in ' + id);
    const model = gltf.scene; model.visible = false; scene.add(model); model.updateMatrixWorld(true);

    let gunMeshes = [];
    model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 1.1; gunMeshes.push(o); } });
    gunMeshes = gunMeshes.filter(m => !m.isSkinnedMesh);      // רשת הידיים אינה חלק מהנשק
    const lens = gunMeshes.find(m => /lens/i.test(m.name + ' ' + (m.parent ? m.parent.name : '')));

    const mixer = new THREE.AnimationMixer(model);
    // תנוחת המנוחה: סוף השליפה, או (כשהוגדר) סוף הירי — במודל שקליפ ה-Idle שלו מוריד את היד מהנשק
    const base = endPose(def.idleFrom ? clips[def.idleFrom] : (clips.take || clips.idle || clips.shoot));
    const A = {
      idle: mixer.clipAction(clips.idle && !def.idleFrom ? completeClip(clips.idle, base, 'idle') : poseClip(base, 'idle')),
      shoot: mixer.clipAction(completeClip(clips.shoot, base, 'shoot')),
      reload: mixer.clipAction(completeClip(clips.reload, base, 'reload'))
    };
    if (clips.take) A.take = mixer.clipAction(clips.take);
    if (clips.raw) A.raw = mixer.clipAction(clips.raw);
    for (const k of ['shoot', 'reload', 'take']) if (A[k]) { A[k].setLoop(THREE.LoopOnce, 1); A[k].clampWhenFinished = true; A[k].timeScale = def.speed[k] || 1; }
    const w = { id, def, model, mixer, A, clips, gunMeshes, lens, current: null, muzzleReady: false, flashSize: 1, depth: 10,
      camNode: model.getObjectByName('Camera'), camTarget: model.getObjectByName('camera_target_02'),
      flash: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false })),
      light: new THREE.PointLight(0xffb060, 0, 0), flashHost: null };
    w.flash.visible = false; w.flash.renderOrder = 10; w.flash.frustumCulled = false;
    mixer.addEventListener('finished', e => {
      if (e.action !== w.current) return;
      const wasReload = e.action === A.reload;
      play(w, 'idle', 0.12);
      if (wasReload && w === active) { const cb = onReloadDone; onReloadDone = null; if (cb) cb(); }
    });
    W[id] = w; return w;
  }
  function play(w, name, fade = 0) {
    const next = w.A[name]; if (!next) return;
    next.reset(); next.setEffectiveWeight(1); next.play();
    if (w.current && w.current !== next) { if (fade > 0) w.current.crossFadeTo(next, fade, false); else w.current.stop(); }
    w.current = next;
  }
  // מצלמת המשחק יושבת על צומת המצלמה של המודל ומביטה אל עצם המטרה שלו; במודל בלי מצלמה — לפי הגדרה ידנית
  function syncCamera(w) {
    w.model.updateMatrixWorld(true);
    if (w.camNode && w.camTarget) {
      w.camNode.getWorldPosition(camera.position); w.camTarget.getWorldPosition(_t);
      _t.y -= _t.distanceTo(camera.position) * w.def.pitch; camera.up.set(0, 1, 0); camera.lookAt(_t);
    } else if (w.def.cam) {
      camera.position.fromArray(w.def.cam.pos); camera.up.set(0, 1, 0); camera.lookAt(_t.fromArray(w.def.cam.look));
    }
    // אחרי שאותר קו הכוונות: המצלמה קבועה ומביטה לאורך הקנה, ונעה בין נקודת המותן לנקודת הכוונות
    if (w.hip && !locating) {
      const k = adsT * adsT * (3 - 2 * adsT);
      camera.position.lerpVectors(w.hip.eye, w.ads.eye, k); camera.quaternion.copy(w.viewQuat);
      const L = w.len || w.depth, calm = 1 - 0.75 * k;      // בתוך הכוונות הכול מתון יותר
      // נשימה עדינה במנוחה
      camera.translateY(Math.sin(clock * 1.6) * L * 0.0016 * calm); camera.translateX(Math.sin(clock * 0.8) * L * 0.0012 * calm);
      // נדנוד: סיבוב ימינה מזיז את הנשק מעט שמאלה (הוא "מאחר"), והרמה מורידה אותו מעט
      camera.rotateY(-sway.x * calm); camera.rotateX(sway.y * calm);
      // רתע: בעיטה קצרה למעלה ואחורה שדועכת מהר
      if (kick.t < 0.5) {
        const a = Math.exp(-kick.t * 15) * Math.min(1, kick.t * 90) * (1 - 0.4 * k);
        camera.rotateX(0.013 * a); camera.rotateY(kick.yaw * a); camera.translateZ(L * 0.006 * a);
      }
    }
    camera.updateMatrixWorld(true);
  }
  // הלוע = הנקודה בנשק הרחוקה ביותר מהמצלמה; אליה מוצמדים ההבזק והאור
  function locateMuzzle(w) {
    if (!w.gunMeshes.length) return;
    locating = true; syncCamera(w); locating = false;
    const v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(camera.matrixWorld).invert(), pts = [];
    let hostMesh = null, far = Infinity;
    for (const m of w.gunMeshes) {
      const pos = m.geometry.attributes.position;
      if (m.isSkinnedMesh) m.skeleton.update();
      for (let i = 0; i < pos.count; i += 2) {
        if (m.isSkinnedMesh) m.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i);
        v.applyMatrix4(m.matrixWorld); const wpos = v.clone(); v.applyMatrix4(inv);
        pts.push({ z: v.z, w: wpos }); if (v.z < far) { far = v.z; hostMesh = m; }
      }
    }
    pts.sort((a, b) => a.z - b.z);
    const tip = pts.slice(0, Math.max(6, Math.floor(pts.length * 0.008))), c = new THREE.Vector3();
    tip.forEach(p => c.add(p.w)); c.multiplyScalar(1 / tip.length);
    const depth = Math.abs(pts[0].z);
    w.flashSize = depth * 0.3;
    w.flashHost = hostMesh.isSkinnedMesh ? (dominantBone(hostMesh) || w.model) : hostMesh.parent;
    scene.add(w.flash); w.flash.position.copy(c); w.flash.updateMatrixWorld(true); w.flashHost.attach(w.flash);
    scene.add(w.light); w.light.position.copy(c); w.light.updateMatrixWorld(true); w.flashHost.attach(w.light); w.light.distance = depth * 3; w.light.decay = 0;
    w.depth = depth; w.muzzleReady = true;
    // קו הכוונות: ציר הנשק (PCA), כיוון "למעלה" של הנשק, וראשי הכוונת האחורית והקדמית
    const P = pts.map(p => p.w), mean = new THREE.Vector3(); P.forEach(p => mean.add(p)); mean.multiplyScalar(1 / P.length);
    let axis = c.clone().sub(mean).normalize();
    for (let it = 0; it < 12; it++) { const n = new THREE.Vector3(); for (const p of P) { const d = p.clone().sub(mean); n.addScaledVector(d, d.dot(axis)); } axis = n.normalize(); }
    if (axis.dot(c.clone().sub(mean)) < 0) axis.negate();
    const worldUp = new THREE.Vector3(0, 1, 0);
    let gunUp = worldUp.clone().addScaledVector(axis, -worldUp.dot(axis)).normalize(), best = 0;
    for (const p of P) { const d = p.clone().sub(mean), perp = d.addScaledVector(axis, -d.dot(axis)); if (perp.dot(worldUp) > 0 && perp.length() > best) { best = perp.length(); gunUp = perp.clone().normalize(); } }
    gunUp = gunUp.lerp(worldUp.clone().addScaledVector(axis, -worldUp.dot(axis)).normalize(), 0.5).normalize();
    let aMin = Infinity, aMax = -Infinity; const ax = P.map(p => { const a = p.clone().sub(mean).dot(axis); aMin = Math.min(aMin, a); aMax = Math.max(aMax, a); return a; });
    const L = aMax - aMin; w.len = L; const top = (lo, hi) => { let b = null, bh = -Infinity; P.forEach((p, i) => { const t = (ax[i] - aMin) / L; if (t < lo || t > hi) return; const h = p.clone().sub(mean).dot(gunUp); if (h > bh) { bh = h; b = p; } }); return b; };
    const rear = top(w.def.sight ? w.def.sight[0] : 0.12, w.def.sight ? w.def.sight[1] : 0.5), front = top(w.def.sight ? w.def.sight[2] : 0.62, 1.0);
    if (w.lens) {      // כוונת אופטית: מביטים דרך מרכז העדשה, במקביל לקנה
      const lc = new THREE.Box3().setFromObject(w.lens).getCenter(new THREE.Vector3()), side = new THREE.Vector3().crossVectors(axis, gunUp).normalize();
      const upv = new THREE.Vector3().crossVectors(side, axis).normalize(); if (upv.dot(gunUp) < 0) upv.negate();
      const right = new THREE.Vector3().crossVectors(axis, upv).normalize(), h = w.def.hip || [0.06, 0.065, -0.2];
      const eye = lc.clone().addScaledVector(axis, -L * (w.def.relief || 0.3));
      w.ads = { eye, look: lc.clone().addScaledVector(axis, L * 2), up: upv };
      w.hip = { eye: eye.clone().addScaledVector(upv, L * h[0]).addScaledVector(right, -L * h[1]).addScaledVector(axis, -L * h[2]) };
      adsM.lookAt(eye, w.ads.look, upv); w.viewQuat = new THREE.Quaternion().setFromRotationMatrix(adsM);
    } else if (rear && front) {
      // מיישרים את שתי הנקודות למישור האורך של הנשק כדי שהמבט לא יסטה הצידה
      const side = new THREE.Vector3().crossVectors(axis, gunUp).normalize(), flat = p => p.clone().addScaledVector(side, -p.clone().sub(mean).dot(side));
      const r0 = flat(rear), f0 = flat(front), dir = f0.clone().sub(r0).normalize();
      const eye = r0.clone().addScaledVector(dir, -L * (w.def.relief || 0.42));
      w.ads = { eye, look: f0.clone().addScaledVector(dir, L), up: gunUp.clone() };
      // מבט מהמותן: אותו כיוון מבט כמו דרך הכוונות (הקנה מצביע תמיד אל הכוונת שבמרכז המסך),
      // רק שהעין גבוהה יותר, שמאלה ומעט אחורה — כך שהנשק יושב בפינה הימנית־תחתונה
      const h = w.def.hip || [0.06, 0.065, -0.2], upv = new THREE.Vector3().crossVectors(side, dir).normalize();
      if (upv.dot(gunUp) < 0) upv.negate();
      const right = new THREE.Vector3().crossVectors(dir, upv).normalize();
      w.ads.up = upv;
      w.hip = { eye: eye.clone().addScaledVector(upv, L * h[0]).addScaledVector(right, -L * h[1]).addScaledVector(dir, -L * h[2]) };
      adsM.lookAt(eye, w.ads.look, upv); w.viewQuat = new THREE.Quaternion().setFromRotationMatrix(adsM);
    }
    camera.near = Math.max(0.01, depth * 0.01); camera.far = depth * 40; camera.updateProjectionMatrix();   // שה-near לא יחתוך את הידיים
  }

  function resize() {
    const Wd = canvas.clientWidth || innerWidth, H = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Wd, H, false);
    camera.aspect = Wd / H;
    const f = active ? active.def.fov : [50, 72];
    camera.fov = Wd >= H ? f[0] : f[1];      // במסך לאורך צריך שדה ראייה אנכי רחב יותר כדי שהידיים לא ייחתכו
    if (active && active.muzzleReady) { camera.near = Math.max(0.01, active.depth * 0.01); camera.far = active.depth * 40; }
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  let running = false, lastTs = 0;
  function draw(dt) {
    const w = active; if (!w) { renderer.clear(); return; }
    const canAds = adsWanted && w.muzzleReady && (w.current === w.A.idle || w.current === w.A.shoot);
    adsT = Math.max(0, Math.min(1, adsT + (canAds ? dt / 0.13 : -dt / 0.2)));
    // קפיצים מרוסנים לנדנוד, והתקרבות הדרגתית של התאורה ליעד שנדגם מהחדר
    const sk = 1 - Math.exp(-dt * 9); sway.x += (sway.tx - sway.x) * sk; sway.y += (sway.ty - sway.y) * sk; kick.t += dt;
    const ek = 1 - Math.exp(-dt * 2.2);
    envNow.exposure += (env.exposure - envNow.exposure) * ek; envNow.key += (env.key - envNow.key) * ek;
    renderer.toneMappingExposure = envNow.exposure; key.intensity = envNow.key; hemi.color.lerp(env.tint, ek); key.color.lerp(env.tint, ek);
    w.mixer.update(dt);
    if (!w.muzzleReady && w.current === w.A.idle) locateMuzzle(w);
    syncCamera(w);
    const f = w.def.fov, baseFov = camera.aspect >= 1 ? f[0] : f[1], fov = baseFov * (1 - 0.24 * adsT);
    if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const on = w.muzzleReady && clock < flashUntil;
    w.flash.visible = on; w.light.intensity = on ? 4 : 0;
    if (on) {
      w.flash.quaternion.copy(w.flashHost.getWorldQuaternion(_q).invert().multiply(camera.quaternion));   // תמיד פונה למצלמה
      w.flash.scale.setScalar(w.flashSize * (0.8 + Math.random() * 0.5) / (w.flashHost.getWorldScale(_s).x || 1));
      w.flash.rotateZ(Math.random() * 6.28);
    }
    renderer.render(scene, camera);
  }
  function frame(ts) {
    if (!running) return;
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0); lastTs = ts; clock += dt;
    draw(dt); requestAnimationFrame(frame);
  }
  function setWeapon(id) {
    const w = W[id]; if (!w) return false;
    for (const k in W) W[k].model.visible = false;
    if (active) { active.flash.visible = false; active.light.intensity = 0; }
    active = w; w.model.visible = true; onReloadDone = null; flashUntil = 0; adsT = 0;
    w.mixer.stopAllAction(); w.current = null;
    if (!w.muzzleReady) { play(w, 'idle'); w.mixer.update(0); locateMuzzle(w); w.mixer.stopAllAction(); w.current = null; }   // איתור הלוע והכוונות בתנוחת המנוחה
    play(w, w.A.take ? 'take' : 'idle');     // שליפה ואז מנוחה
    resize(); return true;
  }

  const failed = [];
  for (const id of ids) { try { await load(id); } catch (e) { console.warn('[viewmodel] טעינת ' + id + ' נכשלה', e); failed.push(id); } }
  if (!Object.keys(W).length) throw new Error('no weapon models loaded');
  resize();

  return {
    kind: 'glb', failed,
    has: id => !!W[id],
    load: async id => { if (W[id]) return true; try { await load(id); return true; } catch (e) { console.warn(e); return false; } },
    reloadSeconds: id => W[id] ? W[id].clips.reload.duration / (W[id].def.speed.reload || 1) : 2,
    takeSeconds: id => W[id] && W[id].clips.take ? W[id].clips.take.duration / (W[id].def.speed.take || 1) : 0.3,
    setWeapon,
    start() { if (!running) { running = true; lastTs = performance.now(); requestAnimationFrame(frame); } },
    stop() { running = false; },
    reset(id) { setWeapon(id || (active && active.id) || Object.keys(W)[0]); },
    fire() { if (active) { play(active, 'shoot'); flashUntil = clock + 0.05; kick.t = 0; kick.yaw = (Math.random() - 0.5) * 0.007; } },     // ירי מהיר קוטע את הירייה הקודמת
    reload(done) { if (active) { onReloadDone = done || null; play(active, 'reload', 0.05); } },
    setAds(on) { adsWanted = !!on; },
    // קצב הסיבוב של הטלפון (רדיאנים לשנייה) — יעד הנדנוד, מוגבל כדי שהנשק לא יברח מהמסך
    setSway(yawRate, pitchRate) { sway.tx = Math.max(-0.05, Math.min(0.05, yawRate * 0.028)); sway.ty = Math.max(-0.04, Math.min(0.04, pitchRate * 0.024)); },
    // צבע ממוצע של תמונת המצלמה (0–255): מתאים את בהירות הנשק והגוון שלו לחדר, עם רצפת בהירות לחדר חשוך
    setEnv(r, g, b) {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255, mx = Math.max(r, g, b, 1);
      env.exposure = Math.max(0.85, Math.min(1.55, 0.6 + lum * 1.35)); env.key = Math.max(1.3, Math.min(2.6, 1.0 + lum * 2.4));
      env.tint.setRGB(r / mx, g / mx, b / mx).lerp(white, 0.6);
    },
    adsAmount: () => adsT,
    resize,
    // לבדיקות: ציור קליפ בזמן נתון
    debug(o) {
      const w = W[o.weapon]; if (!w) return { error: 'no weapon' };
      if (o.pitch != null) w.def.pitch = o.pitch;
      if (o.cam) w.def.cam = o.cam;
      if (o.fov) w.def.fov = [o.fov, o.fov];
      if (o.hip) { w.def.hip = o.hip; w.muzzleReady = false; }
      if (o.relief) { w.def.relief = o.relief; w.muzzleReady = false; }
      setWeapon(o.weapon); w.mixer.stopAllAction(); w.current = null;
      // קודם תנוחת מנוחה כדי לאתר את הלוע, ואז הקליפ המבוקש
      play(w, 'idle'); w.mixer.update(0); if (!w.muzzleReady) locateMuzzle(w);
      play(w, o.clip || 'idle'); w.mixer.update(0); w.current.time = o.t || 0; w.mixer.update(0);
      flashUntil = o.flash ? clock + 1 : 0; adsWanted = !!o.ads; adsT = o.ads ? 1 : 0; draw(0); if (o.ads) { adsT = 1; draw(0); }
      const bb = new THREE.Box3(), gb = new THREE.Box3(), v = new THREE.Vector3();
      w.model.traverse(b => { if (b.isBone && /^hand/i.test(b.name) && !/ik/i.test(b.name)) bb.expandByPoint(b.getWorldPosition(v)); });
      for (const m of w.gunMeshes) { const pos = m.geometry.attributes.position; if (m.isSkinnedMesh) m.skeleton.update(); for (let i = 0; i < pos.count; i += 9) { if (m.isSkinnedMesh) m.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i); gb.expandByPoint(v.applyMatrix4(m.matrixWorld)); } }
      const r = a => a.toArray().map(x => +x.toFixed(2)).join(',');
      const bonesDbg = {}; w.model.traverse(b => { if (b.isBone && /^(hand|forearm|lowerarm|index)/i.test(b.name) && !/ik|end/i.test(b.name)) bonesDbg[b.name] = r(b.getWorldPosition(v)); });
      if (o.bones) return bonesDbg;
      return { cam: r(camera.position), hands: r(bb.min) + ' .. ' + r(bb.max), gun: r(gb.min) + ' .. ' + r(gb.max), depth: +w.depth.toFixed(2) };
    }
  };
}
