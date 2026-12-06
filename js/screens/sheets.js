// 여러 화면에서 같이 쓰는 시트들
import { store } from '../store.js';
import { h, openSheet, pickSheet, confirmDialog, notice, amountField, catBadge, dot, chip } from '../ui.js';
import { won, signWon, mdw, addDays, today, uid, short } from '../util.js';
import * as C from '../calc.js';

// ---------- 날짜 ‹ › (가운데 누르면 달력) ----------
export function dateNav(value, onChange, { label } = {}) {
  const input = h('input', {
    type: 'date', value,
    style: { position: 'absolute', inset: 0, opacity: 0, width: '100%' },
    onchange: (e) => e.target.value && onChange(e.target.value),
  });
  return h('div.date-nav',
    h('button', { onclick: () => onChange(addDays(value, -1)), 'aria-label': '전날' }, '‹'),
    h('span', { style: { position: 'relative', padding: '0 4px' } }, label || (value === today() ? '오늘 · ' + mdw(value) : mdw(value)), input),
    h('button', { onclick: () => onChange(addDays(value, 1)), 'aria-label': '다음날' }, '›'));
}

// ---------- 카테고리 고르기 ----------
export function pickCategory({ value, onPick, title = '카테고리' }) {
  const s = store.state;
  return openSheet({
    title,
    render: (sh) => C.groups(s).map((g) => {
      const list = C.catsOf(s, g.id);
      if (!list.length) return null;
      return h('div',
        h('div.field-label', g.name),
        h('div.chips', { style: { marginBottom: '16px' } }, list.map((c) =>
          chip([dot(c.color), c.name], c.id === value, () => { sh.close(); onPick(c.id); }))));
    }),
  });
}

// ---------- 결제수단 고르기 ----------
export function pickPay({ value, onPick, allowNone = false, title = '결제수단' }) {
  const s = store.state;
  const options = C.payOptions(s).map((a) => ({
    value: a.id,
    label: a.name,
    sub: a.type === 'credit' ? '신용카드' : a.check ? '입출금 · 체크카드' : '입출금',
    left: dot(a.color || '#C9CFD6', 12),
  }));
  if (allowNone) options.push({ value: null, label: '없음', sub: '그때그때 고르기' });
  return pickSheet({ title, options, value, onPick });
}

export function pickAccount({ value, onPick, types = ['bank', 'saving'], title = '통장' }) {
  const s = store.state;
  return pickSheet({
    title, value, onPick,
    options: C.accs(s).filter((a) => types.includes(a.type)).map((a) => ({
      value: a.id, label: a.name, sub: C.accTypeLabel[a.type], left: dot(a.color || '#C9CFD6', 12),
    })),
  });
}

export const selectRow = (left, label, onclick) =>
  h('button.select-row', { onclick }, left, h('span.grow', label), h('span.chev', '›'));

