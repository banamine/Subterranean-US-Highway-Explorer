// js/video-player.js: CurtainVideoPlayer (YouTube embeds only)
// - Black curtain over the embed while it loads; playback starts at startAt
// - The curtain fades out once playback has actually started
// - Unmuted play on user gesture; muted fallback with a "Click to unmute" button
// - Black closing screen shortly before endAt and at the end; stream is paused
//   after the fade. destroy() removes the embed so no audio keeps running.
// - If the embed fails or never starts, the curtain shows a message and calls onFailed.

const YT_API = 'https://www.youtube.com/iframe_api';
const scripts = new Map();

function loadYouTube() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (!scripts.has('yt')) {
    scripts.set('yt', new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(window.YT); };
      const s = document.createElement('script');
      s.src = YT_API;
      s.async = true;
      s.onerror = () => { scripts.delete('yt'); s.remove(); rej(new Error('YouTube API did not load')); };
      document.head.appendChild(s);
    }));
  }
  return scripts.get('yt');
}

function youTubeId(url) {
  const m = String(url || '').match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/);
  if (!m) throw new Error('Not a YouTube URL: ' + url);
  return m[1];
}

const CSS = `
.cvp{color:#fff;font:14px system-ui,sans-serif;width:100%}
.cvp-frame{position:relative;width:100%;aspect-ratio:16/9;background:#000;overflow:hidden}
.cvp-stage{position:absolute;inset:0}
.cvp-stage>div,.cvp-stage iframe{width:100%;height:100%;border:0;display:block}
.cvp-curtain{position:absolute;inset:0;z-index:2;background:#000;display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none}
.cvp-curtain.is-on{opacity:1;pointer-events:auto}
.cvp-center{display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center;padding:16px}
.cvp-center button,.cvp-overlay-btn{background:#111;color:#fff;border:1px solid #555;border-radius:6px;padding:8px 16px;cursor:pointer;font:inherit}
.cvp-center button:hover,.cvp-overlay-btn:hover{background:#222}
.cvp-overlay-btn{position:absolute;left:50%;bottom:12%;transform:translateX(-50%);z-index:4}
.cvp-hidden{display:none!important}
.cvp-status{font-size:12px;opacity:.8;padding:6px 2px}
`;

let cssInjected = false;
function injectCss() {
  if (cssInjected) return;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  cssInjected = true;
}

export class CurtainVideoPlayer {
  // options: { url, startAt=3, endAt=null, closeLead=3, readyTimeout=8000,
  //            revealDelay=300, fadeMs=600, onFailed=null, onClose=null }
  constructor(container, options = {}) {
    if (!container) throw new Error('container required');
    this.opts = {
      startAt: 3,
      endAt: null,
      closeLead: 3,
      readyTimeout: 8000,
      revealDelay: 300,
      fadeMs: 600,
      onFailed: null,
      onClose: null,
      ...options,
    };
    this.id = youTubeId(this.opts.url);
    this.el = container;
    this.p = null;
    this.ready = false;
    this.playing = false;
    this.revealed = false;
    this.wantsPlay = false;
    this.closingStarted = false;
    this.ended = false;
    this.destroyed = false;
    this.failed = false;
    this.timers = new Set();
    this.waiters = [];
    this.pollTimer = null;
    this.buildDom();
    this.start();
  }

  buildDom() {
    injectCss();
    this.el.classList.add('cvp');
    this.el.innerHTML = `
      <div class="cvp-frame">
        <div class="cvp-stage"></div>
        <div class="cvp-curtain">
          <div class="cvp-center">
            <span class="cvp-msg"></span>
            <button type="button" class="cvp-play">&#9654; Play</button>
            <button type="button" class="cvp-replay cvp-hidden">&#8634; Replay</button>
            <button type="button" class="cvp-close cvp-hidden">Close</button>
          </div>
        </div>
        <button type="button" class="cvp-overlay-btn cvp-unmute cvp-hidden">&#128266; Click to unmute</button>
      </div>
      <div class="cvp-status"></div>`;
    const q = s => this.el.querySelector(s);
    this.mount = q('.cvp-stage');
    this.curtain = q('.cvp-curtain');
    this.msg = q('.cvp-msg');
    this.btnPlay = q('.cvp-play');
    this.btnUnmute = q('.cvp-unmute');
    this.btnReplay = q('.cvp-replay');
    this.btnClose = q('.cvp-close');
    this.statusEl = q('.cvp-status');
    this.curtain.style.transition = `opacity ${this.opts.fadeMs}ms ease`;
    this.btnPlay.onclick = () => this.requestPlay();
    this.btnUnmute.onclick = () => {
      if (this.p) this.p.unMute();
      this.btnUnmute.classList.add('cvp-hidden');
      this.setStatus('Sound on');
    };
    this.btnReplay.onclick = () => this.replay();
    this.btnClose.onclick = () => this.close();
  }

  setStatus(t) { if (this.statusEl) this.statusEl.textContent = t; }

  // mode: 'loading' | 'start' | 'hidden' | 'closing' | 'error'
  setCurtain(mode, msg = '') {
    if (this.destroyed) return;
    this.curtain.classList.toggle('is-on', mode !== 'hidden');
    this.msg.textContent = msg;
    this.btnPlay.classList.toggle('cvp-hidden', mode !== 'start');
    const atEnd = mode === 'closing' && this.ended;
    this.btnReplay.classList.toggle('cvp-hidden', !atEnd);
    this.btnClose.classList.toggle('cvp-hidden', !(atEnd || mode === 'error'));
  }

