// מצב האימון: גלים של מטרות וירטואליות שמקובעות בחדר, שלושה סוגי מטרות, קומבו ומכפיל.
// המודול מנהל רק את המטרות והניקוד; הירי, התחמושת והתצוגה נשארים ב-index.html.
import { basis, norm, dot } from './motion.js';

// סוגי המטרות: ניקוד בסיס, גודל יחסי, משרעת התנועה (מעלות) ומהירות התנודה
const TYPES = {
  normal: { points: 500, size: 1.0, amp: 7, speed: 0.7, color: '#ff8a3d', label: '500' },
  fast: { points: 1000, size: 0.62, amp: 20, speed: 1.9, color: '#ffd23f', label: '1000' },
  attacker: { points: 750, size: 0.85, amp: 4, speed: 0.5, color: '#ff3b30', label: '!' }
};
const ATTACK_DAMAGE = 15, COMBO_TIMEOUT = 4, MAX_MULT = 5;

// הגדרות גל: כמה מטרות, כמה בו־זמנית, קצב הופעה, תמהיל הסוגים וזמן הטעינה של מטרה תוקפת
export function waveConfig(n) {
  return {
    total: 4 + n * 2,
    concurrent: Math.min(2 + Math.floor(n / 2), 5),
    interval: Math.max(0.55, 1.7 - n * 0.15),
    fast: Math.min(0.1 + n * 0.07, 0.45),
    attacker: n >= 2 ? Math.min(0.06 + n * 0.06, 0.35) : 0,
    charge: Math.max(2, 3.2 - n * 0.1),
    spread: Math.min(38 + n * 9, 115),          // עד כמה מעלות לצדדים המטרות מופיעות
    speed: 1 + (n - 1) * 0.12
  };
}

// מעקב תנועה לפי תמונת המצלמה — כשאין חיישן תנועה: מודדים בכמה התמונה זזה בין פריים לפריים
const FW = 64, FH = 36, FS = 7;
function createFlow(cam) {
  const c = document.createElement('canvas'); c.width = FW; c.height = FH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  let prev = null, cur = new Uint8Array(FW * FH), spare = new Uint8Array(FW * FH), last = 0;
  const cost = new Float32Array((2 * FS + 1) * (2 * FS + 1)), at = (dx, dy) => (dy + FS) * (2 * FS + 1) + dx + FS;
  return {
    reset() { prev = null; },
    step(ts) {
      if (ts - last < 45 || cam.readyState < 2) return null;
      last = ts;
      try { ctx.drawImage(cam, 0, 0, FW, FH); const d = ctx.getImageData(0, 0, FW, FH).data; for (let i = 0; i < cur.length; i++) cur[i] = (d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2]) >> 2; }
      catch (e) { return null; }
      if (!prev) { prev = cur; cur = spare; return null; }      // פריים ראשון: אין עדיין למה להשוות
      let best = Infinity, bx = 0, by = 0;
      for (let dy = -FS; dy <= FS; dy++) for (let dx = -FS; dx <= FS; dx++) {
        let sum = 0;
        for (let y = FS; y < FH - FS; y += 2) { const r = y * FW, rp = (y - dy) * FW; for (let x = FS; x < FW - FS; x += 2) sum += Math.abs(cur[r + x] - prev[rp + x - dx]); }
        cost[at(dx, dy)] = sum; if (sum < best) { best = sum; bx = dx; by = dy; }
      }
      const zero = cost[at(0, 0)];
      // מחזור המאגרים: הפריים הנוכחי הופך לקודם, בלי הקצאת זיכרון חדשה
      const t = prev; prev = cur; cur = t;
      if (zero <= best * 1.03) return { x: 0, y: 0 };
      const sub = (m, c0, p) => (m + p - 2 * c0 === 0) ? 0 : Math.max(-0.5, Math.min(0.5, 0.5 * (m - p) / (m + p - 2 * c0)));
      const fx = bx + (Math.abs(bx) < FS ? sub(cost[at(bx - 1, by)], best, cost[at(bx + 1, by)]) : 0);
      const fy = by + (Math.abs(by) < FS ? sub(cost[at(bx, by - 1)], best, cost[at(bx, by + 1)]) : 0);
      return { x: fx / FW, y: fy / FH };
    }
  };
}

