'use strict';

/* ======================= 工具 ======================= */
const $ = (s) => document.querySelector(s);
const p2 = (n) => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null && c !== false) node.append(c);
  return node;
}

function icon(d, { fill = false, cls = '' } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', (fill ? 'fill ' : '') + cls);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
const ICON = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  chevron: 'M9 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  handle: 'M4 8h16M4 16h16',
};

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

/* ======================= 顏色（B 版夜間炭黑） ======================= */
const PHASE = {
  prepare:    { title: '準備',       tag: 'GET READY', color: '#B4C7A8' },
  work:       { title: '運動',       tag: 'WORK',      color: '#F2E26B' },
  rest:       { title: '休息',       tag: 'REST',      color: '#86AED6' },
  transition: { title: '換動作休息', tag: 'NEXT UP',   color: '#B7A6E0' },
  setRest:    { title: '組間休息',   tag: 'SET BREAK', color: '#B7A6E0' },
  cooldown:   { title: '緩和',       tag: 'COOL DOWN', color: '#B4C7A8' },
};
const YELLOW = '#F2E26B';
const PREP_GRAY = '#4A4636';

/** 第 i 個動作的顏色：陽光黃漸暗到橄欖黃 */
function shade(i, n) {
  const a = [0xF2, 0xE2, 0x6B], b = [0xB3, 0xA4, 0x47];
  const t = n <= 1 ? 0 : i / (n - 1);
  return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * t).toString(16).padStart(2, '0')).join('');
}

/* ======================= 資料：動作與訓練組合 ======================= */
const makeExercise = (name, work = 30, rest = 10, rounds = 3) => ({ id: uid(), name, work, rest, rounds });
const makeCombo = (name, exerciseIds = [], extra = {}) => ({
  id: uid(), name, prepare: 10, transition: 0, sets: 1, setRest: 60, cooldown: 0, ...extra,
  blocks: exerciseIds.map((exerciseId) => ({ exerciseId })),
});

function defaultData() {
  const exercises = [
    makeExercise('波比跳', 20, 10, 3),
    makeExercise('開合跳', 30, 15, 4),
    makeExercise('棒式', 60, 20, 3),
    makeExercise('深蹲', 40, 20, 3),
    makeExercise('弓箭步', 40, 20, 3),
    makeExercise('登山者', 30, 15, 4),
    makeExercise('Tabata 衝刺', 20, 10, 8),
  ];
  const id = (n) => exercises.find((e) => e.name === n).id;
  const combos = [
    makeCombo('全身燃脂', ['波比跳', '開合跳', '棒式'].map(id)),
    makeCombo('完整訓練', ['開合跳', '深蹲', '波比跳', '弓箭步', '登山者', '棒式'].map(id), { transition: 30, cooldown: 60 }),
    makeCombo('Tabata', [id('Tabata 衝刺')]),
  ];
  return { exercises, combos };
}

/** 讀取資料；舊版（1.0）的「間歇訓練」會轉成「只有一個動作的組合」 */
function loadData() {
  const exercises = storage.load('exercises', null);
  const combos = storage.load('combos', null);
  if (Array.isArray(exercises) && Array.isArray(combos)) return { exercises, combos };

  const data = defaultData();
  const old = storage.load('workouts', null);
  if (Array.isArray(old) && old.length) {
    // 舊資料已經有自己的 Tabata，就不再另外加
    data.exercises = data.exercises.filter((e) => e.name !== 'Tabata 衝刺');
    data.combos = data.combos.filter((c) => c.name !== 'Tabata');
    for (const w of old) {
      const ex = makeExercise(w.name, w.work ?? 30, w.rest ?? 10, w.rounds ?? 8);
      data.exercises.push(ex);
      data.combos.push({
        id: w.id || uid(), name: w.name, prepare: w.prepare ?? 10, transition: 0,
        sets: w.sets || 1, setRest: w.setRest ?? 60, cooldown: w.cooldown || 0,
        blocks: [{ exerciseId: ex.id }],
      });
    }
  }
  return data;
}

let { exercises, combos } = loadData();
function saveAll() {
  storage.save('exercises', exercises);
  storage.save('combos', combos);
}
saveAll();

