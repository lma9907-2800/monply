// 여러 화면에서 같이 쓰는 시트들
import { store } from '../store.js';
import { h, openSheet, pickSheet, confirmDialog, notice, amountField, catBadge, dot, chip, Keypad } from '../ui.js';
import { won, signWon, mdw, addDays, today, uid, short, sum } from '../util.js';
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
// rich: 페이 머니·포인트·페이에 연결한 카드까지 보여줌 (지출 기록용)
export function pickPay({ value, onPick, allowNone = false, title = '결제수단', rich = false }) {
  const s = store.state;
  const bal = C.balances(s), pts = C.pointBalances(s);
  const options = [];
  for (const a of C.payOptions(s)) {
    const left = () => dot(a.color || '#C9CFD6', 12);
    if (a.type !== 'pay') {
      options.push({ value: a.id, label: a.name, sub: C.accSub(a), left: left() });
      continue;
    }
    options.push({ value: a.id, label: `${a.name} 머니`, sub: `${C.accSub(a)} · 잔액 ${won(bal[a.id])}원`, left: left() });
    if (!rich) continue;
    if (pts[a.id] > 0 || Number(a.pointsOpening) > 0) options.push({ value: 'pt|' + a.id, label: `${a.name} 포인트`, sub: `포인트 ${won(pts[a.id])}`, left: left() });
    for (const lid of a.links || []) {
      const l = C.acc(s, lid);
      if (l && !l.deleted) options.push({ value: `${lid}|${a.id}`, label: `${a.name} · ${l.name}`, sub: `연결한 ${l.type === 'credit' ? '카드' : '계좌'}로 결제`, left: left() });
    }
  }
  if (allowNone) options.push({ value: null, label: '없음', sub: '그때그때 고르기' });
  return pickSheet({ title, options, value, onPick });
}

// 결제수단 값 → 지출 기록 칸 (포인트 섞어 내기 포함)
export function payFields(s, v, amount, mixPts = 0) {
  const d = C.decodePay(v);
  if (d.ptsAll) return { payId: d.payId, viaId: null, pts: amount, ptsFrom: d.payId };
  const p = C.payOfValue(s, v);
  const pts = p ? Math.min(Number(mixPts) || 0, amount) : 0;
  return { payId: d.payId, viaId: d.viaId, pts, ptsFrom: pts ? p.id : null };
}

// 결제수단 전체(첫 번째 + 포인트 + 두 번째) → 기록 칸. 잘못되면 문자열(안내)
export function buildPay(s, d, amount) {
  const f = { ...payFields(s, d.pay, amount, d.mix), pay2Id: null, pay2Via: null, pay2Amt: 0 };
  if (d.split2 && d.pay2 && d.pay2Amt) {
    if (d.pay2Amt > amount - (f.pts || 0)) return '나눠 낸 금액이 너무 커요';
    const p2 = C.decodePay(d.pay2);
    if (p2.ptsAll) {
      if (f.ptsFrom && f.ptsFrom !== p2.payId) return '포인트는 한 페이에서만 쓸 수 있어요';
      f.pts = (f.pts || 0) + d.pay2Amt;
      f.ptsFrom = p2.payId;
    } else Object.assign(f, { pay2Id: p2.payId, pay2Via: p2.viaId, pay2Amt: d.pay2Amt });
  }
  return f;
}
// 여러 카테고리로 나눌 때 결제수단 몫도 금액 비율대로 나눔
export function splitPayFields(f, parts, total) {
  let ptsLeft = f.pts || 0, p2Left = f.pay2Amt || 0;
  return parts.map((p, i) => {
    const last = i === parts.length - 1;
    const pts = last ? ptsLeft : Math.round(((f.pts || 0) * p.amount) / total);
    const p2 = last ? p2Left : Math.round(((f.pay2Amt || 0) * p.amount) / total);
    ptsLeft -= pts; p2Left -= p2;
    return { ...f, pts, ptsFrom: pts ? f.ptsFrom : null, pay2Amt: p2, pay2Id: p2 ? f.pay2Id : null, pay2Via: p2 ? f.pay2Via : null };
  });
}
// 두 결제수단으로 나눠 내기 칸
export function pay2Block(s, d, rerender, { pinned = false } = {}) {
  if (!d.split2) {
    return h('button.text-btn', { style: { fontSize: '14px', marginTop: '6px' }, onclick: () => { d.split2 = true; rerender(); } }, '+ 다른 결제수단과 나눠 내기');
  }
  const first = Math.max(0, (d.amount || 0) - (d.mix || 0) - (d.pay2Amt || 0));
  const firstEl = h('b', won(first) + '원');
  return h('div', { style: { background: 'var(--c-panel)', borderRadius: '14px', padding: '12px', marginTop: '10px' } },
    h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: '8px' } },
      h('span.sub', { style: { flex: 1 } }, '두 번째 결제수단'),
      h('button.text-btn.gray', { style: { fontSize: '13px', padding: 0 }, onclick: () => { d.split2 = false; d.pay2 = null; d.pay2Amt = 0; rerender(); } }, '빼기')),
    selectRow(dot(C.acc(s, C.decodePay(d.pay2).payId)?.color || '#ddd', 12), C.payValueLabel(s, d.pay2) || '고르기',
      () => pickPay({ rich: true, value: d.pay2, onPick: (v) => { d.pay2 = v; rerender(); } })),
    h('div', { style: { marginTop: '8px' } },
      amountField({ value: d.pay2Amt, replaceOnType: true, pinned, placeholder: '이 결제수단으로 낸 금액', onChange: (v) => {
        d.pay2Amt = v;
        firstEl.textContent = won(Math.max(0, (d.amount || 0) - (d.mix || 0) - v)) + '원';
      } })),
    h('div.sub', { style: { marginTop: '6px' } }, `${C.payValueLabel(s, d.pay) || '첫 번째 결제수단'} `, firstEl));
}