export function createSolo({ root, cam, fx, audio, getZoom, onChange, onDamage, onWave, onEnd, say }) {
  const css = document.createElement('style');
  css.textContent = `
  .target { position: absolute; left: 0; top: 0; width: 100px; pointer-events: none; will-change: transform; }
  .target .board { position: relative; background: linear-gradient(160deg, #26282c, #0e0f11); border: 2px solid #3d4046; border-radius: 6px; aspect-ratio: 1.15;
    display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; font-weight: 800; box-shadow: 0 6px 14px rgba(0,0,0,.45); }
  .target .ring { width: 34%; aspect-ratio: 1; border-radius: 50%; border: 3px solid #ff8a3d; margin-bottom: 6%; }
  .target .pole { width: 5%; height: 60px; background: #1a1b1e; margin: 0 auto; }
  .target.fast .board { background: linear-gradient(160deg, #4a3d0c, #1f1904); border-color: #ffd23f; border-radius: 50%; aspect-ratio: 1; }
  .target.fast .ring { border-color: #ffd23f; border-style: dashed; }
  .target.fast .pole, .target.attacker .pole { display: none; }
  .target.attacker .board { background: linear-gradient(160deg, #4d1111, #1c0606); border-color: #ff3b30; border-radius: 14px; aspect-ratio: 1; font-size: 1.6em; }
  .target.attacker .ring { display: none; }
  .target.attacker .charge { position: absolute; inset: -9px; border-radius: 20px; padding: 5px;
    background: conic-gradient(#ff3b30 calc(var(--p, 0) * 1turn), rgba(255,255,255,.18) 0);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
  .target.attacker.hot .board { animation: tgtHot .25s linear infinite; }
  @keyframes tgtHot { 50% { filter: brightness(1.9); } }
  .target.pop { transition: opacity .18s, filter .18s; opacity: 0; filter: brightness(3); }`;
  document.head.appendChild(css);

  const flow = createFlow(cam);
  let targets = [], pool = [], running = false, paused = false, raf = 0, lastTs = 0;
  const S = { wave: 0, score: 0, combo: 0, mult: 1, hp: 100, kills: 0, best: 0 };
  let cfg = null, toSpawn = 0, spawnIn = 0, breakIn = 0, comboAge = 0, gyro = false;
  try { S.best = +localStorage.getItem('arBest') || 0; } catch (e) {}

  function makeEl() {
    const el = document.createElement('div'); el.className = 'target';
    el.innerHTML = '<div class="board"><div class="charge"></div><div class="ring"></div><span></span></div><div class="pole"></div>';
    return el;
  }
  function spawn() {
    const r = Math.random(), type = r < cfg.attacker ? 'attacker' : r < cfg.attacker + cfg.fast ? 'fast' : 'normal', T = TYPES[type];
    const el = pool.pop() || makeEl();
    el.className = 'target ' + (type === 'normal' ? '' : type); el.style.opacity = '';
    el.querySelector('span').textContent = T.label; el.querySelector('.charge').style.display = type === 'attacker' ? '' : 'none';
    el.style.setProperty('--p', 0);
    root.appendChild(el);
    const side = Math.random() < 0.5 ? -1 : 1, B = basis();
    const t = { el, type, T, phase: Math.random() * 6.28, age: 0, charge: type === 'attacker' ? cfg.charge : 0, warned: false,
      yaw: side * (10 + Math.random() * (cfg.spread - 10)), pitch: Math.random() * 26 - 7, h: null,
      x: 0.5 + side * (0.2 + Math.random() * 0.25), y: 0.28 + Math.random() * 0.3, px: -9999, py: -9999, size: 0, visible: false };
    if (B) t.h = norm([B.f[0], B.f[1], 0]);            // כיוון המבט האופקי ברגע ההופעה — המטרה מקובעת ביחס אליו
    targets.push(t);
  }
  function remove(t, popped) {
    targets = targets.filter(x => x !== t);
    if (popped) { t.el.classList.add('pop'); setTimeout(() => { t.el.remove(); pool.push(t.el); }, 200); }
    else { t.el.remove(); pool.push(t.el); }
  }
  function startWave(n) {
    S.wave = n; cfg = waveConfig(n); toSpawn = cfg.total; spawnIn = 0.4; breakIn = 0;
    if (n > 1) audio.wave();
    say('גל ' + n, 1300);
    onWave(n); onChange(S);
  }
  function setCombo(c) { S.combo = c; S.mult = Math.min(MAX_MULT, 1 + Math.floor(c / 3)); comboAge = 0; }

  function frame(ts) {
    if (!running) return;
    const dt = paused ? 0 : Math.min(0.05, (ts - lastTs) / 1000 || 0); lastTs = ts;
    const zoom = getZoom(), W = innerWidth, H = innerHeight, focal = Math.max(W, H) * 0.85 * zoom, B = basis();
    const f = B ? null : flow.step(ts);
    if (B && !gyro) { gyro = true; }
    // גלים: הופעת מטרות, הפסקה קצרה בין גל לגל
    if (dt > 0) {
      if (breakIn > 0) { breakIn -= dt; if (breakIn <= 0) startWave(S.wave + 1); }
      else if (toSpawn > 0 && targets.length < cfg.concurrent) { spawnIn -= dt; if (spawnIn <= 0) { spawn(); toSpawn--; spawnIn = cfg.interval; } }
      else if (toSpawn === 0 && targets.length === 0 && S.wave > 0) { breakIn = 2.2; say('גל ' + S.wave + ' הושלם!', 1500); }
      if (S.combo > 0) { comboAge += dt; if (comboAge > COMBO_TIMEOUT) { setCombo(0); onChange(S); } }
    }
    const off = [];
    for (const t of targets.slice()) {
      t.age += dt; t.size = Math.min(W, H) * 0.3 * t.T.size * zoom;
      const osc = Math.sin(t.phase + t.age * t.T.speed * cfg.speed), osc2 = Math.sin(t.phase * 1.7 + t.age * t.T.speed * cfg.speed * 1.3);
      let dx = 0, dy = 0;
      if (B) {
        if (!t.h) {             // החיישן התחיל לעבוד באמצע: מקבעים את המטרה בעולם במקום שבו היא נראית עכשיו
          t.h = norm([B.f[0], B.f[1], 0]); t.yaw = Math.atan((t.x - 0.5) * W / (focal / zoom)) * 180 / Math.PI; t.pitch = -Math.atan((t.y - 0.5) * H / (focal / zoom)) * 180 / Math.PI;
        }
        const yaw = (t.yaw + osc * t.T.amp) * Math.PI / 180, pitch = (t.pitch + osc2 * t.T.amp * 0.4) * Math.PI / 180, hr = [t.h[1], -t.h[0], 0];
        const d = norm([t.h[0] * Math.cos(yaw) + hr[0] * Math.sin(yaw), t.h[1] * Math.cos(yaw) + hr[1] * Math.sin(yaw), Math.tan(pitch)]);
        const z = dot(d, B.f), rx = dot(d, B.r), uy = dot(d, B.u);
        if (z > 0.12) { t.px = W / 2 + rx / z * focal; t.py = H / 2 - uy / z * focal; } else { t.px = t.py = -9999; }
        dx = rx; dy = -uy; if (z <= 0.12 && Math.abs(dx) < 0.05) dx = 0.05;
      } else {
        if (f && dt > 0) { t.x += f.x; t.y += f.y; }
        if (t.x < -1.2 || t.x > 2.2 || t.y < -1 || t.y > 2) { t.x = 0.5 + (t.x < 0.5 ? -1 : 1) * 0.35; t.y = 0.4; }   // התרחקה מדי: מחזירים לקרבת המסך
        const ox = osc * t.T.amp * 0.006, oy = osc2 * t.T.amp * 0.004;
        t.px = W / 2 + (t.x + ox - 0.5) * W * zoom; t.py = H / 2 + (t.y + oy - 0.5) * H * zoom;
        dx = t.px - W / 2; dy = t.py - H / 2;
      }
      t.visible = t.px > -t.size * 0.3 && t.px < W + t.size * 0.3 && t.py > -t.size * 0.3 && t.py < H + t.size * 0.3;
      if (!t.visible) off.push({ dx, dy, danger: t.type === 'attacker' });
      t.el.style.width = t.size + 'px';
      t.el.style.transform = `translate(${t.px - t.size / 2}px, ${t.py - t.size * 0.43}px)`;
      // מטרה תוקפת: טעינה חזותית, ואם לא הושמדה בזמן — פוגעת בשחקן
      if (t.type === 'attacker' && dt > 0) {
        t.charge -= dt; const p = 1 - Math.max(0, t.charge) / cfg.charge;
        t.el.style.setProperty('--p', p.toFixed(3));
        if (p > 0.7 && !t.warned) { t.warned = true; t.el.classList.add('hot'); audio.warn(); }
        if (t.charge <= 0) {
          S.hp = Math.max(0, S.hp - ATTACK_DAMAGE); setCombo(0); audio.hurt(); onDamage(S.hp); remove(t, true); onChange(S);
          if (S.hp <= 0) { end(); return; }
        }
      }
    }
    off.sort((a, b) => (b.danger ? 1 : 0) - (a.danger ? 1 : 0));
    fx.arrows(off);
    raf = requestAnimationFrame(frame);
  }
  function end() {
    running = false; cancelAnimationFrame(raf); fx.arrows([]);
    if (S.score > S.best) { S.best = S.score; try { localStorage.setItem('arBest', String(S.best)); } catch (e) {} }
    for (const t of targets.slice()) remove(t, false);
    onEnd(S);
  }

  return {
    state: S,
    usesGyro: () => !!basis(),
    start() {
      for (const t of targets.slice()) remove(t, false);
      Object.assign(S, { wave: 0, score: 0, combo: 0, mult: 1, hp: 100, kills: 0 });
      running = true; paused = false; gyro = false; flow.reset(); lastTs = performance.now();
      startWave(1);
      cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    },
    stop() { running = false; cancelAnimationFrame(raf); for (const t of targets.slice()) remove(t, false); fx.arrows([]); },
    pause(p) { paused = !!p; },
    // לבדיקות אוטומטיות בלבד: מביא את המטרה הראשונה אל הכוונת
    debugCenter() { const t = targets[0]; if (!t) return null; t.x = 0.5; t.y = 0.5; t.yaw = 0; t.pitch = 0; t.phase = 0; t.age = 0; t.T = Object.assign({}, t.T, { amp: 0 }); return t.type; },
    debugCount: () => targets.length,
    // ירייה: בודקים אם הכוונת (מרכז המסך) על מטרה. מחזיר true בפגיעה.
    shot() {
      if (!running) return false;
      const W = innerWidth, H = innerHeight;
      let hit = null, bd = Infinity;
      for (const t of targets) {
        const ex = Math.abs(t.px - W / 2), ey = Math.abs(t.py - H / 2);
        if (ex < t.size * 0.52 && ey < t.size * 0.48) { const d = ex + ey; if (d < bd) { bd = d; hit = t; } }
      }
      if (!hit) { if (S.combo) { setCombo(0); onChange(S); } return false; }
      setCombo(S.combo + 1);
      const pts = hit.T.points * S.mult; S.score += pts; S.kills++;
      fx.hitmarker(true); fx.burst(hit.px, hit.py, hit.T.color); fx.score(hit.px, hit.py - hit.size * 0.4, '+' + pts + (S.mult > 1 ? ' x' + S.mult : ''), hit.T.color);
      audio.hit(); audio.kill();
      remove(hit, true); onChange(S);
      return true;
    }
  };
}
