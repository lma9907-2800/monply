// 예산 탭
import { store } from '../store.js';
import { h, underlineTabs, dot, bar, bar2, openSheet, pickSheet, amountField, chip, confirmDialog, notice } from '../ui.js';
import { ICON } from '../icons.js';
import { won, wonMan, monthLabel, short, today, uid } from '../util.js';
import * as C from '../calc.js';
import { moveBudget } from './sheets.js';
import { openWizard } from './wizard.js';
import { renderWeekly } from './weekly.js';
import { extraSheet } from './extra.js';

export const ui = { key: null, group: null, view: 'week' };
export const showBudget = (app, view = 'week') => { ui.view = view; ui.key = null; app.go('budget'); };

export function render(s, app) {
  const cur = C.currentMonth(s);
  if (!ui.key || !s.months[ui.key]) ui.key = cur?.key || null;
  const m = ui.key ? s.months[ui.key] : null;
  if (!m) {
    return [
      h('div.top', h('h1', '예산')),
      h('div.block', h('div.empty-box', '아직 짠 예산이 없어요'), h('button.btn.wide', { onclick: () => openWizard() }, '이번 달 예산 짜기')),
    ];
  }
  const groups = C.groups(s);
  if (!ui.group || !groups.find((g) => g.id === ui.group)) ui.group = groups[0]?.id;
  const st = C.monthStats(s, m);

  const out = [
    h('div.top',
      h('button', {
        style: { fontSize: '22px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '2px', flex: 1, letterSpacing: '-0.5px' },
        onclick: () => pickSheet({
          title: '어느 달 예산을 볼까요',
          value: m.key,
          options: C.monthList(s).slice().reverse().map((x) => ({ value: x.key, label: `${x.key.slice(0, 4)}년 ${monthLabel(x.key)}`, sub: `${short(x.start)} ~ ${short(x.end)}${x.confirmed ? '' : ' · 짜는 중'}` })),
          onPick: (v) => { ui.key = v; app.render(); },
        }),
      }, `${monthLabel(m.key)} 예산`, h('span', { style: { width: '22px', display: 'inline-grid', color: 'var(--c-text3)' }, html: ICON.down })),
      h('button.icon-btn', { html: ICON.plus, 'aria-label': '예산 메뉴', onclick: () => menu(s, m) })),
    underlineTabs([{ value: 'week', label: '주간' }, { value: 'month', label: '월간' }], ui.view, (v) => { ui.view = v; app.view.scrollTop = 0; app.render(); }),
  ];
  if (ui.view === 'week') return [...out, ...renderWeekly(s, m, app)];
  out.push(
    h('div.block.t-sum', { style: { marginTop: '14px' } },
      h('div.sub', '남은 예산'),
      h('div.big-num.u' + (st.total.left < 0 ? '.over-text' : ''), won(st.total.left) + '원'),
      h('div.sub', `예산 ${won(st.total.budget)} · 쓴 돈 ${won(st.total.spent)} · 예정 ${won(st.total.planned)}`),
      !m.confirmed ? h('button.text-btn', { onclick: () => openWizard({ key: m.key }) }, '아직 확정 전이에요 · 마저 짜기 ›') : null));

  // 묶음 탭 + 표
  out.push(underlineTabs(groups.map((g) => ({ value: g.id, label: g.name })), ui.group, (v) => { ui.group = v; app.render(); }));
  const list = C.catsOf(s, ui.group);
  const gt = st.byGroup[ui.group] || { budget: 0, spent: 0, planned: 0, left: 0 };
  out.push(h('div.block', { style: { marginTop: '12px', padding: '6px 16px 12px' } },
    h('table.table',
      h('thead', h('tr', ['카테고리', '예산', '쓴 돈', '예정', '남음'].map((x) => h('th', x)))),
      h('tbody',
        list.map((c) => {
          const x = st.by[c.id];
          return h('tr.click', { onclick: () => adjustSheet(c.id, m.key) },
            h('td.name', dot(c.color), c.name),
            h('td', wonMan(x.budget)),
            h('td', wonMan(x.spent)),
            h('td.muted', wonMan(x.planned)),
            h('td.left-col' + (x.left < 0 ? '.over-text' : ''), wonMan(x.left)));
        }),
        h('tr.total', h('td', '합계'), h('td', wonMan(gt.budget)), h('td', wonMan(gt.spent)), h('td.muted', wonMan(gt.planned)),
          h('td' + (gt.left < 0 ? '.over-text' : ''), wonMan(gt.left))))),
    h('div.sub', { style: { textAlign: 'right', marginTop: '4px' } }, '만 원 단위 · 줄을 누르면 예산을 옮겨요')));
  return out;
}

function menu(s, m) {
  const next = C.nextMonthOf(s, m);
  openSheet({
    title: `${monthLabel(m.key)} 예산`,
    render: (sh) => h('div.pick-list',
      h('button.pick-row', { onclick: () => { sh.close(); openWizard({ key: m.key }); } },
        h('div.pick-text', h('div', '예산 다시 짜기 · 처음 계획 고치기'), h('div.sub', '월급·이월금부터, 지금 값이 채워진 채로 다시 열어요'))),
      m.confirmed ? h('button.pick-row', { onclick: () => { sh.close(); openWizard({ key: m.key, mode: 'balance' }); } },
        h('div.pick-text', h('div', '잔고로 남은 기간 다시 짜기'), h('div.sub', '지금 통장 잔고에서 쓸 금액을 골라, 남은 날 예산만 다시 나눠요'))) : null,
      h('button.pick-row', { onclick: () => { sh.close(); extraSheet(m.key); } },
        h('div.pick-text', h('div', '추가 편성'), h('div.sub', '통장 돈·새로 들어온 돈을 예산에 더하거나, 통장끼리 옮겨요'))),
      h('button.pick-row', { onclick: () => { sh.close(); openWizard(next ? { key: next.key } : { after: m }); } },
        h('div.pick-text', h('div', next ? `${monthLabel(next.key)} 예산 보기` : '다음 달 예산 짜기')))),
  });
}

// 줄 누르면: 상태 → 어디서 → 얼마나 → 옮기기
export function adjustSheet(catId, key) {
  const d = { mode: 'in', otherId: null, amount: 0 };
  openSheet({
    title: C.cat(store.state, catId)?.name,
    render: (sh) => {
      const s = store.state;
      const m = s.months[key];
      const st = C.monthStats(s, m);
      const x = st.by[catId];
      const others = C.cats(s).filter((c) => c.id !== catId)
        .sort((a, b) => st.by[b.id].left - st.by[a.id].left);
      const need = x.left < 0 ? -x.left : 0;
      return [
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '6px', textAlign: 'center', background: 'var(--c-panel)', borderRadius: '16px', padding: '12px 4px', marginBottom: '20px' } },
          [['예산', x.budget], ['쓴 돈', x.spent], ['예정', x.planned], ['남은 예산', x.left]].map(([l, v], i) =>
            h('div', h('div.sub', l), h('div' + (i === 3 && v < 0 ? '.over-text' : ''), { style: { fontWeight: i === 3 ? 700 : 600 } }, won(v))))),
        h('div.seg', { style: { marginBottom: '16px' } },
          h('button' + (d.mode === 'in' ? '.on' : ''), { onclick: () => { d.mode = 'in'; sh.render(); } }, '가져오기'),
          h('button' + (d.mode === 'out' ? '.on' : ''), { onclick: () => { d.mode = 'out'; sh.render(); } }, '보내기')),
        h('div.field-label', d.mode === 'in' ? '어디서 가져올까요?' : '어디로 보낼까요?'),
        h('div.chips', { style: { marginBottom: '18px' } }, others.map((c) => chip(
          [dot(c.color), c.name, h('span', { style: { opacity: 0.7, fontSize: '12px' } }, wonMan(st.by[c.id].left))],
          d.otherId === c.id, () => { d.otherId = c.id; sh.render(); }))),
        h('div.field-label', '얼마나 옮길까요?'),
        amountField({ value: d.amount, replaceOnType: true, onChange: (v) => (d.amount = v) }),
        need ? h('div.sub', { style: { marginTop: '6px' } }, `${won(need)}원 넘쳤어요. 계획이 바뀐 게 아니면 그대로 둬도 돼요.`) : null,
        h('div.bottom-cta', h('button.btn.wide', {
          onclick: async () => {
            if (!d.otherId) return notice(d.mode === 'in' ? '어디서 가져올지 골라 주세요' : '어디로 보낼지 골라 주세요');
            if (!d.amount) return notice('금액을 적어 주세요');
            const from = d.mode === 'in' ? d.otherId : catId;
            const to = d.mode === 'in' ? catId : d.otherId;
            sh.close();
            await confirmMove(key, from, to, d.amount);
          },
        }, '옮기기')),
      ];
    },
  });
}

