// 공통 UI: 요소 만들기, 페이지, 시트, 확인창, 알림창, 키패드, 탭, 끌어서 순서 바꾸기
import { won, darken, tint } from './util.js';

// ---------- 요소 ----------
export function h(sel, props, ...kids) {
  if (props instanceof Node || typeof props !== 'object' || props === null || Array.isArray(props)) {
    if (props !== undefined && props !== null) kids.unshift(props);
    props = {};
  }
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const frag = (...kids) => {
  const f = document.createDocumentFragment();
  append(f, kids);
  return f;
};

export const dot = (color, size = 10) =>
  h('span.dot', { style: { background: color || '#ccc', width: size + 'px', height: size + 'px' } });
export const catBadge = (c) =>
  h('span.cat-ico', { style: { background: tint(c?.color || '#C9CFD6', 0.45), color: darken(c?.color || '#C9CFD6') } }, c?.icon || '•');
export const money = (n, cls = '') => h('span.money' + (cls ? '.' + cls : ''), won(n) + '원');

// ---------- 레이어 순서 ----------
let z = 100;
const nextZ = () => ++z;
const root = () => document.getElementById('layers');

// ---------- 페이지 (오른쪽에서 들어오는 전체 화면) ----------
export const pages = [];
export function pushPage({ title, render, actions, onClose, live = false, cls = '', back = '‹' }) {
  const body = h('div.page-body');
  const titleEl = h('div.page-title', title || '');
  const right = h('div.page-actions');
  const page = {
    el: null, body, live, onClose, title,
    setTitle(t) { titleEl.textContent = t; },
    setActions(nodes) { right.replaceChildren(...[nodes || []].flat(Infinity).filter(Boolean)); },
    render() {
      const st = body.scrollTop;
      body.replaceChildren(...[render(page)].flat(Infinity).filter(Boolean));
      body.scrollTop = st;
    },
    close() { popPage(page); },
  };
  const backBtn = back ? h('button.page-back', { onclick: () => page.close(), 'aria-label': '뒤로' }, back) : h('span');
  page.el = h('section.page' + (cls ? '.' + cls : ''), { style: { zIndex: nextZ() } },
    h('header.page-head', backBtn, titleEl, right), body);
  if (actions) page.setActions(actions);
  root().append(page.el);
  pages.push(page);
  page.render();
  requestAnimationFrame(() => page.el.classList.add('in'));
  return page;
}
export function popPage(page = pages[pages.length - 1]) {
  if (!page) return;
  const i = pages.indexOf(page);
  if (i < 0) return;
  pages.splice(i, 1);
  Keypad.close();
  page.el.classList.remove('in');
  page.el.classList.add('out');
  setTimeout(() => page.el.remove(), 260);
  page.onClose?.();
}
export const rerenderLivePages = () => pages.forEach((p) => p.live && p.render());

// ---------- 시트 (아래에서 올라오는 선택창) ----------
export function openSheet({ title, render, onClose, tall = false }) {
  // 지출 기록 화면의 고정 키패드는 시트가 떠 있는 동안 숨겼다가 닫히면 다시 열기
  const pinnedField = Keypad.pinned ? Keypad.field : null;
  Keypad.close();
  const body = h('div.sheet-body');
  const sheet = {
    closed: false, body,
    render() { body.replaceChildren(...[render(sheet)].flat(Infinity).filter(Boolean)); },
    close(val) {
      if (sheet.closed) return;
      sheet.closed = true;
      Keypad.close();
      wrap.classList.remove('in');
      setTimeout(() => wrap.remove(), 260);
      onClose?.(val);
      setTimeout(() => {
        if (pinnedField && pinnedField.isConnected && !document.querySelector('.sheet-wrap.in, .dialog-wrap.in')) Keypad.open(pinnedField, { pinned: true });
      }, 120);
    },
  };
  const panel = h('div.sheet' + (tall ? '.tall' : ''),
    h('div.sheet-grab'),
    title ? h('div.sheet-title', title) : null,
    body);
  const wrap = h('div.sheet-wrap', { style: { zIndex: nextZ() } },
    h('div.dim', { onclick: () => sheet.close() }), panel);
  root().append(wrap);
  sheet.render();
  requestAnimationFrame(() => wrap.classList.add('in'));
  // 아래로 끌어서 닫기
  let y0 = null;
  panel.querySelector('.sheet-grab').addEventListener('pointerdown', (e) => { y0 = e.clientY; panel.setPointerCapture(e.pointerId); });
  panel.addEventListener('pointermove', (e) => {
    if (y0 === null) return;
    const dy = Math.max(0, e.clientY - y0);
    panel.style.transform = `translateY(${dy}px)`;
  });
  panel.addEventListener('pointerup', (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0;
    y0 = null;
    panel.style.transform = '';
    if (dy > 90) sheet.close();
  });
  return sheet;
}

// 목록에서 하나 고르기
export function pickSheet({ title, options, value, onPick }) {
  return openSheet({
    title,
    render: (sh) => h('div.pick-list', options.map((o) =>
      h('button.pick-row' + (o.value === value ? '.on' : ''), {
        onclick: () => { sh.close(); onPick(o.value); },
      },
      o.left || null,
      h('div.pick-text', h('div', o.label), o.sub ? h('div.sub', o.sub) : null),
      o.value === value ? h('span.check', '✓') : null))),
  });
}

// ---------- 확인창 (가운데) ----------
export function confirmDialog({ title, body, ok = '확인', cancel = '취소', danger = false }) {
  return new Promise((resolve) => {
    const close = (v) => {
      wrap.classList.remove('in');
      setTimeout(() => wrap.remove(), 200);
      resolve(v);
    };
    const wrap = h('div.dialog-wrap', { style: { zIndex: nextZ() } },
      h('div.dim', { onclick: () => close(false) }),
      h('div.dialog',
        title ? h('div.dialog-title', title) : null,
        body ? (typeof body === 'string' ? h('div.dialog-body', body) : h('div.dialog-body', body)) : null,
        h('div.dialog-btns',
          cancel ? h('button.btn.gray', { onclick: () => close(false) }, cancel) : null,
          h('button.btn' + (danger ? '.danger' : ''), { onclick: () => close(true) }, ok))));
    root().append(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
  });
}

// ---------- 알림창 (화면 위쪽, 되돌리기 포함) ----------
let noticeEl, noticeTimer;
export function notice(msg, { undo, duration } = {}) {
  noticeEl?.remove();
  clearTimeout(noticeTimer);
  const el = h('div.notice', { style: { zIndex: 9000 }, onclick: (e) => { if (!e.target.closest('.notice-undo')) hide(); } },
    h('span.notice-msg', msg),
    undo ? h('button.notice-undo', { onclick: () => { undo(); hide(); } }, '되돌리기') : null);
  const hide = () => {
    el.classList.remove('in');
    setTimeout(() => el.remove(), 250);
  };
  // 위로 밀면 닫기
  let y0 = null;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('.notice-undo')) return; y0 = e.clientY; el.style.transition = 'none'; });
  el.addEventListener('pointermove', (e) => { if (y0 === null) return; const dy = Math.min(0, e.clientY - y0); el.style.transform = `translateY(${dy}px)`; });
  const end = (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0;
    y0 = null;
    el.style.transition = '';
    el.style.transform = '';
    if (dy < -20) hide();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  document.body.append(el);
  noticeEl = el;
  requestAnimationFrame(() => el.classList.add('in'));
  noticeTimer = setTimeout(hide, duration || (undo ? 5000 : 3000));
}

