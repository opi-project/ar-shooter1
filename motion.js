// חיישן הכיוון של הטלפון: בסיס המצלמה בעולם (לקיבוע מטרות בחדר) וקצב הסיבוב (לנדנוד הנשק).
export const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const crossP = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

let ori = null, listening = false;
// חייב להיקרא מתוך לחיצה של המשתמש (דרישה של iOS)
export function askMotion() {
  try {
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === 'function') D.requestPermission().catch(() => {});
  } catch (e) {}
  if (listening) return; listening = true;
  window.addEventListener('deviceorientation', e => { if (e.alpha != null && e.beta != null) ori = e; });
}
export const hasMotion = () => !!ori;

// בסיס המצלמה בעולם: f קדימה, u למעלה על המסך, r ימינה
export function basis() {
  if (!ori) return null;
  const k = Math.PI / 180, a = ori.alpha * k, b = ori.beta * k, g = ori.gamma * k;
  const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  const X = [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG];
  const Y = [-cB * sA, cA * cB, sB];
  const Z = [cG * sA * sB + cA * sG, sA * sG - cA * cG * sB, cB * cG];
  const f = [-Z[0], -Z[1], -Z[2]];
  // "למעלה" על המסך = ציר המכשיר שהכי קרוב לכיוון מעלה בעולם (עובד לאורך ולרוחב)
  const cands = [X, [-X[0], -X[1], -X[2]], Y, [-Y[0], -Y[1], -Y[2]]];
  let u = cands[0]; for (const c of cands) if (c[2] > u[2]) u = c;
  return { f, u, r: crossP(f, u) };
}

// קצב הסיבוב (רדיאנים לשנייה): yaw חיובי = סיבוב ימינה, pitch חיובי = הרמה. מוחלק מעט נגד רעש החיישן.
let prevB = null, prevT = 0;
const rate = { yaw: 0, pitch: 0 };
export function turnRate(ts) {
  const B = basis();
  if (!B) return null;
  if (prevB && ts - prevT > 4) {
    const dt = (ts - prevT) / 1000, d = [B.f[0] - prevB.f[0], B.f[1] - prevB.f[1], B.f[2] - prevB.f[2]];
    const y = Math.max(-6, Math.min(6, dot(d, B.r) / dt)), p = Math.max(-6, Math.min(6, dot(d, B.u) / dt));
    rate.yaw += (y - rate.yaw) * 0.45; rate.pitch += (p - rate.pitch) * 0.45;
    prevB = B; prevT = ts;
  } else if (!prevB) { prevB = B; prevT = ts; }
  return rate;
}