const exById = (id) => exercises.find((e) => e.id === id);
const blocksOf = (c) => c.blocks.map((b) => exById(b.exerciseId)).filter(Boolean);
const usageOf = (exId) => combos.filter((c) => c.blocks.some((b) => b.exerciseId === exId));
const exSummary = (ex) => `${fmt.short(ex.work)} 運動 · ${ex.rest ? fmt.short(ex.rest) + ' 休息' : '不休息'} · ${ex.rounds} 回合`;
/** 動作本身的時間（最後一回合後的休息不算） */
const exDuration = (ex) => ex.rounds * ex.work + (ex.rounds - 1) * ex.rest;

/**
 * 把組合展開成依序執行的階段。
 * 每個階段：{ kind, d(秒), name, exId, round, rounds, bi(第幾個動作，0 起), nb(動作數), set, sets }
 */
function expand(c) {
  if (c.simple) return [{ kind: 'work', d: c.work, name: c.name, round: 1, rounds: 1, bi: 0, nb: 1, set: 1, sets: 1 }];
  const exs = blocksOf(c);
  const out = [];
  if (!exs.length) return out;
  const sets = Math.max(1, c.sets || 1), nb = exs.length;
  const base = (ex, bi, s) => ({ name: ex.name, exId: ex.id, rounds: ex.rounds, bi, nb, set: s, sets });

  if (c.prepare > 0) out.push({ kind: 'prepare', d: c.prepare, round: 0, ...base(exs[0], 0, 1) });
  for (let s = 1; s <= sets; s++) {
    exs.forEach((ex, bi) => {
      for (let r = 1; r <= ex.rounds; r++) {
        out.push({ kind: 'work', d: ex.work, round: r, ...base(ex, bi, s) });
        const lastRound = r === ex.rounds, lastBlock = bi === nb - 1, lastSet = s === sets;
        let gap = null;
        if (!lastRound) {
          if (ex.rest > 0) gap = { kind: 'rest', d: ex.rest };
        } else if (!lastBlock) {
          gap = c.transition > 0 ? { kind: 'transition', d: c.transition }
              : ex.rest > 0 ? { kind: 'rest', d: ex.rest } : null;
        } else if (!lastSet) {
          gap = c.setRest > 0 ? { kind: 'setRest', d: c.setRest }
              : ex.rest > 0 ? { kind: 'rest', d: ex.rest } : null;
        }
        if (gap) out.push({ ...gap, round: r, ...base(ex, bi, s) });
      }
    });
  }
  if (c.cooldown > 0) out.push({ kind: 'cooldown', d: c.cooldown, round: 0, ...base(exs[nb - 1], nb - 1, sets) });
  return out;
}
const totalOf = (c) => expand(c).reduce((a, p) => a + p.d, 0);

/** 依動作畫出時間比例色條 */
function comboStrip(container, c, { labels = false } = {}) {
  container.replaceChildren();
  const phases = expand(c);
  const total = Math.max(1, phases.reduce((a, p) => a + p.d, 0));
  const nb = phases.length ? phases[0].nb : 1;
  const segs = [];
  for (const p of phases) {
    const key = p.kind === 'prepare' || p.kind === 'cooldown' ? p.kind : `b${p.bi}`;
    const last = segs[segs.length - 1];
    if (last && last.key === key) last.d += p.d;
    else segs.push({ key, d: p.d, bi: p.bi, name: p.name });
  }
  for (const s of segs) {
    const isBlock = s.key.startsWith('b');
    const color = isBlock ? shade(s.bi, nb) : PREP_GRAY;
    const label = labels && isBlock && s.d / total > 0.12 ? s.name : '';
    container.append(el('i', { style: `flex:${s.d / total};background:${color}`, title: isBlock ? s.name : PHASE[s.key].title }, label));
  }
}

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