// ---------- 키패드 (앱 안 숫자판, 선택한 칸에 입력) ----------
export const Keypad = {
  el: null, field: null, pinned: false,
  build() {
    if (this.el) return;
    const k = (label, key, cls = '') => h('button.kp-key' + cls, {
      onpointerdown: (e) => e.preventDefault(),
      onclick: () => this.press(key),
    }, label);
    this.doneBtn = h('button.kp-done', { onclick: () => this.close() }, '완료');
    this.el = h('div.keypad',
      h('div.kp-bar',
        h('button.kp-quick', { onclick: () => this.press('+10000') }, '+1만'),
        h('button.kp-quick', { onclick: () => this.press('+5000') }, '+5천'),
        h('button.kp-quick', { onclick: () => this.press('+1000') }, '+1천'),
        h('span', { style: { flex: 1 } }),
        this.doneBtn),
      h('div.kp-grid',
        ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => k(n, n)),
        k('00', '00'), k('0', '0'), k('⌫', 'back', '.fn')));
    document.body.append(this.el);
  },
  open(field, { pinned = false } = {}) {
    this.build();
    if (this.field && this.field !== field) this.field.classList.remove('active');
    this.field = field;
    this.pinned = pinned;
    field.classList.add('active');
    field._fresh = true;
    this.doneBtn.style.display = pinned ? 'none' : '';
    this.el.style.zIndex = 8000;
    this.el.classList.add('in');
    document.body.classList.add('kp-open');
    setTimeout(() => field.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 260);
  },
  close() {
    if (!this.el) return;
    this.field?.classList.remove('active');
    this.field?._onDone?.();
    this.field = null;
    this.el.classList.remove('in');
    document.body.classList.remove('kp-open');
  },
  press(key) {
    const f = this.field;
    if (!f) return;
    let v = String(f._val || 0);
    if (key === 'back') v = v.length > 1 ? v.slice(0, -1) : '0';
    else if (key.startsWith('+')) v = String(Number(v) + Number(key.slice(1)));
    else {
      if (f._fresh && f._replaceOnType) v = '0';
      v = v === '0' ? key.replace(/^0+/, '') || '0' : v + key;
    }
    f._fresh = false;
    if (v.length > 11) return;
    f.setValue(Number(v), true);
  },
};

