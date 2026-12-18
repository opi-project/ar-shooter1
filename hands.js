// ידיים חשופות ושרוולים שנבנים בקוד ומוצמדים לעצמות השלד של המודל,
// כך שהם נעים עם האנימציות המקוריות (אחיזה, ירי, החלפת מחסנית) בלי להשתמש ברשתות הידיים שבקובץ.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pink'];
const WIDTH = { thumb: 1.1, index: 0.96, middle: 1.0, ring: 0.93, pink: 0.8 };
const wp = o => o.getWorldPosition(new THREE.Vector3());

function noiseTexture(size, contrast, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 18 : -18;          // מרקם אריג
    const v = 128 + weave + (Math.random() - 0.5) * contrast, i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  return t;
}
export function makeArmMaterials() {
  const weave = noiseTexture(64, 70, 3), cloth = noiseTexture(64, 110, 6);
  return {
    skin: new THREE.MeshStandardMaterial({ color: 0xc8997a, roughness: 0.58, metalness: 0 }),
    nail: new THREE.MeshStandardMaterial({ color: 0xe3c2b0, roughness: 0.3, metalness: 0 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x2f3237, roughness: 0.92, metalness: 0, bumpMap: weave, bumpScale: 2.2 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x6f5a41, roughness: 0.7, metalness: 0, bumpMap: cloth, bumpScale: 1.0 }),
    hard: new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.42, metalness: 0.15 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x565d52, roughness: 1, metalness: 0, bumpMap: cloth, bumpScale: 2.5 })
  };
}

// נקודות על כדור — חומר גלם לגוף קמור מעוגל
const SPH = new THREE.IcosahedronGeometry(1, 2).attributes.position;
function spherePts(center, r, out) { const v = new THREE.Vector3(); for (let i = 0; i < SPH.count; i++) out.push(v.fromBufferAttribute(SPH, i).multiplyScalar(r).add(center).clone()); }
function hull(spheres, mat) {
  const pts = []; for (const [c, r] of spheres) spherePts(c, r, pts);
  let geo = new ConvexGeometry(pts); geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
  geo = mergeVertices(geo, 1e-4); geo.computeVertexNormals();
  // UV פשוט לפי מיקום, כדי שמרקם האריג ייראה
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2), bb = new THREE.Box3().setFromBufferAttribute(p), s = bb.getSize(new THREE.Vector3()), k = 1 / Math.max(s.x, s.y, s.z);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + p.getZ(i)) * k * 2; uv[i * 2 + 1] = p.getY(i) * k * 2; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return new THREE.Mesh(geo, mat);
}
// מקטע מחודד עם קצוות כדוריים בין שתי נקודות
function segment(a, b, r1, r2, mat) {
  const g = new THREE.Group(), d = b.clone().sub(a), len = d.length();
  if (len > 1e-6) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, 20, 1, true), mat);
    cyl.position.copy(a).addScaledVector(d, 0.5); cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); g.add(cyl);
  }
  const s1 = new THREE.Mesh(new THREE.SphereGeometry(r1, 20, 14), mat); s1.position.copy(a);
  const s2 = new THREE.Mesh(new THREE.SphereGeometry(r2, 20, 14), mat); s2.position.copy(b);
  g.add(s1, s2); return g;
}
function ring(a, b, r, mat) {                 // טבעת קצרה (רצועה / חפת)
  const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 24, 1, false), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); return m;
}

