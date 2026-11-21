// Site music: always starts muted (browsers block autoplay with sound, and so do we).
// The page's track comes from <html data-music> (studio › photos & music). The visitor's choice is
// remembered; if they turned sound on before, it resumes on their first tap or key on the next page.
const KEY = 'ay.sound';
const store = {
  get: () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      localStorage.setItem(KEY, v);
    } catch {}
  },
};

export function initMusic() {
  let cfg = null;
  try {
    cfg = JSON.parse(document.documentElement.dataset.music || 'null');
  } catch {}
  if (!cfg || !cfg.src) return;
  let btns = [...document.querySelectorAll('[data-sound]')];
  if (!btns.length) {
    // Pages without a spine get one small floating button.
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'snd-float';
    b.setAttribute('data-sound', '');
    b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path class="snd-on" d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/><path class="snd-off" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
    const st = document.createElement('style');
    st.textContent = '.snd-float{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:40;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,255,255,.35);background:rgba(0,0,0,.72);color:#FFFC00;display:grid;place-items:center;cursor:pointer}.snd-float .snd-on,.snd-float[aria-pressed="true"] .snd-off{display:none}.snd-float[aria-pressed="true"] .snd-on{display:inline}.snd-float:focus-visible{outline:2px solid #FFFC00;outline-offset:2px}';
    document.head.append(st);
    document.body.append(b);
    btns = [b];
  }
  let audio = null;
  const label = (on) => {
    for (const b of btns) {
      b.hidden = false;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? `mute music (${cfg.name || 'track'})` : 'play music');
    }
  };
  const play = async () => {
    audio ||= Object.assign(new Audio(cfg.src), { loop: !!cfg.loop, preload: 'none', volume: Math.max(0, Math.min(1, (cfg.volume ?? 60) / 100)) });
    try {
      await audio.play();
      label(true);
      store.set('on');
    } catch {
      label(false);
    }
  };
  const pause = () => {
    audio?.pause();
    label(false);
    store.set('off');
  };
  label(false);
  for (const b of btns) b.addEventListener('click', () => (audio && !audio.paused ? pause() : play()));
  if (store.get() === 'on') {
    const resume = (e) => {
      if (e.target.closest?.('[data-sound]')) return;
      removeEventListener('pointerdown', resume);
      removeEventListener('keydown', resume);
      play();
    };
    addEventListener('pointerdown', resume);
    addEventListener('keydown', resume);
  }
}