// 옮기기 확인창: 바뀌기 전/후, 통장이 다르면 이체 안내
async function confirmMove(key, fromId, toId, amount) {
  const s = store.state;
  const m = s.months[key];
  const st = C.monthStats(s, m);
  const fc = C.cat(s, fromId), tc = C.cat(s, toId);
  const fa = C.bankOfCatIn(s, m, fc), ta = C.bankOfCatIn(s, m, tc);
  let already = false;
  const line = (c, before, after) => h('div', { style: { display: 'flex', justifyContent: 'space-between', padding: '6px 0', color: 'var(--c-text)' } },
    h('span', dot(c.color), ' ', c.name), h('span', `${won(before)} → `, h('b', won(after))));
  const body = h('div',
    h('div.sub', { style: { marginBottom: '6px' } }, '예산'),
    line(fc, st.by[fromId].budget, st.by[fromId].budget - amount),
    line(tc, st.by[toId].budget, st.by[toId].budget + amount),
    fa && ta && fa !== ta ? h('div', { style: { background: 'var(--c-panel)', borderRadius: '12px', padding: '12px', marginTop: '12px' } },
      h('div', { style: { fontWeight: 600, color: 'var(--c-text)' } }, '통장 이체도 필요해요'),
      h('div.sub', `${C.payLabel(s, fa)} → ${C.payLabel(s, ta)} ${won(amount)}원`),
      h('button.check-row', { style: { padding: '10px 0 0' }, onclick: (e) => { already = !already; e.currentTarget.querySelector('.checkbox').classList.toggle('on', already); e.currentTarget.querySelector('.checkbox').textContent = already ? '✓' : ''; } },
        h('span.checkbox'), h('span', { style: { color: 'var(--c-text)' } }, '이미 이체했어요'))) : null);
  // 주간 관리 카테고리와 아닌 카테고리 사이면 주간 예산도 바뀜
  const wMove = !!fc.weekly !== !!tc.weekly;
  let wMode = 'now';
  if (wMove) {
    const segEl = h('div.seg', { style: { marginTop: '12px' } });
    const paint = () => segEl.replaceChildren(
      h('button' + (wMode === 'now' ? '.on' : ''), { onclick: () => { wMode = 'now'; paint(); } }, '이번 주에 반영'),
      h('button' + (wMode === 'spread' ? '.on' : ''), { onclick: () => { wMode = 'spread'; paint(); } }, '남은 주에 골고루'));
    paint();
    body.append(h('div', { style: { marginTop: '12px', color: 'var(--c-text)', fontWeight: 600 } }, `주간 예산 ${tc.weekly ? '+' : '−'}${won(amount)}`), segEl);
  }
  let memo = '';
  body.append(h('input.input', { style: { marginTop: '12px', height: '44px', fontSize: '15px' }, placeholder: '옮기는 이유 (선택) · 예: 약속이 늘어서', oninput: (e) => (memo = e.target.value) }));
  const ok = await confirmDialog({ title: `${won(amount)}원 옮길까요?`, body, ok: '옮기기' });
  if (!ok) return;
  const limBefore = Object.fromEntries(C.weekInfo(store.state, m).map((w) => [w.start, w.limit]));
  moveBudget(key, fromId, toId, amount, { silent: true, memo });
  if (wMove) {
    store.commit((st) => {
      const mm = st.months[key];
      const delta = tc.weekly ? amount : -amount;
      const weeks = C.weekInfo(st, mm);
      const t = today() < mm.start ? mm.start : today();
      const live = weeks.filter((w) => w.end >= t);
      const cur = weeks.find((w) => t >= w.start && t <= w.end) || live[0];
      const lim = { ...limBefore };
      if (wMode === 'now' || live.length <= 1) { if (cur) lim[cur.start] += delta; }
      else {
        const each = Math.trunc(delta / live.length / 10) * 10;
        live.forEach((w, i) => (lim[w.start] += i === live.length - 1 ? delta - each * (live.length - 1) : each));
      }
      mm.weekLimits = lim;
    });
  }
  if (fa && ta && fa !== ta) {
    store.commit((st2) => {
      if (already) st2.ledger.push({ id: uid(), kind: 'transfer', date: today(), fromId: fa, toId: ta, amount, memo: '예산 옮기기' });
      else st2.months[key].todos.push({ id: uid(), date: today(), fromId: fa, toId: ta, amount });
    });
  }
  notice(`${won(amount)}원 옮겼어요`, { undo: () => store.undo() });
}