export function buildArms(model, M) {
  model.updateMatrixWorld(true);
  const bones = []; model.traverse(o => { if (o.isBone) bones.push(o); });
  const isUnder = (b, root) => { for (let p = b.parent; p; p = p.parent) if (p === root) return true; return false; };
  const starts = (b, f) => b.name.toLowerCase().startsWith(f);
  const made = [];
  const put = (bone, obj) => { model.add(obj); obj.updateMatrixWorld(true); bone.attach(obj); obj.traverse(o => { o.frustumCulled = false; }); made.push(obj); };

  for (const H of bones.filter(b => /^hand/i.test(b.name) && !/ik/i.test(b.name) && !/end/i.test(b.name))) {
    // שרשראות האצבעות
    const chains = {};
    for (const f of FINGERS) {
      const root = bones.find(b => starts(b, f) && isUnder(b, H) && !(b.parent && starts(b.parent, f)));
      if (!root) continue;
      const chain = [root];
      for (;;) { const next = chain[chain.length - 1].children.find(c => c.isBone && starts(c, f)); if (!next) break; chain.push(next); }
      chains[f] = { bones: chain, P: chain.map(wp) };
    }
    const four = ['index', 'middle', 'ring', 'pink'].filter(f => chains[f] && chains[f].P.length >= 4);
    if (four.length < 2) continue;
    // אצבע: P[0] בסיס המסרק בתוך כף היד, P[1] מפרק האצבע
    const knuckle = f => chains[f].P[chains[f].P.length - 4], meta = f => chains[f].P[Math.max(0, chains[f].P.length - 5)];
    const span = knuckle(four[0]).distanceTo(knuckle(four[four.length - 1])) / (four.length - 1);
    const R = span * 0.47, wrist = wp(H);
    const center = four.reduce((c, f) => c.add(knuckle(f)), new THREE.Vector3()).multiplyScalar(1 / four.length).lerp(wrist, 0.5);
    // כיוון גב כף היד
    const across = knuckle(four[0]).clone().sub(knuckle(four[four.length - 1])).normalize();
    const along = knuckle(four[Math.floor(four.length / 2)]).clone().sub(wrist).normalize();
    const back = new THREE.Vector3().crossVectors(across, along).normalize();
    if (chains.thumb) { const tip = chains.thumb.P[chains.thumb.P.length - 1]; if (back.dot(tip.clone().sub(center)) > 0) back.negate(); }

    // כף היד: גוף קמור מעוגל סביב המסרקים, המפרקים ושורש כף היד
    const palmS = [];
    for (const f of four) { const w = WIDTH[f]; palmS.push([knuckle(f), R * 1.0 * w]); palmS.push([meta(f).clone().lerp(knuckle(f), 0.15), R * 0.98 * w]); }
    palmS.push([wrist.clone().addScaledVector(across, R * 0.9), R * 1.1], [wrist.clone().addScaledVector(across, -R * 0.9), R * 1.1]);
    if (chains.thumb) palmS.push([chains.thumb.P[0], R * 1.2], [chains.thumb.P[0].clone().lerp(chains.thumb.P[1], 0.6), R * 1.12]);
    put(H, hull(palmS, M.skin));
    // האצבעות: כל מקטע מוצמד לעצם שלו
    for (const f of Object.keys(chains)) {
      const { bones: ch, P } = chains[f], n = P.length - 1, first = f === 'thumb' ? Math.max(0, n - 3) : n - 3;
      for (let k = Math.max(0, first); k < n; k++) {
        const i = k - first, r1 = R * WIDTH[f] * (0.98 - 0.09 * i), r2 = R * WIDTH[f] * (0.9 - 0.09 * i);
        // קצה האצבע מעט קצר יותר מעצם ה-end כדי שלא יבלוט
        const b = k === n - 1 ? P[k].clone().lerp(P[k + 1], 0.8) : P[k + 1];
        put(ch[k], segment(P[k], b, r1, k === n - 1 ? r2 * 0.9 : r2, M.skin));
        if (k === n - 1 && f !== 'thumb') {          // ציפורן על גב קצה האצבע
          const dir = b.clone().sub(P[k]).normalize(), up = back.clone().addScaledVector(dir, -back.dot(dir)).normalize();
          const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), M.nail);
          nail.scale.set(r2 * 0.66, r2 * 0.2, r2 * 0.8);
          nail.position.copy(P[k]).lerp(b, 0.78).addScaledVector(up, r2 * 0.78);
          nail.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, dir), up, dir));
          put(ch[k], nail);
        }
      }
    }

    // פרק היד, רצועה, אמה ושרוול
    const F = H.parent && H.parent.isBone ? H.parent : null;
    if (F) {
      const elbow = wp(F), dir = elbow.clone().sub(wrist), wr = R * 2.05;
      const at = t => wrist.clone().addScaledVector(dir, t);
      put(F, segment(at(-0.03), at(0.34), wr * 0.9, wr * 1.08, M.skin));              // פרק היד ותחילת האמה
      put(F, segment(at(0.26), at(1.0), wr * 1.2, wr * 1.42, M.sleeve));               // שרוול
      put(F, ring(at(0.255), at(0.30), wr * 1.25, M.sleeve));                          // שולי השרוול
      const U = F.parent && F.parent.isBone ? F.parent : null;
      if (U) put(U, segment(elbow, wp(U), wr * 1.44, wr * 1.7, M.sleeve));
    }
  }
  return made;
}