// ---------- 예정 → 완료 (실제 금액 적기) ----------
export function completeSheet(entry, { onDone } = {}) {
  const s = store.state;
  const d = { amount: entry.amount, date: entry.date > today() ? today() : entry.date, payId: entry.payId, memo: entry.memo || '' };
  const planned = entry.amount;
  return openSheet({
    title: (entry.memo || C.cat(s, entry.categoryId)?.name || '예정 지출') + ' 완료',
    render: (sh) => {
      const diffEl = h('div.sub', { style: { minHeight: '20px', marginTop: '6px' } });
      const paintDiff = () => {
        const diff = d.amount - planned;
        diffEl.textContent = diff === 0 ? `예정 ${won(planned)}원 그대로` : `예정 ${won(planned)}원보다 ${won(Math.abs(diff))}원 ${diff > 0 ? '더' : '덜'}`;
        diffEl.className = 'sub' + (diff > 0 ? ' over-text' : '');
      };
      paintDiff();
      return [
        h('div.field', h('div.field-label', '실제 금액'),
          amountField({ value: d.amount, onChange: (v) => { d.amount = v; paintDiff(); }, replaceOnType: true }), diffEl),
        h('div.field', h('div.field-label', '날짜'), dateNav(d.date, (v) => { d.date = v; sh.render(); })),
        h('div.field', h('div.field-label', '결제수단'),
          selectRow(dot(C.acc(s, d.payId)?.color || '#ddd', 12), C.payLabel(s, d.payId), () => pickPay({ value: d.payId, onPick: (v) => { d.payId = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '메모'),
          h('input.input', { value: d.memo, placeholder: '메모', oninput: (e) => (d.memo = e.target.value) })),
        h('div.bottom-cta', h('button.btn.wide', {
          onclick: () => {
            sh.close();
            store.commit((st) => {
              const e = st.entries.find((x) => x.id === entry.id);
              Object.assign(e, { status: 'done', plannedAmount: planned, amount: d.amount, date: d.date, payId: d.payId, memo: d.memo, snoozeUntil: null });
            }, { undo: true });
            notice('완료로 옮겼어요', { undo: () => store.undo() });
            const diff = d.amount - planned;
            if (diff !== 0 && entry.autoId) askDiff(entry, diff);
            onDone?.();
          },
        }, '완료')),
      ];
    },
  });
}

// 변동 고정비: 예정과 차이가 나면 매번 물어보기
export function askDiff(entry, diff) {
  const s = store.state;
  const m = C.monthForDate(s, entry.date);
  if (!m) return;
  const reserve = C.cats(s).find((c) => c.name.includes('예비비'));
  const c = C.cat(s, entry.categoryId);
  const opts = [];
  if (reserve && reserve.id !== entry.categoryId) {
    opts.push({ label: diff > 0 ? `예비비에서 ${won(diff)}원 채우기` : `남은 ${won(-diff)}원 예비비로 보내기`, from: diff > 0 ? reserve.id : c.id, to: diff > 0 ? c.id : reserve.id });
  }
  opts.push({ label: diff > 0 ? '다른 카테고리에서 채우기' : '다른 카테고리로 보내기', pick: true });
  opts.push({ label: '그대로 두기' });
  openSheet({
    title: diff > 0 ? `${c?.name} ${won(diff)}원 더 나갔어요` : `${c?.name} ${won(-diff)}원 덜 나갔어요`,
    render: (sh) => [
      h('div.sub', { style: { marginBottom: '12px' } }, diff > 0 ? '모자란 만큼 어디서 가져올까요?' : '남은 만큼 어디로 보낼까요?'),
      h('div.pick-list', opts.map((o) => h('button.pick-row', {
        onclick: () => {
          sh.close();
          if (o.pick) {
            pickCategory({
              title: diff > 0 ? '어디서 가져올까요' : '어디로 보낼까요',
              onPick: (id) => moveBudget(m.key, diff > 0 ? id : c.id, diff > 0 ? c.id : id, Math.abs(diff)),
            });
          } else if (o.from) moveBudget(m.key, o.from, o.to, Math.abs(diff));
        },
      }, h('div.pick-text', o.label)))),
    ],
  });
}

export function moveBudget(key, fromId, toId, amount, { silent = false } = {}) {
  store.commit((st) => {
    const m = st.months[key];
    m.alloc[fromId] = (Number(m.alloc[fromId]) || 0) - amount;
    m.alloc[toId] = (Number(m.alloc[toId]) || 0) + amount;
    m.adjustments.push({ id: uid(), date: today(), fromId, toId, amount });
  }, { undo: true });
  if (!silent) notice(`${won(amount)}원 옮겼어요`, { undo: () => store.undo() });
}

// ---------- 지출 상세 (수정·삭제) ----------
export function entrySheet(entry) {
  const s = store.state;
  const d = { ...entry };
  const isPlanned = entry.status === 'planned';
  return openSheet({
    title: isPlanned ? '예정 지출' : '지출',
    render: (sh) => {
      const c = C.cat(s, d.categoryId);
      return [
        h('div.field', h('div.field-label', '금액'), amountField({ value: d.amount, onChange: (v) => (d.amount = v), replaceOnType: true })),
        h('div.field', h('div.field-label', '카테고리'),
          selectRow(c ? dot(c.color, 12) : null, c?.name || '선택', () => pickCategory({ value: d.categoryId, onPick: (v) => { d.categoryId = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '결제수단'),
          selectRow(dot(C.acc(s, d.payId)?.color || '#ddd', 12), C.payLabel(s, d.payId), () => pickPay({ value: d.payId, onPick: (v) => { d.payId = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '날짜'), dateNav(d.date, (v) => { d.date = v; sh.render(); })),
        h('div.field', h('div.field-label', '메모'),
          h('input.input', { value: d.memo || '', placeholder: '메모', oninput: (e) => (d.memo = e.target.value) })),
        entry.plannedAmount && !isPlanned ? h('div.sub', { style: { marginBottom: '12px' } }, `예정 금액 ${won(entry.plannedAmount)}원`) : null,
        h('div.bottom-cta', h('div.btn-row',
          h('button.btn.danger', {
            style: { flex: '0 0 96px' },
            onclick: async () => {
              const ok = await confirmDialog({ title: '삭제할까요?', body: `${won(entry.amount)}원 · ${c?.name || ''}`, ok: '삭제', danger: true });
              if (!ok) return;
              sh.close();
              store.commit((st) => { st.entries = st.entries.filter((x) => x.id !== entry.id); }, { undo: true });
              notice('삭제했어요', { undo: () => store.undo() });
            },
          }, '삭제'),
          isPlanned ? h('button.btn.soft', { onclick: () => { sh.close(); completeSheet({ ...entry, ...d }); } }, '완료하기') : null,
          h('button.btn', {
            onclick: () => {
              sh.close();
              store.commit((st) => {
                const e = st.entries.find((x) => x.id === entry.id);
                Object.assign(e, { amount: d.amount, categoryId: d.categoryId, payId: d.payId, date: d.date, memo: d.memo });
              }, { undo: true });
              notice('고쳤어요', { undo: () => store.undo() });
            },
          }, '저장'))),
      ];
    },
  });
}

// ---------- "나갔나요?" 처리 ----------
export function snooze(item) {
  const until = addDays(today(), 1);
  store.commit((st) => {
    if (item.type === 'auto') {
      const e = st.entries.find((x) => x.id === item.entry.id);
      if (e) e.snoozeUntil = until;
    } else {
      st.settings.snooze = { ...(st.settings.snooze || {}), [item.key]: until };
    }
  });
  notice('내일 다시 물어볼게요');
}

export function confirmItem(item, amount) {
  const s = store.state;
  if (item.type === 'auto') {
    const planned = item.entry.amount;
    store.commit((st) => {
      const e = st.entries.find((x) => x.id === item.entry.id);
      Object.assign(e, { status: 'done', plannedAmount: planned, amount, snoozeUntil: null });
    }, { undo: true });
    notice(`${item.entry.memo || '자동이체'} ${won(amount)}원 기록했어요`, { undo: () => store.undo() });
    if (amount !== planned) askDiff(item.entry, amount - planned);
  } else if (item.type === 'card') {
    store.commit((st) => {
      st.ledger.push({ id: uid(), kind: 'cardpay', date: today(), cardId: item.card.id, fromId: item.card.payAccountId, amount, payYm: item.payYm });
    }, { undo: true });
    notice(`${item.card.name} ${won(amount)}원 결제 기록했어요`, { undo: () => store.undo() });
  } else if (item.type === 'todo') {
    store.commit((st) => {
      const m = st.months[item.month.key];
      const td = m.todos.find((x) => x.id === item.todo.id);
      td.done = true;
      st.ledger.push({ id: uid(), kind: 'transfer', date: today(), fromId: td.fromId, toId: td.toId, amount, memo: '예산 옮기기' });
    }, { undo: true });
    notice('이체 기록했어요', { undo: () => store.undo() });
  }
  void s;
}

export function itemText(s, it) {
  if (it.type === 'auto') {
    const c = C.cat(s, it.entry.categoryId);
    return { q: `${it.entry.memo || c?.name} 나갔나요?`, sub: `${short(it.date)} · ${C.payLabel(s, it.entry.payId)}`, amount: it.entry.amount };
  }
  if (it.type === 'card') {
    return { q: `${it.card.name} 결제 나갔나요?`, sub: `${short(it.date)} · ${C.payLabel(s, it.card.payAccountId)}에서 · 사용 ${short(it.period.start)}~${short(it.period.end)}`, amount: it.amount };
  }
  return {
    q: '통장 이체 했나요?',
    sub: `${C.payLabel(s, it.todo.fromId)} → ${C.payLabel(s, it.todo.toId)}`,
    amount: it.todo.amount,
  };
}

// 확인 카드 (홈·내역에서 같이 씀)
export function confirmCard(s, it, { compact = false } = {}) {
  const t = itemText(s, it);
  let amount = t.amount;
  const field = amountField({ value: amount, onChange: (v) => (amount = v), replaceOnType: true });
  return h(compact ? 'div' : 'div.confirm-card',
    h('div.q', t.q, it.late ? h('span.tag.warn', '확인 필요') : null),
    h('div.sub', t.sub),
    field,
    h('div.btn-row',
      h('button.btn.gray.small', { onclick: () => snooze(it) }, '아직'),
      h('button.btn.small', { onclick: () => confirmItem(it, amount) }, it.type === 'todo' ? '했어요' : '나갔어요')));
}

export { signWon, catBadge };