// 금액 칸: 누르면 키패드가 이 칸에 입력함
export function amountField({ value = 0, onChange, big = false, placeholder = '0', pinned = false, replaceOnType = false, onDone, suffix = '원' }) {
  const text = h('span.amt-num');
  // 금액 전체 지우기 (✕)
  const clear = h('span.amt-clear', {
    role: 'button', 'aria-label': '지우기',
    onclick: (e) => { e.stopPropagation(); el.setValue(0, true); Keypad.open(el, { pinned }); },
  }, '✕');
  const el = h('button.amt' + (big ? '.big' : ''), { type: 'button' }, text, h('span.amt-suffix', suffix), h('span.caret'), clear);
  el._val = Number(value) || 0;
  el._replaceOnType = replaceOnType;
  el._onDone = onDone;
  const paint = () => {
    text.textContent = el._val ? won(el._val) : placeholder;
    el.classList.toggle('empty', !el._val);
  };
  el.setValue = (v, fromKey) => {
    el._val = Math.max(0, Number(v) || 0);
    paint();
    if (fromKey) onChange?.(el._val);
  };
  el.getValue = () => el._val;
  el.addEventListener('click', () => Keypad.open(el, { pinned }));
  paint();
  return el;
}

// ---------- 밑줄 탭 (토스식, 가로 꽉 차게) ----------
export function underlineTabs(items, active, onChange) {
  const bar = h('div.utabs', items.map((it) =>
    h('button.utab' + (it.value === active ? '.on' : ''), { onclick: () => onChange(it.value) }, it.label)));
  return bar;
}

// 칩
export const chip = (label, on, onclick, extra = {}) =>
  h('button.chip' + (on ? '.on' : ''), { onclick, ...extra }, label);

// 토글 스위치
export function toggle(on, onChange) {
  const el = h('button.switch' + (on ? '.on' : ''), {
    type: 'button',
    onclick: () => { on = !on; el.classList.toggle('on', on); onChange(on); },
  }, h('span'));
  return el;
}

// 진행 막대
export function bar(ratio, { color, over = false, height = 8 } = {}) {
  const r = Math.max(0, Math.min(1, ratio || 0));
  return h('div.bar', { style: { height: height + 'px' } },
    h('div.bar-fill' + (over ? '.over' : ''), { style: { width: r * 100 + '%', background: over ? null : color } }));
}

// 쓴 돈 + 예정을 한 막대에 (예정은 연한 색)
export function bar2(spent, planned, limit, height = 8) {
  const L = Math.max(limit || 0, 1);
  const over = spent + planned > (limit || 0) && (spent + planned) > 0;
  const sp = Math.min(1, Math.max(0, spent) / L), pl = Math.min(1 - sp, Math.max(0, planned) / L);
  return h('div.bar', { style: { height: height + 'px', display: 'flex' } },
    h('div.bar-fill' + (over ? '.over' : ''), { style: { width: sp * 100 + '%', borderRadius: 0 } }),
    h('div.bar-plan' + (over ? '.over' : ''), { style: { width: pl * 100 + '%' } }));
}

