// 내역
import { h, underlineTabs, chip, dot, catBadge } from '../ui.js';
import { ICON } from '../icons.js';
import { won, today, mdw, monthLabel, ym, addMonths, dayOf, addDays, inRange, sum, diffDays } from '../util.js';
import * as C from '../calc.js';
import { entrySheet, completeSheet, confirmCard } from './sheets.js';
import { openBatch } from './entry.js';

export const ui = { key: null, tab: 'done', cat: null, q: '', searching: false, range: null };

function rangeOf(s, key) {
  const m = s.months[key];
  if (m) return { start: m.start, end: m.end };
  const [y, mo] = key.split('-').map(Number);
  return { start: dayOf(y, mo, 1), end: dayOf(y, mo, 31) };
}

export function render(s, app) {
  if (!ui.key) ui.key = C.currentMonth(s)?.key || ym(today());
  const r = ui.range || rangeOf(s, ui.key);
  const shift = (n) => { ui.key = ym(addMonths(ui.key + '-01', n)); app.render(); };
  const q = ui.q.trim();

  const match = (e) => {
    if (!inRange(e.date, r.start, r.end)) return false;
    if (ui.cat && e.categoryId !== ui.cat) return false;
    if (q) {
      const c = C.cat(s, e.categoryId);
      const hay = [e.memo, c?.name, C.entryPayLabel(s, e), e.kind === 'payback' ? '페이백' : '', String(e.amount)].join(' ');
      if (!hay.includes(q)) return false;
    }
    return true;
  };
  const list = s.entries.filter((e) => e.status === (ui.tab === 'done' ? 'done' : 'planned') && match(e))
    .sort((a, b) => (a.date === b.date ? 0 : ui.tab === 'done' ? (a.date < b.date ? 1 : -1) : (a.date < b.date ? -1 : 1)));

  const out = [
    h('div.top',
      h('h1', '내역'),
      h('button.icon-btn', { html: ICON.search, onclick: () => { ui.searching = !ui.searching; if (!ui.searching) ui.q = ''; app.render(); }, 'aria-label': '검색' }),
      h('button.chip', { onclick: () => openBatch() }, '간편 기록')),
    ui.range ? h('div', { style: { display: 'flex', justifyContent: 'center', padding: '4px 0 10px' } },
      h('button.chip.on', { onclick: () => { ui.range = null; app.render(); } }, `${ui.range.label}  ✕`)) :
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '0 0 6px' } },
      h('button.icon-btn', { onclick: () => shift(-1) }, '‹'),
      h('div', { style: { fontWeight: 700, fontSize: '17px', minWidth: '120px', textAlign: 'center' } },
        `${ui.key.slice(0, 4) !== today().slice(0, 4) ? ui.key.slice(0, 4) + '년 ' : ''}${monthLabel(ui.key)}`,
        h('div.sub', { style: { fontWeight: 400 } }, `${r.start.slice(5).replace('-', '.')} ~ ${r.end.slice(5).replace('-', '.')}`)),
      h('button.icon-btn', { onclick: () => shift(1) }, '›')),
    ui.searching ? h('div.search', h('input.input', {
      value: ui.q, placeholder: '메모·카테고리·금액 검색', autofocus: true,
      oninput: (e) => { ui.q = e.target.value; const pos = e.target.selectionStart; app.render(); const inp = app.view.querySelector('.search input'); inp?.focus(); inp?.setSelectionRange(pos, pos); },
    })) : null,
    underlineTabs([{ value: 'done', label: '지출' }, { value: 'planned', label: '예정' }], ui.tab, (v) => { ui.tab = v; app.render(); }),
    h('div.chips.scroll', { style: { padding: '12px 16px 4px' } },
      chip('전체', !ui.cat, () => { ui.cat = null; app.render(); }),
      C.cats(s).map((c) => chip([dot(c.color), c.name], ui.cat === c.id, () => { ui.cat = ui.cat === c.id ? null : c.id; app.render(); }))),
  ];

  // 확인 필요 (예정 탭 위쪽)
  if (ui.tab === 'planned') {
    const late = C.confirmItems(s).filter((it) => it.late);
    if (late.length) {
      out.push(h('div.section-label', '확인 필요'));
      late.forEach((it) => out.push(confirmCard(s, it)));
    }
  }

  const total = sum(list, (e) => C.budgetAmount(e));
  out.push(h('div', { style: { padding: '12px 20px 0', display: 'flex', justifyContent: 'space-between' } },
    h('span.sub', ui.tab === 'done' ? `${list.length}건` : `예정 ${list.length}건`),
    h('span', { style: { fontWeight: 700 } }, won(total) + '원')));

  if (!list.length) {
    out.push(h('div.empty-box', ui.tab === 'done' ? '기록한 지출이 없어요' : '예정된 지출이 없어요'));
    return out;
  }

  const t = today();
  const byDate = {};
  for (const e of list) (byDate[e.date] ||= []).push(e);
  const box = h('div.block.flat');
  for (const [date, es] of Object.entries(byDate)) {
    box.append(h('div.day-head', h('span', date === t ? '오늘 · ' + mdw(date) : mdw(date)), h('span', won(sum(es, (e) => C.budgetAmount(e))))));
    for (const e of es) {
      const c = C.cat(s, e.categoryId);
      const late = e.status === 'planned' && e.autoId && diffDays(e.date, t) > 3;
      box.append(h('div.entry-row',
        e.status === 'planned'
          ? h('button.circle', { onclick: (ev) => { ev.stopPropagation(); completeSheet(e); }, 'aria-label': '완료하기' })
          : catBadge(c),
        h('button.grow', { style: { textAlign: 'left' }, onclick: () => entrySheet(e) },
          h('div.ellipsis', e.memo || c?.name || (e.kind === 'payback' ? '페이백' : '기타'), e.kind === 'payback' ? h('span.tag', '페이백') : null, e.noBalance ? h('span.tag', '잔고 반영됨') : null, e.settle ? h('span.tag' + (e.settle.done ? '' : '.warn'), e.settle.done ? '정산 끝' : '정산 대기') : null, late ? h('span.tag.warn', '확인 필요') : null, e.splitId ? h('span.tag', '나눔') : null),
          h('div.sub.ellipsis', [c?.name, C.entryPayLabel(s, e)].filter(Boolean).join(' · '))),
        h('button.amt-col' + (e.kind === 'payback' ? '.ok-text' : ''), { onclick: () => entrySheet(e) },
          (e.kind === 'payback' ? '+' : '') + won(e.amount),
          e.settle ? h('div.sub', { style: { fontWeight: 400, textAlign: 'right' } }, '내 몫 ' + won(C.myShare(e))) : null,
          e.plannedAmount && e.plannedAmount !== e.amount ? h('div.sub', { style: { fontWeight: 400, textAlign: 'right' } }, '예정 ' + won(e.plannedAmount)) : null)));
    }
  }
  out.push(box);
  return out;
}
void addDays;