  clearTimers() {
    this.timers.forEach(t => clearTimeout(t));
    this.timers.clear();
    this.waiters = [];
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  // ---- embed lifecycle ----

  async start() {
    const readyTimer = this.later(() => this.fail('timed out loading'), this.opts.readyTimeout);
    this.setCurtain('loading', 'Loading…');
    this.setStatus('Loading YouTube…');
    try {
      const YT = await loadYouTube();
      if (this.destroyed) return;
      const inner = document.createElement('div');
      this.mount.appendChild(inner);
      const playerVars = {
        start: Math.floor(this.opts.startAt),
        rel: 0,
        playsinline: 1,
        enablejsapi: 1,
      };
      if (this.opts.endAt != null) playerVars.end = Math.floor(this.opts.endAt);
      // origin must be a real http(s) origin; under file:// YouTube returns error 153.
      if (/^https?:/.test(location.protocol)) playerVars.origin = location.origin;
      this.p = new YT.Player(inner, {
        width: '100%', height: '100%', videoId: this.id, playerVars,
        events: {
          onReady: () => {
            this.clearTimer(readyTimer);
            this.ready = true;
            this.pollTimer = setInterval(() => this.tick(), 250);
            if (this.wantsPlay) this.attemptPlay();
            else { this.setCurtain('start'); this.setStatus('Ready'); }
          },
          onStateChange: e => {
            if (e.data === 1) this.onPlaying();
            else if (e.data === 0) this.onEnded();
          },
          onError: e => this.fail('YouTube error ' + e.data),
        },
      });
    } catch (e) {
      this.fail(e.message || 'failed to start');
    }
  }

  clearTimer(t) { clearTimeout(t); this.timers.delete(t); }

  tick() {
    if (!this.p || !this.p.getCurrentTime || this.destroyed) return;
    const t = this.p.getCurrentTime();
    const d = this.opts.endAt != null ? this.opts.endAt : this.p.getDuration();
    this.onTime(t, d);
  }

  fail(msg) {
    if (this.destroyed || this.failed) return;
    this.failed = true;
    this.clearTimers();
    this.setCurtain('error', 'Video unavailable here.');
    this.setStatus(`Could not play embed (${msg}).`);
    if (this.opts.onFailed) this.opts.onFailed(msg);
  }

  // ---- playback ----

  requestPlay() {
    if (this.destroyed || this.failed) return;
    this.wantsPlay = true;
    if (!this.ready) { this.setCurtain('loading', 'Loading…'); return; }
    this.attemptPlay();
  }

  // Unmuted first (runs inside the user's click); muted fallback if blocked.
  async attemptPlay() {
    if (!this.p || this.destroyed) return;
    this.setCurtain('loading', 'Starting…');
    this.setStatus('Starting playback…');
    this.p.unMute();
    this.p.playVideo();
    const started = await this.waitPlaying(1500);
    if (this.destroyed) return;
    if (!started) {
      this.p.mute();
      this.p.playVideo();
      this.btnUnmute.classList.remove('cvp-hidden');
      this.setStatus('Browser blocked sound. Playing muted.');
    }
    const ok = await this.waitPlaying(this.opts.readyTimeout);
    if (!ok && !this.destroyed) this.fail('playback did not start');
  }

  waitPlaying(ms) {
    if (this.playing) return Promise.resolve(true);
    return new Promise(res => {
      let t = null;
      const done = () => { if (t) this.clearTimer(t); res(true); };
      t = this.later(() => {
        this.waiters = this.waiters.filter(w => w !== done);
        res(false);
      }, ms);
      this.waiters.push(done);
    });
  }

  onPlaying() {
    if (this.destroyed || this.ended) return;
    this.playing = true;
    const w = this.waiters;
    this.waiters = [];
    w.forEach(f => f());
    this.setStatus('Playing');
    if (!this.revealed) {
      this.revealed = true;
      this.later(() => { if (!this.destroyed && !this.closingStarted) this.setCurtain('hidden'); }, this.opts.revealDelay);
    }
  }

  onTime(t, d) {
    if (this.ended || !d || !isFinite(d)) return;
    if (this.opts.endAt != null && t >= this.opts.endAt) { this.onEnded(); return; }
    if (!this.closingStarted && t > 0 && d - t <= this.opts.closeLead) {
      this.closingStarted = true;
      this.setCurtain('closing');
    }
  }

  onEnded() {
    if (this.ended || this.destroyed) return;
    this.playing = false;
    this.ended = true;
    this.closingStarted = true;
    this.setCurtain('closing');
    this.setStatus('Finished');
    this.later(() => { if (this.p) this.p.pauseVideo(); }, this.opts.fadeMs);
  }

  replay() {
    if (!this.p || this.destroyed) return;
    this.ended = false;
    this.closingStarted = false;
    this.playing = false;
    this.revealed = false;
    this.p.seekTo(this.opts.startAt, true);
    this.attemptPlay();
  }

  // ---- closing and cleanup ----

  close() {
    if (this.destroyed) return;
    this.setCurtain('closing');
    this.setStatus('Closing…');
    this.later(() => this.destroy(), this.opts.fadeMs);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearTimers();
    try { if (this.p && this.p.destroy) this.p.destroy(); } catch (e) { /* already gone */ }
    this.p = null;
    this.el.innerHTML = '';
    this.el.classList.remove('cvp');
    if (this.opts.onClose) this.opts.onClose();
  }
}
