// אפקטים חזותיים קלים מעל תמונת המצלמה: סימן פגיעה, ניקוד קופץ, חלקיקים, כוונת דינמית וחצי כיוון.
// כל האלמנטים נוצרים פעם אחת וממוחזרים (pooling) — בלי יצירה ומחיקה בזמן משחק.
export function createFx(stage, cross) {
  const css = document.createElement('style');
  css.textContent = `
  #fxLayer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  #fxCanvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  #hitx { position: absolute; left: 50%; top: 50%; width: 34px; height: 34px; margin: -17px 0 0 -17px; opacity: 0; }
  #hitx::before, #hitx::after { content: ''; position: absolute; left: 16px; top: -2px; width: 3px; height: 38px; background: #fff; border-radius: 2px; box-shadow: 0 0 3px #000; }
  #hitx::before { transform: rotate(45deg); } #hitx::after { transform: rotate(-45deg); }
  #hitx.kill::before, #hitx.kill::after { background: #ff3b30; }
  #hitx.on { animation: hitx .12s ease-out; }
  #hitx.kill.on { animation-duration: .22s; }
  @keyframes hitx { 0% { opacity: 1; transform: scale(1.5); } 100% { opacity: 0; transform: scale(.85); } }
  .fxScore { position: absolute; left: 0; top: 0; font-weight: 800; font-size: 22px; color: #ffd23f; text-shadow: 0 2px 4px #000; opacity: 0; white-space: nowrap; will-change: transform, opacity; direction: ltr; }
  .fxScore.on { animation: fxScore .8s ease-out forwards; }
  @keyframes fxScore { 0% { opacity: 0; margin-top: 0; } 12% { opacity: 1; } 100% { opacity: 0; margin-top: -70px; } }
  .fxArrow { position: absolute; left: 0; top: 0; width: 0; height: 0; opacity: 0; transition: opacity .15s;
    border-left: 11px solid transparent; border-right: 11px solid transparent; border-bottom: 20px solid #ffd23f; filter: drop-shadow(0 1px 3px #000); will-change: transform; }
  .fxArrow.danger { border-bottom-color: #ff3b30; }
  .fxArrow.on { opacity: .85; }`;
  document.head.appendChild(css);

  const layer = document.createElement('div'); layer.id = 'fxLayer';
  const canvas = document.createElement('canvas'); canvas.id = 'fxCanvas';
  const hitx = document.createElement('div'); hitx.id = 'hitx';
  layer.append(canvas, hitx);
  const scores = [], arrows = [];
  for (let i = 0; i < 8; i++) { const e = document.createElement('div'); e.className = 'fxScore'; layer.appendChild(e); scores.push(e); }
  for (let i = 0; i < 4; i++) { const e = document.createElement('div'); e.className = 'fxArrow'; layer.appendChild(e); arrows.push(e); }
  stage.insertBefore(layer, cross);
  let scoreIdx = 0;

  /* ---------- חלקיקים: מאגר קבוע על קנבס אחד ---------- */
  const g = canvas.getContext('2d'), N = 90;
  const P = { x: new Float32Array(N), y: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N), life: new Float32Array(N), size: new Float32Array(N), color: new Array(N).fill('#fff') };
  let alive = 0, next = 0, raf = 0, last = 0, dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  }
  window.addEventListener('resize', resize); resize();
  function tick(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    alive = 0;
    for (let i = 0; i < N; i++) {
      if (P.life[i] <= 0) continue;
      P.life[i] -= dt * 1.9; if (P.life[i] <= 0) continue;
      P.vy[i] += 700 * dt; P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt;
      g.globalAlpha = Math.min(1, P.life[i] * 1.6); g.fillStyle = P.color[i];
      const s = P.size[i] * (0.4 + P.life[i] * 0.6); g.fillRect(P.x[i] - s / 2, P.y[i] - s / 2, s, s);
      alive++;
    }
    g.globalAlpha = 1;
    raf = alive ? requestAnimationFrame(tick) : 0;      // הלולאה רצה רק כשיש חלקיקים חיים
  }
  function burst(x, y, color, count = 18) {
    for (let k = 0; k < count; k++) {
      const i = next; next = (next + 1) % N;
      const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 320;
      P.x[i] = x; P.y[i] = y; P.vx[i] = Math.cos(a) * sp; P.vy[i] = Math.sin(a) * sp - 140;
      P.life[i] = 0.6 + Math.random() * 0.4; P.size[i] = 4 + Math.random() * 6; P.color[i] = Math.random() < 0.3 ? '#fff' : color;
    }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  let kickTimer = 0;
  return {
    resize,
    // הבזק X קצר על הכוונת (~120ms); בהשמדה הוא אדום ומעט ארוך יותר
    hitmarker(kill) { hitx.classList.toggle('kill', !!kill); restart(hitx, 'on'); },
    // ניקוד שקופץ מהמקום שבו נפגעה המטרה
    score(x, y, text, color) {
      const e = scores[scoreIdx]; scoreIdx = (scoreIdx + 1) % scores.length;
      e.textContent = text; e.style.color = color || '#ffd23f';
      e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      restart(e, 'on');
    },
    burst,
    // הכוונת מתרחבת בכל ירייה ונסגרת חזרה חלק
    crossKick(amount = 1.45) {
      cross.style.transition = 'none'; cross.style.scale = String(amount);
      clearTimeout(kickTimer);
      kickTimer = setTimeout(() => { cross.style.transition = 'scale .2s ease-out, opacity .14s'; cross.style.scale = '1'; }, 24);
    },
    // חצים בשולי המסך למטרות שמחוץ לפריים. list: [{ dx, dy, danger }] — כיוון המטרה ביחס למרכז המסך
    arrows(list) {
      const W = innerWidth, H = innerHeight, m = 26;
      for (let i = 0; i < arrows.length; i++) {
        const a = arrows[i], t = list[i];
        if (!t) { a.classList.remove('on'); continue; }
        const ang = Math.atan2(t.dy, t.dx), c = Math.cos(ang), s = Math.sin(ang);
        const k = Math.min((W / 2 - m) / Math.max(1e-6, Math.abs(c)), (H / 2 - m) / Math.max(1e-6, Math.abs(s)));
        a.style.transform = `translate(${W / 2 + c * k - 11}px, ${H / 2 + s * k - 10}px) rotate(${ang + Math.PI / 2}rad)`;
        a.classList.toggle('danger', !!t.danger); a.classList.add('on');
      }
    },
    clear() { for (const a of arrows) a.classList.remove('on'); P.life.fill(0); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); }
  };
}
