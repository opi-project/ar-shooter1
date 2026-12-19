// כל צלילי המשחק בסינתזה (Web Audio API), בלי קבצים חיצוניים.
// ה-AudioContext נפתח בלחיצה הראשונה (unlock) כדי לעבוד ב-iOS Safari.
export function createAudio() {
  let ctx = null, master = null, noise = null;

  function unlock() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
        // מאגר רעש אחד שנוצר פעם אחת ומשמש את כל היריות
        const len = Math.floor(ctx.sampleRate * 0.5); noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') ctx.resume();
    } catch (e) { ctx = null; }
  }
  function tone(freq, when, dur, type, vol, endFreq) {
    if (!ctx) return;
    const t = ctx.currentTime + (when || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(vol == null ? 0.25 : vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function burst(when, dur, vol, lpFrom, lpTo, rate) {
    if (!ctx) return;
    const t = ctx.currentTime + (when || 0), src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = rate || 1;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(lpFrom, t); lp.frequency.exponentialRampToValueAtTime(lpTo, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(lp); lp.connect(g); g.connect(master); src.start(t, Math.random() * 0.2, dur + 0.02);
  }
  // אופי שונה לכל נשק: [אורך, עוצמה, מסנן התחלתי, תדר החבטה]
  const SHOT = { pistol: [0.2, 0.8, 6500, 190], carbine: [0.24, 0.9, 5200, 150], ak: [0.3, 1.0, 4200, 120] };

  return {
    unlock,
    get ready() { return !!ctx; },
    // ירייה, עם שינוי גובה אקראי קטן (0.94–1.06) כדי שירי רצוף לא יישמע מכני
    shot(weapon) {
      const [len, vol, lp, thump] = SHOT[weapon] || SHOT.carbine, p = 0.94 + Math.random() * 0.12;
      burst(0, len / p, vol, lp * p, 450, p);
      tone(thump * p, 0, 0.16, 'sine', 0.75, 38);
      tone(2400 * p, 0, 0.018, 'square', 0.12);
    },
    hit() { tone(1900, 0, 0.03, 'square', 0.16); tone(2600, 0.028, 0.04, 'square', 0.13); },          // סימן פגיעה חד
    kill() { tone(700, 0, 0.07, 'triangle', 0.35, 1400); tone(1400, 0.07, 0.12, 'triangle', 0.3, 2100); burst(0, 0.18, 0.3, 3000, 600, 1.3); },   // השמדת מטרה
    empty() { tone(1100, 0, 0.018, 'square', 0.2); tone(320, 0.02, 0.03, 'triangle', 0.22); },         // קליק ריק
    reload(ms) {                                                                                        // מחסנית יוצאת, נכנסת, דריכה
      const s = (ms || 2000) / 1000;
      tone(420, s * 0.2, 0.04, 'square', 0.2); burst(s * 0.2, 0.05, 0.2, 2500, 800);
      tone(620, s * 0.62, 0.05, 'square', 0.22); tone(280, s * 0.63, 0.08, 'sine', 0.4); burst(s * 0.62, 0.06, 0.25, 3000, 700);
      tone(900, s * 0.85, 0.03, 'square', 0.2); burst(s * 0.86, 0.05, 0.22, 4000, 1200);
    },
    swap() { tone(500, 0, 0.04, 'square', 0.18); tone(760, 0.08, 0.04, 'square', 0.18); },
    wave() { tone(520, 0, 0.12, 'sine', 0.35); tone(780, 0.12, 0.12, 'sine', 0.35); tone(1040, 0.24, 0.2, 'sine', 0.35); },
    warn() { tone(880, 0, 0.06, 'square', 0.14); },                                                    // מטרה תוקפת עומדת לירות
    hurt() { tone(130, 0, 0.22, 'sawtooth', 0.5, 55); burst(0, 0.15, 0.4, 1200, 300); },
    over() { tone(660, 0, 0.15, 'sine', 0.4); tone(440, 0.16, 0.3, 'sine', 0.4); },
    win() { tone(660, 0, 0.15, 'sine', 0.4); tone(880, 0.16, 0.25, 'sine', 0.4); }
  };
}
