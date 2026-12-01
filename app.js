'use strict';

/* ======================= 工具 ======================= */
const $ = (s) => document.querySelector(s);
const p2 = (n) => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

const fmt = {
  clock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${p2(m)}:${p2(x)}` : `${m}:${p2(x)}`;
  },
  countdown(remaining) { return fmt.clock(Math.ceil(remaining)); },
  short(s) {
    const m = Math.floor(s / 60), x = s % 60;
    if (!m) return `${x}秒`;
    if (!x) return `${m}分`;
    return `${m}分${x}秒`;
  },
  precise(t) {
    const cs = Math.floor(Math.max(0, t) * 100);
    const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, s = Math.floor(cs / 100) % 60, c = cs % 100;
    return (h ? `${h}:${p2(m)}` : p2(m)) + `:${p2(s)}.${p2(c)}`;
  },
};

const storage = {
  load(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem('wt.' + key)); return v ?? fallback; }
    catch { return fallback; }
  },
  save(key, value) { localStorage.setItem('wt.' + key, JSON.stringify(value)); },
};

/* ======================= 訓練資料 ======================= */
const PHASE = {
  prepare:  { title: '準備',     color: '#ff9500' },
  work:     { title: '運動',     color: '#ff3b30' },
  rest:     { title: '休息',     color: '#007aff' },
  setRest:  { title: '組間休息', color: '#5856d6' },
  cooldown: { title: '緩和',     color: '#30b0c7' },
};
const DONE_COLOR = '#34c759';
const ACCENT = '#ff5530';

function makeWorkout(name, prepare = 10, work = 30, rest = 10, rounds = 8, sets = 1, setRest = 60, cooldown = 0) {
  return { id: uid(), name, prepare, work, rest, rounds, sets, setRest, cooldown };
}
const defaultWorkouts = () => [
  makeWorkout('Tabata', 10, 20, 10, 8),
  makeWorkout('HIIT 45/15', 10, 45, 15, 10),
  makeWorkout('EMOM 10 分鐘', 10, 60, 0, 10),
  makeWorkout('核心訓練', 10, 30, 10, 6, 3, 60, 60),
];

/** 展開成依序執行的階段 [{kind, d(秒), round, set}] */
function expand(w) {
  const out = [];
  if (w.prepare > 0) out.push({ kind: 'prepare', d: w.prepare, round: 0, set: 1 });
  for (let s = 1; s <= Math.max(1, w.sets); s++) {
    for (let r = 1; r <= Math.max(1, w.rounds); r++) {
      if (w.work > 0) out.push({ kind: 'work', d: w.work, round: r, set: s });
      if (r < w.rounds) {
        if (w.rest > 0) out.push({ kind: 'rest', d: w.rest, round: r, set: s });
      } else if (s < w.sets) {
        if (w.setRest > 0) out.push({ kind: 'setRest', d: w.setRest, round: r, set: s });
        else if (w.rest > 0) out.push({ kind: 'rest', d: w.rest, round: r, set: s });
      }
    }
  }
  if (w.cooldown > 0) out.push({ kind: 'cooldown', d: w.cooldown, round: w.rounds, set: w.sets });
  return out;
}
const totalOf = (w) => expand(w).reduce((a, p) => a + p.d, 0);
function summary(w) {
  let t = `${fmt.short(w.work)} 運動`;
  if (w.rest > 0) t += ` · ${fmt.short(w.rest)} 休息`;
  t += ` · ${w.rounds} 回合`;
  if (w.sets > 1) t += ` × ${w.sets} 組`;
  return t;
}
function phaseStrip(container, w) {
  container.replaceChildren();
  const phases = expand(w);
  const total = Math.max(1, phases.reduce((a, p) => a + p.d, 0));
  for (const p of phases) {
    container.append(el('i', { style: `flex:${p.d / total};background:${PHASE[p.kind].color}` }));
  }
}

let workouts = storage.load('workouts', null) || defaultWorkouts();
const saveWorkouts = () => storage.save('workouts', workouts);

const settings = Object.assign(
  { sound: true, beeps: true, voice: true, haptics: true, keepAwake: true },
  storage.load('settings', {})
);

/* ======================= 提示：嗶聲／語音／震動 ======================= */
const Feedback = {
  ctx: null,
  voice: null,
  speechUnlocked: false,

  /** 必須在使用者點擊時呼叫一次（iOS 限制） */
  unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'transient'; } catch {}
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume();
    if ('speechSynthesis' in window && !this.speechUnlocked) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
      this.speechUnlocked = true;
    }
  },

  pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = speechSynthesis.getVoices();
    return voices.find((v) => v.lang === 'zh-TW') ||
           voices.find((v) => v.lang.replace('_', '-').startsWith('zh-TW')) ||
           voices.find((v) => v.lang.startsWith('zh')) || null;
  },

  tones(list) {
    if (!settings.sound || !this.ctx) return;
    if (this.ctx.state !== 'running') this.ctx.resume();
    let t = this.ctx.currentTime + 0.03;
    for (const [freq, dur] of list) {
      if (freq > 0) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.5, t + 0.01);
        gain.gain.setValueAtTime(0.5, t + dur - 0.02);
        gain.gain.linearRampToValueAtTime(0, t + dur);
        osc.connect(gain).connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      }
      t += dur;
    }
  },

  say(text) {
    if (!settings.voice || !text || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW';
    this.voice = this.voice || this.pickVoice();
    if (this.voice) u.voice = this.voice;
    setTimeout(() => speechSynthesis.speak(u), 250);
  },

  vibrate(pattern) {
    if (settings.haptics && navigator.vibrate) navigator.vibrate(pattern);
  },

  tick() {
    if (!settings.beeps) return;
    this.tones([[880, 0.1]]);
    this.vibrate(30);
  },
  phase(kind, text) {
    if (kind === 'work') this.tones([[1320, 0.16], [0, 0.06], [1320, 0.32]]);
    else this.tones([[660, 0.4]]);
    this.vibrate(120);
    this.say(text);
  },
  finished(text) {
    this.tones([[880, 0.15], [0, 0.05], [1100, 0.15], [0, 0.05], [1320, 0.5]]);
    this.vibrate([100, 60, 100, 60, 200]);
    this.say(text);
  },
};
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { Feedback.voice = Feedback.pickVoice(); };

/* ======================= 螢幕常亮 ======================= */
const Wake = {
  lock: null,
  async update() {
    const want = settings.keepAwake && (Run.isRunning() || SW.isRunning()) && document.visibilityState === 'visible';
    if (want && !this.lock && 'wakeLock' in navigator) {
      try {
        this.lock = await navigator.wakeLock.request('screen');
        this.lock.addEventListener('release', () => { this.lock = null; });
      } catch {}
    } else if (!want && this.lock) {
      try { await this.lock.release(); } catch {}
      this.lock = null;
    }
  },
};

/* ======================= 間歇計時引擎 ======================= */
class Engine {
  constructor(w) {
    this.w = w;
    this.phases = expand(w);
    this.total = this.phases.reduce((a, p) => a + p.d, 0);
    this.rewind();
  }
  rewind() {
    this.state = 'idle';
    this.i = 0;
    this.rem = this.phases[0] ? this.phases[0].d : 0;
    this.end = 0;
    this.cue = -1;
  }
  get cur() { return this.phases[this.i]; }
  get next() { return this.phases[this.i + 1]; }
  get progress() {
    if (this.state === 'finished') return 1;
    const c = this.cur;
    return c ? Math.min(1, Math.max(0, 1 - this.rem / c.d)) : 0;
  }
  get totalRemaining() {
    if (this.state === 'finished') return 0;
    let r = this.rem;
    for (let j = this.i + 1; j < this.phases.length; j++) r += this.phases[j].d;
    return r;
  }

  start() {
    if (!this.phases.length) { this.state = 'finished'; return; }
    if (this.state === 'finished') this.rewind();
    if (this.state !== 'idle') return;
    this.state = 'running';
    this.end = Date.now() + this.rem * 1000;
    this.cue = -1;
    this.announce();
  }
  toggle() {
    if (this.state === 'running') this.pause();
    else if (this.state === 'paused') this.resume();
    else this.start();
  }
  pause() {
    if (this.state !== 'running') return;
    this.rem = Math.max(0, (this.end - Date.now()) / 1000);
    this.state = 'paused';
  }
  resume() {
    if (this.state !== 'paused') return;
    this.end = Date.now() + this.rem * 1000;
    this.state = 'running';
  }
  forward() { if (this.state !== 'finished') this.move(this.i + 1); }
  back() {
    if (this.state === 'finished') { this.state = 'paused'; this.move(this.phases.length - 1); return; }
    const elapsed = this.cur.d - this.rem;
    this.move(elapsed > 2 || this.i === 0 ? this.i : this.i - 1);
  }
  move(n) {
    if (n < 0) return;
    if (n >= this.phases.length) { this.finish(); return; }
    this.i = n;
    this.rem = this.phases[n].d;
    this.cue = -1;
    if (this.state === 'running') {
      this.end = Date.now() + this.rem * 1000;
      this.announce();
    }
  }
  /** 以結束時間計算：從背景回來時可能一次跨過好幾段 */
  tick() {
    if (this.state !== 'running') return;
    const now = Date.now();
    let changed = false;
    while (this.end <= now) {
      this.i++;
      if (this.i >= this.phases.length) { this.finish(); return; }
      this.end += this.phases[this.i].d * 1000;
      changed = true;
    }
    this.rem = (this.end - now) / 1000;
    if (changed) { this.cue = -1; this.announce(); }
    const s = Math.ceil(this.rem);
    if (this.cur.d > 3 && s >= 1 && s <= 3 && s !== this.cue) {
      this.cue = s;
      Feedback.tick();
    }
  }
  finish() {
    this.state = 'finished';
    this.i = Math.max(0, this.phases.length - 1);
    this.rem = 0;
    Feedback.finished(this.w.simple ? '時間到' : '訓練完成，做得好！');
  }
  announce() {
    const c = this.cur;
    if (!c) return;
    if (this.w.simple) { Feedback.phase('work', null); return; }
    let text = PHASE[c.kind].title;
    if (c.kind === 'work' && this.w.rounds > 1) text = `第${c.round}回合，運動`;
    Feedback.phase(c.kind, text);
  }
}

/* ======================= 對話框 ======================= */
function ask(title, message, buttons) {
  return new Promise((resolve) => {
    $('#dlg-title').textContent = title;
    $('#dlg-msg').textContent = message || '';
    const box = $('#dlg-buttons');
    box.replaceChildren();
    for (const [label, value, cls] of buttons) {
      box.append(el('button', {
        class: cls || '',
        onclick: () => { $('#dialog').classList.add('hidden'); resolve(value); },
      }, label));
    }
    $('#dialog').classList.remove('hidden');
  });
}

/* ======================= 計時畫面 ======================= */
const ICON_PAUSE = 'M6 5h4v14H6zM14 5h4v14h-4z';
const ICON_PLAY = 'M8 5v14l11-7z';
const RING_C = 2 * Math.PI * 88;

const Run = {
  eng: null,
  timer: null,
  lastState: null,

  isRunning() { return !!this.eng && this.eng.state === 'running'; },

  open(w) {
    Feedback.unlock();
    this.eng = new Engine(w);
    $('#run-name').textContent = w.name;
    $('#run').classList.remove('hidden');
    this.eng.start();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.update(), 50);
    this.update();
  },

  close() {
    clearInterval(this.timer);
    this.timer = null;
    this.eng = null;
    this.lastState = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    $('#run').classList.add('hidden');
    Wake.update();
  },

  async requestClose() {
    const e = this.eng;
    if (!e) return;
    if (e.state === 'finished' || e.state === 'idle') { this.close(); return; }
    const wasRunning = e.state === 'running';
    e.pause();
    this.update();
    const quit = await ask('要結束這次訓練嗎？', '', [
      ['結束訓練', true, 'danger'],
      ['繼續', false],
    ]);
    if (quit) this.close();
    else if (wasRunning) { e.resume(); this.update(); }
  },

  update() {
    const e = this.eng;
    if (!e) return;
    e.tick();
    const done = e.state === 'finished';
    const simple = !!e.w.simple;
    const c = e.cur;
    const color = done ? DONE_COLOR : simple ? ACCENT : PHASE[c.kind].color;

    const run = $('#run');
    run.style.setProperty('--phase', color);
    run.style.backgroundColor = color;
    $('#ring-fg').style.strokeDashoffset = String(RING_C * (1 - e.progress));

    $('#run-phase').textContent = done || simple ? '' : PHASE[c.kind].title;
    const time = $('#run-time');
    time.textContent = done ? (simple ? '時間到' : '完成！') : fmt.countdown(e.rem);
    time.classList.toggle('small', done || e.rem >= 3600);
    $('#run-paused').classList.toggle('hidden', e.state !== 'paused');

    // 資訊
    $('#run-info').classList.toggle('hidden', done || simple);
    if (!done && !simple) {
      $('#stat-round').classList.toggle('hidden', c.round === 0);
      $('#stat-round b').textContent = `${c.round}/${e.w.rounds}`;
      $('#stat-set').classList.toggle('hidden', e.w.sets <= 1);
      $('#stat-set b').textContent = `${c.set}/${e.w.sets}`;
      $('#stat-total b').textContent = fmt.countdown(e.totalRemaining);
      $('#total-fill').style.width = `${(1 - e.totalRemaining / Math.max(1, e.total)) * 100}%`;
      const n = e.next;
      $('#run-next').textContent = n ? `下一個：${PHASE[n.kind].title} ${fmt.clock(n.d)}` : '最後一段，加油！';
    }
    const sum = $('#run-summary');
    sum.classList.toggle('hidden', !done);
    sum.textContent = `總時間 ${fmt.clock(e.total)}`;

    // 按鈕
    $('#run-controls').classList.toggle('hidden', done);
    $('#run-done').classList.toggle('hidden', !done);
    $('#run-back').classList.toggle('hidden', simple);
    $('#run-fwd').setAttribute('aria-label', simple ? '結束' : '下一段');
    $('#toggle-path').setAttribute('d', e.state === 'running' ? ICON_PAUSE : ICON_PLAY);
    $('#run-toggle').setAttribute('aria-label', e.state === 'running' ? '暫停' : '繼續');

    if (e.state !== this.lastState) {
      this.lastState = e.state;
      Wake.update();
    }
  },
};

$('#run-close').addEventListener('click', () => Run.requestClose());
$('#run-toggle').addEventListener('click', () => { Feedback.unlock(); Run.eng?.toggle(); Run.update(); });
$('#run-fwd').addEventListener('click', () => { Run.eng?.forward(); Run.update(); });
$('#run-back').addEventListener('click', () => { Run.eng?.back(); Run.update(); });
$('#run-again').addEventListener('click', () => { Feedback.unlock(); Run.eng?.start(); Run.update(); });
$('#run-finish').addEventListener('click', () => Run.close());

/* ======================= 訓練清單 ======================= */
function renderList() {
  const list = $('#workout-list');
  list.replaceChildren();
  if (!workouts.length) {
    list.append(el('div', { class: 'empty' }, '還沒有訓練，點右上角的 ＋ 建立一個'));
    return;
  }
  for (const w of workouts) {
    const strip = el('div', { class: 'strip' });
    phaseStrip(strip, w);
    const card = el('div', { class: 'card', role: 'button', tabindex: '0', onclick: () => Run.open(w) },
      el('div', { class: 'card-top' },
        el('div', { class: 'card-play' }, svgIcon(ICON_PLAY)),
        el('div', {},
          el('div', { class: 'card-name' }, w.name),
          el('div', { class: 'card-sum' }, summary(w)))),
      strip,
      el('div', { class: 'card-foot' },
        el('span', { class: 'num' }, `⏱ ${fmt.clock(totalOf(w))}`),
        el('button', {
          class: 'card-edit',
          onclick: (ev) => { ev.stopPropagation(); Editor.open(w, false); },
        }, '編輯')));
    card.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') Run.open(w); });
    list.append(card);
  }
}

function svgIcon(d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'fill');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

$('#add-workout').addEventListener('click', () => Editor.open(makeWorkout('新訓練'), true));

/* ======================= 編輯器 ======================= */
const FIELDS = [
  { key: 'prepare',  label: '準備',     group: '#ed-time',   kind: 'prepare',  min: 0, max: 300,  time: true },
  { key: 'work',     label: '運動',     group: '#ed-time',   kind: 'work',     min: 5, max: 3600, time: true },
  { key: 'rest',     label: '休息',     group: '#ed-time',   kind: 'rest',     min: 0, max: 900,  time: true },
  { key: 'rounds',   label: '回合數',   group: '#ed-repeat', min: 1, max: 99 },
  { key: 'sets',     label: '組數',     group: '#ed-repeat', min: 1, max: 20 },
  { key: 'setRest',  label: '組間休息', group: '#ed-repeat', kind: 'setRest',  min: 0, max: 900,  time: true },
  { key: 'cooldown', label: '緩和',     group: '#ed-end',    kind: 'cooldown', min: 0, max: 900,  time: true },
];

const Editor = {
  w: null,
  isNew: false,
  rows: {},

  build() {
    for (const f of FIELDS) {
      const value = el('b');
      const stepBy = (dir) => {
        const v = this.w[f.key];
        const step = f.time ? ((dir > 0 ? v >= 60 : v > 60) ? 15 : 5) : 1;
        this.w[f.key] = Math.min(f.max, Math.max(f.min, v + dir * step));
        this.refresh();
      };
      const minus = holdButton('−', () => stepBy(-1), `減少${f.label}`);
      const plus = holdButton('+', () => stepBy(1), `增加${f.label}`);
      const label = el('span', { class: 'label-ico' },
        f.kind ? el('span', { class: 'dot', style: `background:${PHASE[f.kind].color}` }) : null,
        f.label);
      const row = el('div', { class: 'row' }, label, el('div', { class: 'stepper' }, value, minus, plus));
      $(f.group).append(row);
      this.rows[f.key] = { row, value, f };
    }
    $('#ed-name').addEventListener('input', (e) => {
      this.w.name = e.target.value;
      $('#ed-title').textContent = this.w.name || '訓練';
    });
  },

  open(w, isNew) {
    this.w = { ...w };
    this.isNew = isNew;
    $('#ed-name').value = this.w.name;
    $('#ed-title').textContent = this.w.name || '訓練';
    $('#ed-extra').classList.toggle('hidden', isNew);
    this.refresh();
    $('#editor').classList.remove('hidden');
  },

  refresh() {
    for (const { value, f, row } of Object.values(this.rows)) {
      const v = this.w[f.key];
      value.textContent = f.time ? (v === 0 ? '關閉' : fmt.clock(v)) : String(v);
      value.classList.toggle('off', !!f.time && v === 0);
      if (f.key === 'setRest') row.classList.toggle('hidden', this.w.sets <= 1);
    }
    phaseStrip($('#ed-strip'), this.w);
    $('#ed-total').textContent = fmt.clock(totalOf(this.w));
  },

  close() { $('#editor').classList.add('hidden'); },

  save() {
    if (!this.w.name.trim()) this.w.name = '未命名訓練';
    const i = workouts.findIndex((x) => x.id === this.w.id);
    if (i >= 0) workouts[i] = this.w; else workouts.push(this.w);
    saveWorkouts();
    renderList();
    this.close();
  },
};

/** 按住可連續增減 */
function holdButton(text, action, label) {
  let delay, repeat;
  const stop = () => { clearTimeout(delay); clearInterval(repeat); };
  const btn = el('button', { 'aria-label': label }, text);
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    action();
    stop();
    delay = setTimeout(() => { repeat = setInterval(action, 80); }, 400);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
  btn.addEventListener('click', (e) => { if (e.detail === 0) action(); }); // 鍵盤操作
  return btn;
}

Editor.build();
$('#ed-cancel').addEventListener('click', () => Editor.close());
$('#ed-save').addEventListener('click', () => Editor.save());
$('#editor').addEventListener('click', (e) => { if (e.target.id === 'editor') Editor.close(); });
$('#ed-dup').addEventListener('click', () => {
  const copy = { ...Editor.w, id: uid(), name: `${Editor.w.name} 副本` };
  const i = workouts.findIndex((x) => x.id === Editor.w.id);
  workouts.splice(i >= 0 ? i + 1 : workouts.length, 0, copy);
  saveWorkouts();
  renderList();
  Editor.close();
});
$('#ed-del').addEventListener('click', async () => {
  const ok = await ask(`刪除「${Editor.w.name}」？`, '刪除後無法復原', [['刪除', true, 'danger'], ['取消', false]]);
  if (!ok) return;
  workouts = workouts.filter((x) => x.id !== Editor.w.id);
  saveWorkouts();
  renderList();
  Editor.close();
});

/* ======================= 碼錶 ======================= */
const SW = {
  s: storage.load('stopwatch', { start: null, acc: 0, splits: [] }),
  raf: 0,

  isRunning() { return this.s.start != null; },
  hasStarted() { return this.isRunning() || this.s.acc > 0; },
  elapsed() { return this.s.acc + (this.s.start != null ? (Date.now() - this.s.start) / 1000 : 0); },
  save() { storage.save('stopwatch', this.s); },

  toggle() {
    if (this.isRunning()) { this.s.acc = this.elapsed(); this.s.start = null; }
    else this.s.start = Date.now();
    Feedback.vibrate(20);
    this.save();
    this.render();
    Wake.update();
  },
  left() {
    if (this.isRunning()) this.s.splits.push(this.elapsed());
    else this.s = { start: null, acc: 0, splits: [] };
    Feedback.vibrate(15);
    this.save();
    this.render();
  },

  render() {
    const running = this.isRunning();
    const left = $('#sw-left'), right = $('#sw-right');
    left.textContent = running || !this.hasStarted() ? '計圈' : '重置';
    left.disabled = !this.hasStarted();
    right.textContent = running ? '停止' : '開始';
    right.className = `round ${running ? 'red' : 'green'}`;
    this.renderLaps();
    this.frame();
    cancelAnimationFrame(this.raf);
    if (running) {
      const loop = () => { this.frame(); this.raf = requestAnimationFrame(loop); };
      this.raf = requestAnimationFrame(loop);
    }
  },

  frame() {
    const t = this.elapsed();
    $('#sw-time').textContent = fmt.precise(t);
    const cur = $('#sw-cur');
    if (cur) cur.textContent = fmt.precise(t - (this.s.splits.at(-1) || 0));
  },

  renderLaps() {
    const ol = $('#sw-laps');
    ol.replaceChildren();
    if (!this.hasStarted()) {
      ol.append(el('li', { class: 'hint' }, '按「開始」計時，執行中可按「計圈」'));
      return;
    }
    const laps = this.s.splits.map((v, i) => v - (i ? this.s.splits[i - 1] : 0));
    const best = laps.length >= 2 ? Math.min(...laps) : null;
    const worst = laps.length >= 2 ? Math.max(...laps) : null;
    ol.append(el('li', {}, el('span', {}, `第 ${laps.length + 1} 圈`), el('span', { id: 'sw-cur' })));
    for (let i = laps.length - 1; i >= 0; i--) {
      const cls = laps[i] === best ? 'best' : laps[i] === worst ? 'worst' : '';
      ol.append(el('li', { class: cls }, el('span', {}, `第 ${i + 1} 圈`), el('span', {}, fmt.precise(laps[i]))));
    }
  },
};
$('#sw-right').addEventListener('click', () => SW.toggle());
$('#sw-left').addEventListener('click', () => SW.left());

/* ======================= 倒數計時 ======================= */
const CD = {
  quick: [30, 60, 90, 180, 300, 600, 900, 1800],

  init() {
    const fill = (sel, n) => { for (let i = 0; i < n; i++) $(sel).append(el('option', { value: i }, String(i))); };
    fill('#cd-h', 24); fill('#cd-m', 60); fill('#cd-s', 60);
    for (const v of this.quick) {
      $('#cd-chips').append(el('button', { class: 'chip', 'data-v': v, onclick: () => { this.set(v); } }, fmt.short(v)));
    }
    ['#cd-h', '#cd-m', '#cd-s'].forEach((s) => $(s).addEventListener('change', () => this.refresh()));
    $('#cd-start').addEventListener('click', () => this.start());
    this.set(storage.load('countdown', 300));
  },
  total() { return +$('#cd-h').value * 3600 + +$('#cd-m').value * 60 + +$('#cd-s').value; },
  set(v) {
    $('#cd-h').value = Math.floor(v / 3600);
    $('#cd-m').value = Math.floor((v % 3600) / 60);
    $('#cd-s').value = v % 60;
    this.refresh();
  },
  refresh() {
    const t = this.total();
    document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', +c.dataset.v === t));
    $('#cd-start').disabled = t === 0;
  },
  start() {
    const t = this.total();
    if (!t) return;
    storage.save('countdown', t);
    Run.open({ id: 'countdown', name: `倒數 ${fmt.clock(t)}`, prepare: 0, work: t, rest: 0,
               rounds: 1, sets: 1, setRest: 0, cooldown: 0, simple: true });
  },
};

/* ======================= 設定 ======================= */
document.querySelectorAll('.switch').forEach((sw) => {
  sw.checked = !!settings[sw.dataset.key];
  sw.addEventListener('change', () => {
    settings[sw.dataset.key] = sw.checked;
    storage.save('settings', settings);
    Wake.update();
  });
});
$('#test-sound').addEventListener('click', () => { Feedback.unlock(); Feedback.phase('work', '運動'); });
$('#restore').addEventListener('click', async () => {
  const ok = await ask('還原預設訓練？', '你自訂的訓練將會被刪除', [['還原', true, 'danger'], ['取消', false]]);
  if (!ok) return;
  workouts = defaultWorkouts();
  saveWorkouts();
  renderList();
});

/* ======================= 分頁 ======================= */
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  storage.save('tab', name);
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

/* ======================= 安裝提示 ======================= */
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS && !standalone && !storage.load('tipClosed', false)) $('#install-tip').classList.remove('hidden');
$('#tip-close').addEventListener('click', () => { $('#install-tip').classList.add('hidden'); storage.save('tipClosed', true); });

/* ======================= 回到前景時立刻更新 ======================= */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    Run.update();
    SW.frame();
  }
  Wake.update();
});

/* ======================= 啟動 ======================= */
renderList();
SW.render();
CD.init();
showTab(storage.load('tab', 'interval'));

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