/* ======================= 計時引擎 ======================= */
class Engine {
  constructor(c) {
    this.w = c;
    this.phases = expand(c);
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
  /** 語音：「開合跳，開始」「休息，下一個棒式」 */
  announce() {
    const c = this.cur;
    if (!c) return;
    if (this.w.simple) { Feedback.phase('work', null); return; }
    const n = this.next;
    let text;
    switch (c.kind) {
      case 'work':
        text = c.round === 1 ? `${c.name}，開始` : `第${c.round}回合`;
        break;
      case 'rest':
        text = n && n.kind === 'work' && n.bi !== c.bi ? `休息，下一個${n.name}` : '休息';
        break;
      case 'transition':
      case 'setRest':
        text = n ? `${PHASE[c.kind].title}，下一個${n.name}` : PHASE[c.kind].title;
        break;
      case 'prepare':
        text = `準備，第一個${c.name}`;
        break;
      default:
        text = PHASE[c.kind].title;
    }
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
const RING_C = 2 * Math.PI * 88;

const Run = {
  eng: null,
  timer: null,
  lastState: null,
  seqKey: '',

  isRunning() { return !!this.eng && this.eng.state === 'running'; },

  open(c) {
    Feedback.unlock();
    this.eng = new Engine(c);
    $('#run-name').textContent = c.name;
    this.buildSeq();
    $('#run').classList.remove('hidden');
    this.eng.start();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.update(), 50);
    this.update();
  },

  buildSeq() {
    const seq = $('#run-seq');
    seq.replaceChildren();
    const e = this.eng;
    const exs = e.w.simple ? [] : blocksOf(e.w);
    seq.classList.toggle('hidden', exs.length <= 1);
    exs.forEach((ex) => seq.append(el('span', { class: 'seq' }, ex.name)));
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
    const quit = await ask('要結束這次訓練嗎？', '', [['結束訓練', true, 'danger'], ['繼續', false]]);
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
    const n = e.next;
    const color = done || simple ? YELLOW : PHASE[c.kind].color;
    $('#run').style.setProperty('--phase', color);
    $('#ring-fg').style.strokeDashoffset = String(RING_C * (1 - e.progress));

    // 休息中、而下一段是「另一個動作」時，顯示下一個動作卡片
    let upcoming = null;
    if (!done && !simple && c.kind !== 'work' && c.kind !== 'cooldown' && n && n.kind === 'work' &&
        (n.bi !== c.bi || c.kind === 'prepare' || c.kind === 'setRest')) {
      upcoming = n;
    }

    // 動作順序膠囊
    const pills = $('#run-seq').children;
    const active = done || c.kind === 'cooldown' ? pills.length : upcoming ? upcoming.bi : c.bi;
    for (let k = 0; k < pills.length; k++) {
      const p = pills[k];
      const name = p.dataset.name || (p.dataset.name = p.textContent);
      const state = k < active ? 'done' : k === active ? (upcoming ? 'next' : 'current') : '';
      p.className = 'seq ' + state;
      p.textContent = state === 'done' ? `✓ ${name}` : state === 'next' ? `下一個：${name}` : name;
    }
    if (pills[active]) pills[active].scrollIntoView({ block: 'nearest', inline: 'center' });

    // 圓環中央
    $('#run-title').textContent = done ? (simple ? '時間到' : '完成！') : simple ? '' : c.kind === 'work' ? c.name : PHASE[c.kind].title;
    const time = $('#run-time');
    time.textContent = done ? fmt.clock(e.total) : fmt.countdown(e.rem);
    time.classList.toggle('small', !done && e.rem >= 3600);
    $('#run-sub').textContent = done ? '總時間' : e.state === 'paused' ? '已暫停' :
      simple ? 'COUNTDOWN' : c.kind === 'work' ? 'WORK · 運動中' : PHASE[c.kind].tag;

    // 下一個動作卡片
    $('#next-card').classList.toggle('hidden', !upcoming);
    $('#run').classList.toggle('has-next', !!upcoming);
    if (upcoming) {
      const ex = exById(upcoming.exId);
      const num = $('#nc-num');
      num.textContent = String(upcoming.bi + 1);
      num.style.background = shade(upcoming.bi, upcoming.nb);
      $('#nc-name').textContent = upcoming.name;
      $('#nc-sum').textContent = ex ? exSummary(ex) : '';
    }

    // 統計
    $('#run-info').classList.toggle('hidden', done || simple);
    if (!done && !simple) {
      $('#stat-block').classList.toggle('hidden', c.nb <= 1);
      $('#stat-block b').textContent = `${c.bi + 1}/${c.nb}`;
      $('#stat-round').classList.toggle('hidden', c.round === 0);
      $('#stat-round b').textContent = `${c.round}/${c.rounds}`;
      $('#stat-set').classList.toggle('hidden', c.sets <= 1);
      $('#stat-set b').textContent = `${c.set}/${c.sets}`;
      $('#stat-total b').textContent = fmt.countdown(e.totalRemaining);
      $('#total-fill').style.width = `${(1 - e.totalRemaining / Math.max(1, e.total)) * 100}%`;
      const nextEl = $('#run-next');
      nextEl.classList.toggle('hidden', !!upcoming);
      nextEl.textContent = n ? `下一個：${n.kind === 'work' ? n.name : PHASE[n.kind].title} ${fmt.clock(n.d)}` : '最後一段，加油！';
    }
    $('#run-summary').classList.toggle('hidden', !done || simple);
    $('#run-summary').textContent = `${e.w.name} · 做得好！`;

    // 控制鍵
    $('#run-controls').classList.toggle('hidden', done);
    $('#run-done').classList.toggle('hidden', !done);
    $('#run-back').classList.toggle('hidden', simple);
    const skipLabel = simple ? '結束' : c && c.kind !== 'work' ? '跳過休息' : '下一段';
    $('#run-fwd').setAttribute('aria-label', skipLabel);
    $('#toggle-path').setAttribute('d', e.state === 'running' ? ICON.pause : ICON.play);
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

/* ======================= 訓練分頁：組合／動作列表 ======================= */
let segment = storage.load('segment', 'combos');

function setSegment(name) {
  segment = name;
  storage.save('segment', name);
  document.querySelectorAll('#seg button').forEach((b) => {
    const on = b.dataset.seg === name;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('#combo-list').classList.toggle('hidden', name !== 'combos');
  $('#exercise-pane').classList.toggle('hidden', name !== 'exercises');
  $('#add-btn').setAttribute('aria-label', name === 'combos' ? '新增訓練組合' : '新增動作');
}
document.querySelectorAll('#seg button').forEach((b) => b.addEventListener('click', () => setSegment(b.dataset.seg)));
$('#add-btn').addEventListener('click', () => {
  if (segment === 'combos') ComboEditor.open(makeCombo('新訓練組合'), true);
  else ExEditor.open(makeExercise('新動作'), true);
});
$('#ex-add').addEventListener('click', () => ExEditor.open(makeExercise('新動作'), true));

function renderCombos() {
  const list = $('#combo-list');
  list.replaceChildren();
  if (!combos.length) {
    list.append(el('div', { class: 'empty' }, '還沒有訓練組合。', el('br'), '點右上角的 ＋，把幾個動作組合成一組訓練。'));
    return;
  }
  for (const c of combos) {
    const exs = blocksOf(c);
    const meta = [`${exs.length} 個動作`];
    if (c.transition > 0) meta.push(`換動作休息 ${fmt.short(c.transition)}`);
    if (c.sets > 1) meta.push(`重複 ${c.sets} 次`);

    const chips = el('div', { class: 'chips-row' });
    exs.forEach((ex, k) => {
      if (k) chips.append(icon(ICON.chevron, { cls: 'chip-arrow' }));
      chips.append(el('span', { class: 'chip-s' }, exs.length <= 4 ? `${ex.name} ×${ex.rounds}` : ex.name));
    });
    const strip = el('div', { class: 'strip' });
    comboStrip(strip, c);

    const card = el('div', {
      class: 'card', role: 'button', tabindex: '0', 'aria-label': `開始 ${c.name}`,
      onclick: () => { if (exs.length) Run.open(c); else ComboEditor.open(c, false); },
      onkeydown: (ev) => { if (ev.key === 'Enter') card.click(); },
    },
      el('div', { class: 'card-top' },
        el('span', { class: 'play-dot', 'aria-hidden': 'true' }, icon(ICON.play, { fill: true })),
        el('div', { class: 'card-main' },
          el('div', { class: 'card-name' }, c.name),
          el('div', { class: 'card-meta' }, meta.join(' · '))),
        el('div', { class: 'card-total num' }, fmt.clock(totalOf(c)))),
      exs.length > 1 ? chips : null,
      strip,
      el('div', { class: 'card-foot' },
        el('button', { class: 'cap-btn', onclick: (ev) => { ev.stopPropagation(); ComboEditor.open(c, false); } }, '編輯')));
    list.append(card);
  }
}

function renderExercises() {
  const list = $('#exercise-list');
  list.replaceChildren();
  if (!exercises.length) {
    list.append(el('div', { class: 'row multiline' }, '還沒有動作，點下方「新增動作」建立第一個。'));
    return;
  }
  for (const ex of exercises) {
    const used = usageOf(ex.id).length;
    list.append(el('button', { class: 'row ex-row', onclick: () => ExEditor.open(ex, false) },
      el('div', { class: 'ex-main' },
        el('div', { class: 'ex-name' }, ex.name),
        el('div', { class: 'ex-sum' }, exSummary(ex))),
      el('span', { class: 'badge' + (used ? ' on' : '') }, used ? `${used} 個組合` : '未使用'),
      icon(ICON.chevron, { cls: 'chev' })));
  }
}

function renderAll() {
  renderCombos();
  renderExercises();
}

/* ======================= 步進器（＋／−） ======================= */
/** 按住可連續增減 */
function holdButton(text, action, label) {
  let delay, repeat;
  const stop = () => { clearTimeout(delay); clearInterval(repeat); };
  const btn = el('button', { 'aria-label': label, type: 'button' }, text);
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

function stepperRow({ label, color, min, max, time, unit = '', get, set, onChange }) {
  const value = el('b');
  const stepBy = (dir) => {
    const v = get();
    const step = time ? ((dir > 0 ? v >= 60 : v > 60) ? 15 : 5) : 1;
    set(Math.min(max, Math.max(min, v + dir * step)));
    onChange();
  };
  const row = el('div', { class: 'row' },
    el('span', { class: 'label-ico' }, color ? el('span', { class: 'dot', style: `background:${color}` }) : null, label),
    el('div', { class: 'stepper' }, value,
      holdButton('−', () => stepBy(-1), `減少${label}`),
      holdButton('+', () => stepBy(1), `增加${label}`)));
  const refresh = () => {
    const v = get();
    value.textContent = time ? (v === 0 ? '關閉' : fmt.clock(v)) : `${v}${unit}`;
    value.classList.toggle('off', !!time && v === 0);
  };
  return { row, refresh };
}

/* ======================= 編輯動作 ======================= */
const ExEditor = {
  ex: null,
  isNew: false,
  onSaved: null,
  rows: [],

  build() {
    const box = $('#xe-fields');
    const field = (key, opts) => {
      const s = stepperRow({ ...opts, get: () => this.ex[key], set: (v) => { this.ex[key] = v; }, onChange: () => this.refresh() });
      box.append(s.row);
      this.rows.push(s);
    };
    field('work', { label: '運動', color: PHASE.work.color, min: 5, max: 3600, time: true });
    field('rest', { label: '休息', color: PHASE.rest.color, min: 0, max: 900, time: true });
    field('rounds', { label: '回合數', color: PREP_GRAY, min: 1, max: 99 });
    $('#xe-name').addEventListener('input', (e) => { this.ex.name = e.target.value; });
  },

  open(ex, isNew, onSaved = null) {
    this.ex = { ...ex };
    this.isNew = isNew;
    this.onSaved = onSaved;
    $('#xe-title').textContent = isNew ? '新增動作' : '編輯動作';
    $('#xe-name').value = this.ex.name;
    $('#xe-extra').classList.toggle('hidden', isNew);
    const used = isNew ? [] : usageOf(ex.id);
    const usage = $('#xe-usage');
    usage.classList.toggle('hidden', !used.length);
    usage.textContent = used.length
      ? `這個動作用在${used.map((c) => `「${c.name}」`).join('')}。修改後，${used.length > 1 ? '這些組合' : '這個組合'}都會一起更新。`
      : '';
    this.refresh();
    $('#exercise-editor').classList.remove('hidden');
  },

  refresh() {
    this.rows.forEach((r) => r.refresh());
    const { work, rest, rounds } = this.ex;
    const strip = $('#xe-strip');
    strip.replaceChildren();
    const shown = Math.min(rounds, 8);
    for (let r = 1; r <= shown; r++) {
      strip.append(el('i', { style: `flex:${work};background:${PHASE.work.color}` }, shown <= 4 ? String(work) : ''));
      if (r < shown && rest > 0) strip.append(el('i', { style: `flex:${rest};background:${PHASE.rest.color}` }, shown <= 4 ? String(rest) : ''));
    }
    $('#xe-formula').textContent = rest > 0 ? `${rounds} 回合 × ${work} 秒，中間休息 ${rest} 秒` : `${rounds} 回合 × ${work} 秒，不休息`;
    $('#xe-total').textContent = fmt.clock(exDuration(this.ex));
  },

  close() { $('#exercise-editor').classList.add('hidden'); },

  save() {
    if (!this.ex.name.trim()) this.ex.name = '未命名動作';
    this.ex.name = this.ex.name.trim();
    const i = exercises.findIndex((x) => x.id === this.ex.id);
    if (i >= 0) exercises[i] = this.ex; else exercises.push(this.ex);
    saveAll();
    renderAll();
    if (!$('#combo-editor').classList.contains('hidden')) ComboEditor.refresh();
    if (!$('#picker').classList.contains('hidden')) Picker.render();
    const saved = this.ex;
    this.close();
    if (this.onSaved) this.onSaved(saved);
  },

  async remove() {
    const used = usageOf(this.ex.id);
    const msg = used.length ? `它會從 ${used.length} 個訓練組合中移除。刪除後無法復原。` : '刪除後無法復原。';
    const ok = await ask(`刪除「${this.ex.name}」？`, msg, [['刪除', true, 'danger'], ['取消', false]]);
    if (!ok) return;
    const id = this.ex.id;
    exercises = exercises.filter((x) => x.id !== id);
    for (const c of combos) c.blocks = c.blocks.filter((b) => b.exerciseId !== id);
    if (ComboEditor.c) ComboEditor.c.blocks = ComboEditor.c.blocks.filter((b) => b.exerciseId !== id);
    saveAll();
    renderAll();
    if (!$('#combo-editor').classList.contains('hidden')) ComboEditor.refresh();
    if (!$('#picker').classList.contains('hidden')) Picker.render();
    this.close();
  },
};

ExEditor.build();
$('#xe-cancel').addEventListener('click', () => ExEditor.close());
$('#xe-save').addEventListener('click', () => ExEditor.save());
$('#xe-del').addEventListener('click', () => ExEditor.remove());
$('#exercise-editor').addEventListener('click', (e) => { if (e.target.id === 'exercise-editor') ExEditor.close(); });

/* ======================= 編輯訓練組合 ======================= */
const ComboEditor = {
  c: null,
  isNew: false,
  rows: [],
  setRestRow: null,

  build() {
    const box = $('#ce-settings');
    const field = (key, opts) => {
      const s = stepperRow({ ...opts, get: () => this.c[key], set: (v) => { this.c[key] = v; }, onChange: () => this.refresh() });
      box.append(s.row);
      this.rows.push(s);
      return s;
    };
    field('prepare', { label: '開始前準備', color: PHASE.prepare.color, min: 0, max: 300, time: true });
    field('transition', { label: '換動作休息', color: PHASE.transition.color, min: 0, max: 300, time: true });
    field('sets', { label: '整組重複', min: 1, max: 20, unit: ' 次' });
    this.setRestRow = field('setRest', { label: '組間休息', color: PHASE.setRest.color, min: 0, max: 900, time: true });
    field('cooldown', { label: '結束後緩和', color: PHASE.cooldown.color, min: 0, max: 900, time: true });
    $('#ce-name').addEventListener('input', (e) => { this.c.name = e.target.value; });
  },

  open(c, isNew) {
    this.c = { ...c, blocks: c.blocks.map((b) => ({ ...b })) };
    this.isNew = isNew;
    $('#ce-title').textContent = isNew ? '新增訓練組合' : '編輯訓練組合';
    $('#ce-name').value = this.c.name;
    $('#ce-extra').classList.toggle('hidden', isNew);
    this.refresh();
    $('#combo-editor').classList.remove('hidden');
  },

  refresh() {
    // 移除已被刪掉的動作
    this.c.blocks = this.c.blocks.filter((b) => exById(b.exerciseId));
    this.rows.forEach((r) => r.refresh());
    this.setRestRow.row.classList.toggle('hidden', this.c.sets <= 1);
    this.renderBlocks();
    comboStrip($('#ce-strip'), this.c, { labels: true });
    const workRounds = blocksOf(this.c).reduce((a, ex) => a + ex.rounds, 0) * Math.max(1, this.c.sets);
    $('#ce-count').textContent = this.c.blocks.length ? `共 ${workRounds} 回合運動` : '還沒有加入動作';
    $('#ce-total').textContent = `總時間 ${fmt.clock(totalOf(this.c))}`;
    $('#ce-start').disabled = !this.c.blocks.length;
  },

  renderBlocks() {
    const box = $('#ce-blocks');
    box.replaceChildren();
    const n = this.c.blocks.length;
    if (!n) {
      box.append(el('div', { class: 'blocks-empty' }, '點下方「加入動作」，依序加入 5～6 個動作。'));
      return;
    }
    this.c.blocks.forEach((b, i) => {
      const ex = exById(b.exerciseId);
      const handle = el('span', { class: 'handle', 'aria-label': `拖曳排序 ${ex.name}`, role: 'button', tabindex: '0' }, icon(ICON.handle));
      const row = el('div', { class: 'row block', 'data-i': String(i) },
        handle,
        el('span', { class: 'bnum', style: `background:${shade(i, n)}` }, String(i + 1)),
        el('button', { class: 'bmain', onclick: () => ExEditor.open(ex, false) },
          el('div', { class: 'bname' }, ex.name),
          el('div', { class: 'bsum' }, exSummary(ex))),
        el('span', { class: 'btime num' }, fmt.clock(exDuration(ex))),
        el('button', { class: 'bremove', 'aria-label': `移除${ex.name}`, onclick: () => { this.c.blocks.splice(i, 1); this.refresh(); } }, icon(ICON.close)));
      this.enableDrag(handle, row, box);
      // 鍵盤：上下鍵移動順序
      handle.addEventListener('keydown', (ev) => {
        const to = ev.key === 'ArrowUp' ? i - 1 : ev.key === 'ArrowDown' ? i + 1 : -1;
        if (to < 0 || to >= n) return;
        ev.preventDefault();
        const [moved] = this.c.blocks.splice(i, 1);
        this.c.blocks.splice(to, 0, moved);
        this.refresh();
        box.querySelectorAll('.handle')[to]?.focus();
      });
      box.append(row);
    });
  },

  /** 按住 ≡ 拖曳排序：拖曳時直接移動 DOM，放開後依新順序存回 */
  enableDrag(handle, row, box) {
    let active = false;
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      active = true;
      handle.setPointerCapture(e.pointerId);
      row.classList.add('dragging');
    });
    handle.addEventListener('pointermove', (e) => {
      if (!active) return;
      const others = [...box.children].filter((r) => r !== row);
      const before = others.find((r) => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
      if (before) { if (row.nextSibling !== before) box.insertBefore(row, before); }
      else if (box.lastChild !== row) box.append(row);
    });
    const end = () => {
      if (!active) return;
      active = false;
      row.classList.remove('dragging');
      const order = [...box.children].map((r) => +r.dataset.i);
      const old = this.c.blocks;
      this.c.blocks = order.map((k) => old[k]);
      this.refresh();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  },

  add(exerciseId) {
    this.c.blocks.push({ exerciseId });
    this.refresh();
  },

  close() { $('#combo-editor').classList.add('hidden'); },

  commit() {
    if (!this.c.name.trim()) this.c.name = '未命名訓練';
    this.c.name = this.c.name.trim();
    const i = combos.findIndex((x) => x.id === this.c.id);
    if (i >= 0) combos[i] = this.c; else combos.push(this.c);
    saveAll();
    renderAll();
    return this.c;
  },

  async save() {
    if (!this.c.blocks.length) {
      await ask('還沒有加入動作', '請至少加入一個動作再儲存。', [['好', true, 'solid']]);
      return;
    }
    this.commit();
    this.close();
  },

  saveAndStart() {
    if (!this.c.blocks.length) return;
    const c = this.commit();
    this.close();
    Run.open(c);
  },
};

ComboEditor.build();
$('#ce-cancel').addEventListener('click', () => ComboEditor.close());
$('#ce-save').addEventListener('click', () => ComboEditor.save());
$('#ce-start').addEventListener('click', () => ComboEditor.saveAndStart());
$('#ce-add').addEventListener('click', () => Picker.open());
$('#combo-editor').addEventListener('click', (e) => { if (e.target.id === 'combo-editor') ComboEditor.close(); });
$('#ce-dup').addEventListener('click', () => {
  const src = ComboEditor.c;
  const copy = { ...src, id: uid(), name: `${src.name} 副本`, blocks: src.blocks.map((b) => ({ ...b })) };
  const i = combos.findIndex((x) => x.id === src.id);
  combos.splice(i >= 0 ? i + 1 : combos.length, 0, copy);
  saveAll();
  renderAll();
  ComboEditor.close();
});
$('#ce-del').addEventListener('click', async () => {
  const ok = await ask(`刪除「${ComboEditor.c.name}」？`, '動作本身不會被刪除。刪除後無法復原。', [['刪除', true, 'danger'], ['取消', false]]);
  if (!ok) return;
  combos = combos.filter((x) => x.id !== ComboEditor.c.id);
  saveAll();
  renderAll();
  ComboEditor.close();
});

/* ======================= 加入動作 ======================= */
const Picker = {
  open() {
    this.render();
    $('#picker').classList.remove('hidden');
  },
  render() {
    const list = $('#pk-list');
    list.replaceChildren();
    const count = (id) => ComboEditor.c.blocks.filter((b) => b.exerciseId === id).length;
    $('#pk-title').textContent = `加入動作（已選 ${ComboEditor.c.blocks.length}）`;
    if (!exercises.length) {
      list.append(el('div', { class: 'row multiline' }, '還沒有動作，點下方建立一個。'));
      return;
    }
    for (const ex of exercises) {
      const n = count(ex.id);
      list.append(el('button', {
        class: 'row ex-row',
        'aria-label': `加入${ex.name}`,
        onclick: () => { ComboEditor.add(ex.id); Feedback.vibrate(15); this.render(); },
      },
        el('div', { class: 'ex-main' },
          el('div', { class: 'ex-name' }, ex.name),
          el('div', { class: 'ex-sum' }, exSummary(ex))),
        n ? el('span', { class: 'badge on' }, `已加入 ${n}`) : null,
        el('span', { class: 'play-dot', style: 'width:30px;height:30px', 'aria-hidden': 'true' }, icon('M12 5v14M5 12h14'))));
    }
  },
  close() { $('#picker').classList.add('hidden'); },
};
$('#pk-done').addEventListener('click', () => Picker.close());
$('#picker').addEventListener('click', (e) => { if (e.target.id === 'picker') Picker.close(); });
$('#pk-new').addEventListener('click', () => {
  ExEditor.open(makeExercise('新動作'), true, (ex) => { ComboEditor.add(ex.id); Picker.render(); });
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
    right.className = `round ${running ? 'stop' : 'go'}`;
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
    Run.open({ id: 'countdown', name: `倒數 ${fmt.clock(t)}`, work: t, simple: true, blocks: [] });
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
$('#test-sound').addEventListener('click', () => { Feedback.unlock(); Feedback.phase('work', '開合跳，開始'); });
$('#restore').addEventListener('click', async () => {
  const ok = await ask('還原預設？', '你自訂的動作和訓練組合都會被刪除，改回內建的範例。', [['還原', true, 'danger'], ['取消', false]]);
  if (!ok) return;
  ({ exercises, combos } = defaultData());
  saveAll();
  renderAll();
});

/* ======================= 分頁 ======================= */
function showTab(name) {
  if (!document.getElementById(`tab-${name}`)) name = 'train';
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
renderAll();
setSegment(segment === 'exercises' ? 'exercises' : 'combos');
SW.render();
CD.init();
showTab(storage.load('tab', 'train'));

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