// 글자 입력 칸
export function textField({ value = '', placeholder = '', onInput, type = 'text' }) {
  return h('input.input', { type, value, placeholder, oninput: (e) => onInput(e.target.value) });
}

// ---------- 끌어서 순서 바꾸기 (≡ 손잡이, 주변 항목이 밀려나는 모션) ----------
// containers: 같은 data-group 끼리 오갈 수 있는 목록들
export function sortable(containers, { item = '.sort-item', handle = '.handle', onDrop }) {
  let drag = null;
  const items = () => containers.flatMap((c) => [...c.querySelectorAll(item)]);
  const flipSnapshot = () => new Map(items().map((el) => [el, el.getBoundingClientRect().top]));
  const flipPlay = (snap) => {
    for (const [el, top] of snap) {
      if (el === drag?.ph) continue;
      const dy = top - el.getBoundingClientRect().top;
      if (!dy) continue;
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
      requestAnimationFrame(() => {
        el.style.transition = 'transform .18s ease';
        el.style.transform = '';
      });
    }
  };
  for (const c of containers) {
    c.addEventListener('pointerdown', (e) => {
      const hd = e.target.closest(handle);
      if (!hd) return;
      const el = hd.closest(item);
      if (!el) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const ph = h('div.sort-ph', { style: { height: r.height + 'px' } });
      el.after(ph);
      el.classList.add('dragging');
      Object.assign(el.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', zIndex: 9999 });
      drag = { el, ph, dy: e.clientY - r.top, id: e.pointerId };
      document.body.classList.add('no-select');
      const move = (ev) => {
        if (!drag) return;
        drag.el.style.top = ev.clientY - drag.dy + 'px';
        // 어느 목록, 어느 위치인지
        let target = containers.find((cc) => {
          const rr = cc.getBoundingClientRect();
          return ev.clientY >= rr.top - 30 && ev.clientY <= rr.bottom + 30;
        });
        if (!target) return;
        const sibs = [...target.querySelectorAll(item)].filter((x) => x !== drag.el);
        let before = null;
        for (const s of sibs) {
          const rr = s.getBoundingClientRect();
          if (ev.clientY < rr.top + rr.height / 2) { before = s; break; }
        }
        const curNext = drag.ph.nextElementSibling;
        if (drag.ph.parentElement === target && (before === curNext || (before === null && !curNext))) return;
        const snap = flipSnapshot();
        if (before) target.insertBefore(drag.ph, before);
        else target.append(drag.ph);
        flipPlay(snap);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        if (!drag) return;
        const { el: d, ph: p } = drag;
        p.replaceWith(d);
        d.classList.remove('dragging');
        Object.assign(d.style, { position: '', left: '', top: '', width: '', zIndex: '' });
        document.body.classList.remove('no-select');
        drag = null;
        const result = containers.map((cc) => ({
          group: cc.dataset.group,
          ids: [...cc.querySelectorAll(item)].map((x) => x.dataset.id),
        }));
        onDrop(result);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }
}

// 일(1~31)만 고르는 드롭다운
export function daySelect({ value, onChange, max = 31, suffix = '일', last = false }) {
  const opts = [];
  for (let i = 1; i <= max; i++) opts.push(h('option', { value: String(i), selected: Number(value) === i }, i + suffix));
  return h('div.select-wrap',
    h('select.input', { onchange: (e) => onChange(Number(e.target.value)) }, opts),
    h('span.select-chev', '⌄'));
}

// 년·월·일 날짜 버튼 (숫자로 보이고, 누르면 캘린더)
const DOWS = ['일', '월', '화', '수', '목', '금', '토'];
export function dateButton(value, onChange) {
  const [y, m, d] = value.split('-').map(Number);
  const w = new Date(y, m - 1, d).getDay();
  return h('label.date-btn',
    h('span', `${y}.${m}.${d} (${DOWS[w]})`),
    h('input', { type: 'date', value, onchange: (e) => e.target.value && onChange(e.target.value) }));
}
