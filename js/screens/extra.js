// 추가 편성: 예산 늘리기(새로 들어온 돈 / 내 통장에 있던 돈) · 통장끼리 옮기기
import { store } from '../store.js';
import { h, openSheet, amountField, chip, dot, notice, confirmDialog, Keypad } from '../ui.js';
import { won, today, uid, sum, inRange } from '../util.js';
import * as C from '../calc.js';
import { pickAccount, dateNav, selectRow } from './sheets.js';

export function extraSheet(key, { mode = 'acc', fromId = null } = {}) {
  const s0 = store.state;
  const only = mode === 'move'; // 잔고 탭에서 열면 옮기기만
  const d = {
    mode, // 'new' 새로 들어온 돈 · 'acc' 내 통장에 있던 돈 · 'move' 통장끼리 옮기기
    amount: 0, fromId, toId: null, date: today(),
    cats: {}, order: [], week: 'now',
  };
  return openSheet({
    title: only ? '통장끼리 옮기기' : '추가 편성',
    tall: true,
    render: (sh) => {
      const s = store.state;
      const m = s.months[key];
      const accs = (types) => ['bank', 'saving', 'pay'].filter((t) => types.includes(t));
      const accRow = (label, field, types, optional) => {
        const a = C.acc(s, d[field]);
        return h('div.field', h('div.field-label', label),
          selectRow(dot(a?.color || '#ddd', 12), a ? C.payLabel(s, a.id) : optional ? '같은 통장 (이체 없음)' : '고르기',
            () => pickAccount({ value: d[field], types: accs(types), title: label, onPick: (v) => { d[field] = v; sh.render(); } })));
      };
      const fromBal = d.fromId ? C.balances(s)[d.fromId] || 0 : 0;
      const signed = (n) => (n < 0 ? '−' : '') + won(Math.abs(n));
      const catSum = sum(Object.values(d.cats));
      const left = d.amount - catSum;
      const weeklyIn = d.order.some((id) => C.cat(s, id)?.weekly && d.cats[id]);

      const body = [
        only ? null : h('div.seg', { style: { marginBottom: '16px' } },
          [['acc', '통장 돈 예산에'], ['new', '새로 들어온 돈'], ['move', '통장끼리 옮기기']].map(([v, l]) =>
            h('button' + (d.mode === v ? '.on' : ''), { onclick: () => { d.mode = v; sh.render(); } }, l))),
        h('div.sub', { style: { marginBottom: '14px' } },
          d.mode === 'acc' ? '예산 밖 통장(경조사 통장 등)에 있던 돈을 이번 달 예산에 더해요.'
            : d.mode === 'new' ? '부수입·환급처럼 새로 들어온 돈을 예산에 더해요.'
              : '예산은 그대로, 통장 사이 돈만 옮겨요.'),
        d.mode === 'acc' ? accRow('어느 통장에서', 'fromId', ['bank', 'saving', 'pay']) : null,
        d.mode === 'move' ? accRow('보내는 통장', 'fromId', ['bank', 'saving', 'pay']) : null,
        d.mode !== 'new' && d.fromId ? h('div.sub', { style: { margin: '-8px 0 16px 4px' } }, '지금 잔고 ', h('b', { style: { color: 'var(--c-text)' } }, signed(fromBal) + '원')) : null,
        h('div.field', h('div.field-label', '금액'), amountField({ value: d.amount, replaceOnType: true, onChange: (v) => { d.amount = v; }, onDone: () => sh.render() }),
          d.mode !== 'new' && d.fromId && fromBal > 0
            ? h('div.chips', { style: { marginTop: '8px' } }, chip(`전액 ${won(fromBal)}원`, d.amount === fromBal, () => { d.amount = d.amount === fromBal ? 0 : fromBal; sh.render(); })) : null),
        d.mode === 'new' ? accRow('들어온 통장', 'toId', ['bank', 'saving', 'pay']) : null,
        d.mode === 'acc' ? accRow('옮길 통장 (선택)', 'toId', ['bank', 'saving', 'pay'], true) : null,
        d.mode === 'move' ? accRow('받는 통장', 'toId', ['bank', 'saving', 'pay']) : null,
        h('div.field', h('div.field-label', '날짜'), dateNav(d.date, (v) => { d.date = v; sh.render(); })),
      ];

      if (d.mode !== 'move') {
        body.push(h('div.field',
          h('div.field-label', '어느 카테고리에 더할까요?'),
          h('div.chips', { style: { marginBottom: '10px' } }, C.cats(s).map((c) => chip([dot(c.color), c.name], d.order.includes(c.id), () => {
            if (d.order.includes(c.id)) { d.order = d.order.filter((x) => x !== c.id); delete d.cats[c.id]; }
            else { d.order.push(c.id); d.cats[c.id] = d.order.length === 1 ? d.amount : Math.max(0, d.amount - sum(Object.values(d.cats))); }
            sh.render();
          }))),
          d.order.map((id) => {
            const c = C.cat(s, id);
            return h('div.split-row',
              h('span', { style: { width: '96px' } }, dot(c.color), ' ', c.name),
              amountField({ value: d.cats[id] || 0, replaceOnType: true, onChange: (v) => { d.cats[id] = v; }, onDone: () => sh.render() }));
          }),
          d.order.length ? h('div.sub' + (left !== 0 ? '.over-text' : ''), { style: { marginTop: '6px' } },
            left === 0 ? '딱 맞게 나눴어요' : left > 0 ? `${won(left)}원 남았어요` : `${won(-left)}원 넘었어요`) : null));
        if (weeklyIn) {
          body.push(h('div.field', h('div.field-label', '주간 예산에는'),
            h('div.seg',
              h('button' + (d.week === 'now' ? '.on' : ''), { onclick: () => { d.week = 'now'; sh.render(); } }, '이번 주에 더하기'),
              h('button' + (d.week === 'spread' ? '.on' : ''), { onclick: () => { d.week = 'spread'; sh.render(); } }, '남은 주에 골고루'))));
        }
      }
      body.push(h('div.bottom-cta', h('button.btn.wide', { onclick: () => save(sh, key) }, d.mode === 'move' ? '옮기기' : '예산에 더하기')));
      void m;
      return body;
    },
  });

  async function save(sh, key) {
    Keypad.close();
    const s = store.state;
    if (!d.amount) return notice('금액을 적어 주세요');
    if (d.mode === 'move') {
      if (!d.fromId || !d.toId) return notice('통장을 골라 주세요');
      if (d.fromId === d.toId) return notice('다른 통장을 골라 주세요');
    }
    if (d.mode === 'new' && !d.toId) return notice('들어온 통장을 골라 주세요');
    if (d.mode === 'acc' && !d.fromId) return notice('어느 통장 돈인지 골라 주세요');
    if (d.mode !== 'move') {
      if (!d.order.length) return notice('카테고리를 골라 주세요');
      const left = d.amount - sum(Object.values(d.cats));
      if (left !== 0) return notice(left > 0 ? `${won(left)}원을 더 나눠 주세요` : `${won(-left)}원 넘었어요`);
    }
    const name = (id) => C.payLabel(s, id);
    const lines = d.mode === 'move'
      ? `${name(d.fromId)} → ${name(d.toId)}`
      : d.order.filter((id) => d.cats[id]).map((id) => `${C.cat(s, id).name} +${won(d.cats[id])}`).join(', ');
    const ok = await confirmDialog({
      title: d.mode === 'move' ? `${won(d.amount)}원 옮길까요?` : `예산에 ${won(d.amount)}원 더할까요?`,
      body: d.mode === 'acc' && d.toId && d.toId !== d.fromId ? `${lines}\n${name(d.fromId)} → ${name(d.toId)} 이체도 기록해요` : lines,
      ok: d.mode === 'move' ? '옮기기' : '더하기',
    });
    if (!ok) return;
    sh.close();
    store.commit((st) => {
      const m = st.months[key];
      // 돈 움직임
      if (d.mode === 'new') st.ledger.push({ id: uid(), kind: 'income', date: d.date, toId: d.toId, amount: d.amount, monthKey: key, memo: '추가 편성' });
      if ((d.mode === 'acc' || d.mode === 'move') && d.toId && d.toId !== d.fromId) {
        st.ledger.push({ id: uid(), kind: 'transfer', date: d.date, fromId: d.fromId, toId: d.toId, amount: d.amount, memo: d.mode === 'move' ? '통장끼리 옮기기' : '추가 편성' });
      }
      if (d.mode === 'move') {
        if (m) m.adjustments.push({ id: uid(), date: d.date, kind: 'move', fromAcc: d.fromId, toAcc: d.toId, amount: d.amount });
        return;
      }
      // 예산 늘리기 (주간 예산은 바꾸기 전 값으로 먼저 고정)
      const limBefore = Object.fromEntries(C.weekInfo(st, m).map((w) => [w.start, w.limit]));
      for (const id of d.order) if (d.cats[id]) m.alloc[id] = (Number(m.alloc[id]) || 0) + d.cats[id];
      m.extra = (Number(m.extra) || 0) + d.amount;
      m.adjustments.push({ id: uid(), date: d.date, kind: 'extra', source: d.mode, fromId: d.fromId, toId: d.toId, amount: d.amount, cats: { ...d.cats } });
      // 주간 예산
      const wAdd = sum(d.order.filter((id) => C.cat(st, id)?.weekly), (id) => d.cats[id] || 0);
      if (wAdd) {
        const weeks = C.weekInfo(st, m);
        const lim = { ...limBefore };
        const t = today() < m.start ? m.start : today();
        const live = weeks.filter((w) => w.end >= t);
        const cur = weeks.find((w) => inRange(t, w.start, w.end)) || live[0];
        if (d.week === 'now' || live.length <= 1) { if (cur) lim[cur.start] += wAdd; }
        else {
          const each = Math.floor(wAdd / live.length / 10) * 10;
          live.forEach((w, i) => (lim[w.start] += i === live.length - 1 ? wAdd - each * (live.length - 1) : each));
        }
        m.weekLimits = lim;
      }
    }, { undo: true });
    notice(d.mode === 'move' ? `${won(d.amount)}원 옮겼어요` : `예산에 ${won(d.amount)}원 더했어요`, { undo: () => store.undo() });
  }
}
void C.salaryAcc;