// 페이 머니가 모자라면 충전할지 물어보기. 계속 진행하면 true
export async function ensurePayMoney(f, amount, date) {
  const s = store.state;
  const a = C.acc(s, f.payId);
  if (!a || a.type !== 'pay') return true;
  const cash = amount - (f.pts || 0);
  const have = C.balances(s)[a.id];
  if (cash <= have) return true;
  const short = cash - have;
  const unit = Number(a.chargeUnit) || 10000;
  const charge = Math.ceil(short / unit) * unit;
  const from = C.acc(s, a.chargeFromId);
  Keypad.close();
  const ok = await confirmDialog({
    title: `${a.name} 머니가 ${won(short)}원 모자라요`,
    body: from ? `${from.name}에서 ${won(charge)}원 충전하고 저장할까요?` : '충전 통장이 정해지지 않았어요. 그냥 저장할까요?',
    ok: from ? '충전하고 저장' : '그냥 저장',
    cancel: from ? '그냥 저장' : '취소',
  });
  if (ok && from) {
    store.commit((st) => { st.ledger.push({ id: uid(), kind: 'transfer', charge: true, date: date || today(), fromId: from.id, toId: a.id, amount: charge, memo: '충전' }); });
  }
  return ok || !!from;
}

// 페이 충전
export function chargeSheet(payId) {
  const s = store.state;
  const a = C.acc(s, payId);
  const d = { amount: Number(a.chargeUnit) || 10000, fromId: a.chargeFromId, date: today() };
  openSheet({
    title: `${a.name} 충전`,
    render: (sh) => {
      const from = C.acc(store.state, d.fromId);
      const amt = amountField({ value: d.amount, replaceOnType: true, onChange: (v) => (d.amount = v) });
      return [
        h('div.sub', { style: { marginBottom: '12px' } }, `지금 머니 ${won(C.balances(store.state)[a.id])}원`),
        h('div.field', h('div.field-label', '충전 금액'), amt,
          h('div.chips', { style: { marginTop: '8px' } }, [10000, 30000, 50000, 100000].map((v) =>
            chip('+' + (v / 10000) + '만', false, () => { d.amount += v; amt.setValue(d.amount); })),
            chip('지우기', false, () => { d.amount = 0; amt.setValue(0); }))),
        h('div.field', h('div.field-label', '어느 통장에서'),
          selectRow(dot(from?.color || '#ddd', 12), from?.name || '고르기', () => pickAccount({ value: d.fromId, types: ['bank'], onPick: (v) => { d.fromId = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '날짜'), dateNav(d.date, (v) => { d.date = v; sh.render(); })),
        h('div.bottom-cta', h('button.btn.wide', {
          onclick: () => {
            if (!d.amount) return notice('금액을 적어 주세요');
            if (!d.fromId) return notice('충전할 통장을 골라 주세요');
            sh.close();
            store.commit((st) => {
              st.ledger.push({ id: uid(), kind: 'transfer', charge: true, date: d.date, fromId: d.fromId, toId: a.id, amount: d.amount, memo: '충전' });
            }, { undo: true });
            notice(`${a.name} ${won(d.amount)}원 충전했어요`, { undo: () => store.undo() });
          },
        }, '충전')),
      ];
    },
  });
}

export function pickAccount({ value, onPick, types = ['bank', 'saving'], title = '통장' }) {
  const s = store.state;
  return pickSheet({
    title, value, onPick,
    options: C.accs(s).filter((a) => types.includes(a.type)).map((a) => ({
      value: a.id, label: a.name, sub: C.accSub(a), left: dot(a.color || '#C9CFD6', 12),
    })),
  });
}

export const selectRow = (left, label, onclick) =>
  h('button.select-row', { onclick }, left, h('span.grow', label), h('span.chev', '›'));

// ---------- 예정 → 완료 (실제 금액 적기) ----------
export function completeSheet(entry, { onDone } = {}) {
  const s = store.state;
  const d = { amount: entry.amount, date: entry.date > today() ? today() : entry.date, pay: C.encodePay(entry), memo: entry.memo || '' };
  const planned = entry.amount;
  return openSheet({
    title: (entry.memo || C.cat(s, entry.categoryId)?.name || '예정 지출') + ' 완료',
    render: (sh) => {
      const diffEl = h('div.sub', { style: { minHeight: '20px', marginTop: '6px' } });
      const paintDiff = () => {
        const diff = d.amount - planned;
        diffEl.textContent = diff === 0 ? `예정 ${won(planned)}원 그대로` : `예정보다 ${won(Math.abs(diff))}원 ${diff > 0 ? '더' : '덜'}`;
        diffEl.className = 'sub' + (diff > 0 ? ' over-text' : '');
      };
      paintDiff();
      return [
        h('div.field', h('div.field-label', '실제 금액'),
          amountField({ value: d.amount, onChange: (v) => { d.amount = v; paintDiff(); }, replaceOnType: true }), diffEl),
        h('div.field', h('div.field-label', '날짜'), dateNav(d.date, (v) => { d.date = v; sh.render(); })),
        h('div.field', h('div.field-label', '결제수단'),
          selectRow(dot(C.acc(s, C.decodePay(d.pay).payId)?.color || '#ddd', 12), C.payValueLabel(s, d.pay) || '고르기', () => pickPay({ rich: true, value: d.pay, onPick: (v) => { d.pay = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '메모'),
          h('input.input', { value: d.memo, placeholder: '메모', oninput: (e) => (d.memo = e.target.value) })),
        h('div.bottom-cta', h('button.btn.wide', {
          onclick: async () => {
            const f = payFields(store.state, d.pay, d.amount);
            if (!(await ensurePayMoney(f, d.amount, d.date))) return;
            sh.close();
            store.commit((st) => {
              const e = st.entries.find((x) => x.id === entry.id);
              Object.assign(e, { status: 'done', plannedAmount: planned, amount: d.amount, date: d.date, ...f, memo: d.memo, snoozeUntil: null });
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

export function moveBudget(key, fromId, toId, amount, { silent = false, memo = '' } = {}) {
  store.commit((st) => {
    const m = st.months[key];
    m.alloc[fromId] = (Number(m.alloc[fromId]) || 0) - amount;
    m.alloc[toId] = (Number(m.alloc[toId]) || 0) + amount;
    m.adjustments.push({ id: uid(), date: today(), fromId, toId, amount, memo: memo || undefined });
  }, { undo: true });
  if (!silent) notice(`${won(amount)}원 옮겼어요`, { undo: () => store.undo() });
}

// ---------- 지출 상세 (수정·삭제) ----------
export function entrySheet(entry) {
  const s = store.state;
  const d = {
    ...entry, pay: C.encodePay(entry),
    mix: entry.pts && entry.pts < entry.amount ? entry.pts : 0,
    settleOn: !!entry.settle, settleExpect: entry.settle?.expect || 0,
    split2: !!entry.pay2Id, pay2: entry.pay2Id ? (entry.pay2Via ? `${entry.pay2Id}|${entry.pay2Via}` : entry.pay2Id) : null, pay2Amt: entry.pay2Amt || 0,
    extra: [], // 카테고리 나누기: [{ categoryId, amount }]
  };
  const isPlanned = entry.status === 'planned';
  const isBack = entry.kind === 'payback';
  return openSheet({
    title: isBack ? '페이백' : isPlanned ? '예정 지출' : '지출',
    render: (sh) => {
      const c = C.cat(s, d.categoryId);
      const extraSum = sum(d.extra, (x) => x.amount || 0);
      return [
        h('div.field', h('div.field-label', '금액'), amountField({ value: d.amount, onChange: (v) => (d.amount = v), onDone: () => sh.render(), replaceOnType: true })),
        h('div.field', h('div.field-label', '카테고리'),
          selectRow(c ? dot(c.color, 12) : null, c?.name || '선택', () => pickCategory({ value: d.categoryId, onPick: (v) => { d.categoryId = v; sh.render(); } })),
          d.extra.length ? h('div.sub', { style: { marginTop: '6px' } }, `${c?.name || ''} `, h('b', won(Math.max(0, d.amount - extraSum)) + '원'), ' (나머지)') : null,
          d.extra.map((x, i) => {
            const xc = C.cat(s, x.categoryId);
            return h('div.split-row',
              h('button.chip', { style: { flex: '0 0 auto' }, onclick: () => pickCategory({ value: x.categoryId, onPick: (v) => { x.categoryId = v; sh.render(); } }) }, xc ? [dot(xc.color), xc.name] : '카테고리'),
              amountField({ value: x.amount, replaceOnType: true, onChange: (v) => (x.amount = v), onDone: () => sh.render() }),
              h('button.icon-btn', { onclick: () => { d.extra.splice(i, 1); sh.render(); }, 'aria-label': '빼기' }, '✕'));
          }),
          !isBack ? h('button.text-btn', { style: { fontSize: '14px', marginTop: '6px' }, onclick: () => { d.extra.push({ categoryId: null, amount: 0 }); sh.render(); } }, '+ 카테고리 나누기') : null),
        isBack
          ? h('div.field', h('div.field-label', '들어온 곳'), h('div.select-row', C.entryPayLabel(s, d)))
          : h('div.field', h('div.field-label', '결제수단'),
            selectRow(dot(C.acc(s, C.decodePay(d.pay).payId)?.color || '#ddd', 12), C.payValueLabel(s, d.pay) || '고르기', () => pickPay({ rich: true, value: d.pay, onPick: (v) => { d.pay = v; d.mix = 0; sh.render(); } })),
            C.payOfValue(s, d.pay) && !C.decodePay(d.pay).ptsAll ? h('div', { style: { marginTop: '8px' } }, h('div.sub', { style: { marginBottom: '6px' } }, '포인트로 같이 낸 금액'),
              amountField({ value: d.mix, replaceOnType: true, onChange: (v) => (d.mix = v) })) : null,
            pay2Block(s, d, () => sh.render())),
        h('div.field', h('div.field-label', '날짜'), dateNav(d.date, (v) => { d.date = v; sh.render(); })),
        h('div.field', h('div.field-label', '메모'),
          h('input.input', { value: d.memo || '', placeholder: '메모', oninput: (e) => (d.memo = e.target.value) })),
        !isBack && !d.extra.length ? settleFields(d, () => sh.render()) : null,
        entry.settle ? h('div', { style: { background: 'var(--c-panel)', borderRadius: '14px', padding: '12px', marginBottom: '12px' } },
          h('div', { style: { display: 'flex', alignItems: 'center' } },
            h('div', { style: { flex: 1 } },
              h('div', entry.settle.done ? '정산 끝' : `받을 돈 ${won(C.settleLeft(entry))}원`),
              h('div.sub', `받은 돈 ${won(C.settleGot(entry))}원 · 내 몫 ${won(C.myShare(entry))}원`)),
            !entry.settle.done ? h('button.btn.small', { onclick: () => { sh.close(); receiveSheet(entry); } }, '받았어요') : null)) : null,
        !isPlanned && !isBack ? h('button.check-row', { style: { width: '100%' }, onclick: () => { d.noBalance = !d.noBalance; sh.render(); } },
          h('span.checkbox' + (d.noBalance ? '.on' : ''), d.noBalance ? '✓' : ''),
          h('div', { style: { flex: 1, textAlign: 'left' } }, h('div', '잔고에 이미 반영된 지출'), h('div.sub', '통장 잔고는 그대로 두고 예산에만 기록해요'))) : null,
        entry.plannedAmount && !isPlanned ? h('div.sub', { style: { marginBottom: '12px' } }, `예정 금액 ${won(entry.plannedAmount)}원`) : null,
        h('div.bottom-cta', h('div.btn-row',
          h('button.btn.danger', {
            style: { flex: '0 0 96px' },
            onclick: async () => {
              const ok = await confirmDialog({ title: '삭제할까요?', body: `${won(entry.amount)}원 · ${c?.name || ''}`, ok: '삭제', danger: true });
              if (!ok) return;
              sh.close();
              store.commit((st) => {
                C.shiftPreRebalance(st, st.entries.find((x) => x.id === entry.id), -1);
                st.entries = st.entries.filter((x) => x.id !== entry.id);
              }, { undo: true });
              notice('삭제했어요', { undo: () => store.undo() });
            },
          }, '삭제'),
          isPlanned ? h('button.btn.soft', { onclick: () => { sh.close(); completeSheet({ ...entry, amount: d.amount, date: d.date, memo: d.memo, categoryId: d.categoryId, ...payFields(store.state, d.pay, d.amount) }); } }, '완료하기') : null,
          h('button.btn', {
            onclick: () => {
              const st0 = store.state;
              const extras = d.extra.filter((x) => x.categoryId && x.amount);
              const main = d.amount - sum(extras, (x) => x.amount);
              if (main <= 0) return notice('나눈 금액이 전체보다 많아요');
              let fields = null;
              if (!isBack) {
                const whole = buildPay(st0, d, d.amount);
                if (typeof whole === 'string') return notice(whole);
                fields = splitPayFields(whole, [{ amount: main }, ...extras], d.amount);
              }
              sh.close();
              store.commit((st) => {
                const e = st.entries.find((x) => x.id === entry.id);
                C.shiftPreRebalance(st, e, -1);
                const splitId = extras.length ? e.splitId || uid() : e.splitId;
                Object.assign(e, { amount: main, categoryId: d.categoryId, date: d.date, memo: d.memo, noBalance: d.noBalance || undefined, splitId });
                if (fields) Object.assign(e, fields[0]);
                if (!extras.length && d.settleOn && d.settleExpect && d.settleExpect < main) e.settle = { got: [], done: false, ...(e.settle || {}), expect: d.settleExpect };
                else if (!d.settleOn || extras.length) delete e.settle;
                C.shiftPreRebalance(st, e, 1);
                extras.forEach((x, i) => {
                  const n = { id: uid(), date: d.date, amount: x.amount, categoryId: x.categoryId, memo: d.memo, status: e.status, splitId, noBalance: d.noBalance || undefined, ...(fields ? fields[i + 1] : {}) };
                  st.entries.push(n);
                  C.shiftPreRebalance(st, n, 1);
                });
              }, { undo: true });
              notice(extras.length ? `${extras.length + 1}개 카테고리로 나눴어요` : '고쳤어요', { undo: () => store.undo() });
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

// ---------- 정산 (더치페이) ----------
export function settlesSheet() {
  return openSheet({
    title: '받을 정산',
    render: (sh) => {
      const s = store.state;
      const list = C.pendingSettles(s).sort((a, b) => (a.date < b.date ? -1 : 1));
      if (!list.length) return h('div.empty-box', '받을 정산이 없어요');
      return [
        h('div.sub', { style: { marginBottom: '8px' } }, `${list.length}건 · ${won(sum(list, C.settleLeft))}원`),
        list.map((e) => {
          const c = C.cat(s, e.categoryId);
          return h('div.row',
            dot(c?.color || '#ccc', 10),
            h('button.grow', { style: { textAlign: 'left' }, onclick: () => { sh.close(); entrySheet(e); } },
              h('div.ellipsis', e.memo || c?.name), h('div.sub', `${short(e.date)} · 낸 돈 ${won(e.amount)} · 내 몫 ${won(C.myShare(e))}`)),
            h('div', { style: { textAlign: 'right' } },
              h('div', { style: { fontWeight: 700 } }, won(C.settleLeft(e))),
              h('button.btn.small', { style: { marginTop: '4px' }, onclick: () => { sh.close(); receiveSheet(e); } }, '받았어요')));
        }),
      ];
    },
  });
}

export function receiveSheet(entry) {
  const s = store.state;
  const def = C.bankOfPay(s, entry.payId) || C.salaryAcc(s)?.id;
  const d = { amount: C.settleLeft(entry), toId: def, date: today(), done: true };
  return openSheet({
    title: `${entry.memo || C.cat(s, entry.categoryId)?.name || ''} 정산`,
    render: (sh) => {
      const to = C.acc(store.state, d.toId);
      return [
        h('div.sub', { style: { marginBottom: '12px' } }, `받을 돈 ${won(C.settleLeft(entry))}원 · 낸 돈 ${won(entry.amount)}원`),
        h('div.field', h('div.field-label', '받은 금액'), amountField({ value: d.amount, replaceOnType: true, onChange: (v) => (d.amount = v) })),
        h('div.field', h('div.field-label', '들어온 곳'),
          selectRow(dot(to?.color || '#ddd', 12), to ? C.payLabel(store.state, to.id) : '고르기',
            () => pickAccount({ value: d.toId, types: ['bank', 'saving', 'pay'], onPick: (v) => { d.toId = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '날짜'), dateNav(d.date, (v) => { d.date = v; sh.render(); })),
        h('button.check-row', { style: { width: '100%' }, onclick: () => { d.done = !d.done; sh.render(); } },
          h('span.checkbox' + (d.done ? '.on' : ''), d.done ? '✓' : ''),
          h('div', { style: { flex: 1, textAlign: 'left' } }, h('div', '정산 끝'), h('div.sub', '끄면 나머지를 나중에 더 받아요'))),
        h('div.bottom-cta', h('div.btn-row',
          h('button.btn.gray', {
            style: { flex: '0 0 auto', padding: '0 14px' },
            onclick: () => {
              sh.close();
              store.commit((st) => { st.entries.find((x) => x.id === entry.id).settle.done = true; }, { undo: true });
              notice('정산을 끝냈어요. 못 받은 돈은 내 몫으로 잡혀요', { undo: () => store.undo() });
            },
          }, '못 받았어요'),
          h('button.btn', {
            onclick: () => {
              if (!d.amount) return notice('받은 금액을 적어 주세요');
              if (!d.toId) return notice('들어온 곳을 골라 주세요');
              sh.close();
              store.commit((st) => {
                const e = st.entries.find((x) => x.id === entry.id);
                e.settle.got = [...(e.settle.got || []), { id: uid(), date: d.date, amount: d.amount, toId: d.toId }];
                if (d.done) e.settle.done = true;
              }, { undo: true });
              notice(`${won(d.amount)}원 받았어요`, { undo: () => store.undo() });
            },
          }, '받았어요'))),
      ];
    },
  });
}

// 지출 기록·수정 화면의 정산 칸
export function settleFields(d, rerender, { pinned = false } = {}) {
  const on = !!d.settleOn;
  const amt = Number(d.amount) || 0;
  return h('div', { style: { margin: '4px 0 14px' } },
    h('button.check-row', { style: { width: '100%' }, onclick: () => { d.settleOn = !on; rerender(); } },
      h('span.checkbox' + (on ? '.on' : ''), on ? '✓' : ''),
      h('div', { style: { flex: 1, textAlign: 'left' } }, h('div', '정산 받을 돈 있어요'), h('div.sub', '받을 돈은 빼고 내 몫만 예산에 잡혀요'))),
    on ? h('div', { style: { background: 'var(--c-panel)', borderRadius: '14px', padding: '12px' } },
      h('div.chips', { style: { marginBottom: '8px' } }, [2, 3, 4, 5].map((n) =>
        chip(`${n}명 나누기`, false, () => { d.settleExpect = amt - Math.round(amt / n / 10) * 10; rerender(); }, { style: { background: 'var(--c-surface)' } }))),
      amountField({ value: d.settleExpect || 0, replaceOnType: true, pinned, placeholder: '받을 금액', onChange: (v) => { d.settleExpect = v; mine.textContent = `내 몫 ${won(Math.max(0, amt - v))}원`; } }),
      (mine = h('div.sub', { style: { marginTop: '6px' } }, `내 몫 ${won(Math.max(0, amt - (d.settleExpect || 0)))}원`))) : null);
  var mine; // eslint-disable-line no-var
}
