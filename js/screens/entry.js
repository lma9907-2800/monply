// 지출 기록 (빠른 입력) + 간편 기록 (여러 건 한 번에)
import { store } from '../store.js';
import { h, pushPage, openSheet, pickSheet, amountField, chip, dot, notice, confirmDialog, Keypad, sortable } from '../ui.js';
import { won, today, uid, sum } from '../util.js';
import * as C from '../calc.js';
import { dateNav, pickPay, pickCategory, selectRow, payFields, ensurePayMoney, settleFields, buildPay, splitPayFields, pay2Block, pickAccount } from './sheets.js';

const chipCats = (s) => {
  const order = s.settings.chipOrder || [];
  const list = C.cats(s);
  return [...list].sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 999 + list.indexOf(a) : ia) - (ib < 0 ? 999 + list.indexOf(b) : ib);
  });
};

export function openEntry({ date, mode = 'spend', cat } = {}) {
  const d = { mode, date: date || today(), amount: 0, cats: cat ? [cat] : [], split: {}, pay: null, payTouched: false, mix: 0, memo: '', into: null, noBal: null, split2: false, pay2: null, pay2Amt: 0 };
  if (cat) d.pay = C.cat(store.state, cat)?.defaultPayId || null;
  let amountEl;

  const page = pushPage({
    title: '',
    cls: 'white up',
    back: '✕',
    render: (pg) => {
      const s = store.state;
      const back = d.mode === 'back';
      const selected = d.cats.map((id) => C.cat(s, id)).filter(Boolean);
      amountEl = amountField({
        value: d.amount, big: true, pinned: true, placeholder: back ? '얼마 돌려받았나요?' : '얼마 썼나요?', suffix: d.amount ? '원' : '',
        onChange: (v) => { d.amount = v; if (selected.length > 1) pg.render(); },
      });

      // 나눠 쓰기 (카테고리 여러 개)
      let splitRows = null;
      let restEl;
      if (!back && selected.length > 1) {
        const others = selected.slice(0, -1);
        const rest = d.amount - sum(others, (c) => d.split[c.id] || 0);
        splitRows = h('div', { style: { margin: '4px 0 8px' } },
          others.map((c) => h('div.split-row',
            h('span', { style: { width: '92px' } }, dot(c.color), ' ', c.name),
            amountField({ value: d.split[c.id] || 0, replaceOnType: true, pinned: true, onChange: (v) => { d.split[c.id] = v; restEl.textContent = won(d.amount - sum(others, (x) => d.split[x.id] || 0)) + '원'; } }))),
          h('div.split-row',
            h('span', { style: { width: '92px' } }, dot(selected.at(-1).color), ' ', selected.at(-1).name),
            h('div.amt', { style: { background: 'transparent' } }, (restEl = h('span' + (rest < 0 ? '.over-text' : ''), won(rest) + '원')), h('span.sub', { style: { marginLeft: '6px' } }, '나머지'))));
      }

      const combos = s.combos || [];
      const payA = C.acc(s, C.decodePay(d.pay).payId);
      const payP = C.payOfValue(s, d.pay);
      const canMix = !back && payP && !C.decodePay(d.pay).ptsAll;
      const ptsHave = payP ? C.pointBalances(s)[payP.id] : 0;

      const catChips = h('div.chips', chipCats(s).map((c) => chip([dot(c.color), c.name], d.cats.includes(c.id), () => {
        if (back) d.cats = d.cats.includes(c.id) ? [] : [c.id];
        else d.cats = d.cats.includes(c.id) ? d.cats.filter((x) => x !== c.id) : [...d.cats, c.id];
        if (!back && !d.payTouched) {
          const first = C.cat(s, d.cats[0]);
          d.pay = first?.defaultPayId || d.pay;
        }
        pg.render();
      })));

      return [
        h('div.entry-top',
          dateNav(d.date, (v) => { d.date = v; pg.render(); }),
          back ? h('span') : h('button.chip', { onclick: () => { pg.close(); openBatch({ date: d.date }); } }, '간편 기록')),
        h('div', { style: { padding: '8px 20px 0' } },
          h('div.seg', { style: { width: '180px' } },
            h('button' + (!back ? '.on' : ''), { onclick: () => { d.mode = 'spend'; pg.render(); } }, '지출'),
            h('button' + (back ? '.on' : ''), { onclick: () => { d.mode = 'back'; d.cats = d.cats.slice(0, 1); pg.render(); } }, '페이백'))),
        h('div.page-pad',
          amountEl,
          splitRows,
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', margin: '18px 0 10px' } },
            h('span.field-label', { style: { margin: 0, flex: 1 } }, back ? '어느 카테고리 할인인가요? (선택)' : '카테고리', !back && d.cats.length > 1 ? ' · 나눠서 기록' : ''),
            !back && combos.length ? h('button.text-btn', { style: { fontSize: '14px' }, onclick: () => openCombos(d, pg) }, '자주 쓰는 조합') : null,
            h('button.icon-btn', { style: { width: '32px', height: '32px', fontSize: '15px' }, onclick: () => orderSheet(pg), 'aria-label': '순서 바꾸기' }, '⚙')),
          catChips,
          back ? h('div.sub', { style: { marginTop: '8px' } }, '고르면 그 카테고리 쓴 돈에서 빠져요. 안 고르면 잔액만 늘어요.') : null,
          back
            ? h('div.field', { style: { marginTop: '20px' } }, h('div.field-label', '들어온 곳'),
              selectRow(dot(C.acc(s, intoId(d.into))?.color || '#ddd', 12), intoLabel(s, d.into) || '고르기', () => pickInto(d, pg)))
            : h('div.field', { style: { marginTop: '20px' } }, h('div.field-label', '결제수단'),
              selectRow(dot(payA?.color || '#ddd', 12), C.payValueLabel(s, d.pay) || '고르기',
                () => pickPay({ rich: true, value: d.pay, onPick: (v) => { d.pay = v; d.mix = 0; d.payTouched = true; pg.render(); } })),
              canMix && ptsHave > 0 ? h('div', { style: { marginTop: '10px' } },
                h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: '6px' } },
                  h('span.sub', { style: { flex: 1 } }, `포인트로 같이 내기 · 있는 포인트 ${won(ptsHave)}`),
                  h('button.text-btn', { style: { fontSize: '14px' }, onclick: () => { d.mix = Math.min(ptsHave, d.amount); pg.render(); } }, '최대')),
                amountField({ value: d.mix, replaceOnType: true, pinned: true, onChange: (v) => (d.mix = v) })) : null,
              chargeBlock(s, d, () => pg.render()),
              pay2Block(s, d, () => pg.render(), { pinned: true })),
          h('div.field', h('div.field-label', '메모'),
            h('input.input', { value: d.memo, placeholder: back ? '예: 통신비 쿠폰팩, 모두의 카드' : '어디서 썼나요? (선택)', onfocus: () => Keypad.close(), oninput: (e) => (d.memo = e.target.value) })),
          !back && selected.length <= 1 ? settleFields(d, () => pg.render(), { pinned: true }) : null,
          back ? null : noBalRow(s, d, () => pg.render())),
        h('div.bottom-cta', h('button.btn.wide', { onclick: () => (back ? saveBack(d, pg) : save(d, pg)) }, '저장')),
      ];
    },
  });
  setTimeout(() => amountEl?.click(), 280);
  return page;
}

// 페이백 들어온 곳: 'id' (통장·페이 머니) 또는 'pt|payId' (포인트)
const intoId = (v) => (v ? v.replace(/^pt\|/, '') : null);
function intoLabel(s, v) {
  if (!v) return '';
  const a = C.acc(s, intoId(v));
  return v.startsWith('pt|') ? `${a?.name} 포인트` : C.payLabel(s, a?.id);
}
function pickInto(d, pg) {
  const s = store.state;
  const opts = [];
  for (const a of C.accs(s)) {
    if (a.type === 'credit') continue;
    if (a.type === 'pay') {
      opts.push({ value: 'pt|' + a.id, label: `${a.name} 포인트`, left: dot(a.color || '#ccc', 12) });
      opts.push({ value: a.id, label: `${a.name} 머니`, left: dot(a.color || '#ccc', 12) });
    } else opts.push({ value: a.id, label: a.name, sub: C.accSub(a), left: dot(a.color || '#ccc', 12) });
  }
  pickSheet({ title: '어디로 들어왔나요?', options: opts, value: d.into, onPick: (v) => { d.into = v; pg.render(); } });
}

function saveBack(d, pg) {
  if (!d.amount) return notice('금액을 적어 주세요');
  if (!d.into) return pickInto(d, pg);
  const pts = d.into.startsWith('pt|');
  store.commit((st) => {
    st.entries.push({
      id: uid(), kind: 'payback', status: 'done', date: d.date, amount: d.amount, categoryId: d.cats[0] || null,
      toId: pts ? null : d.into, toPts: pts ? intoId(d.into) : null, memo: d.memo,
    });
  }, { undo: true });
  pg.close();
  notice(`페이백 ${won(d.amount)}원 기록했어요`, { undo: () => store.undo() });
}

async function save(d, pg) {
  const s = store.state;
  if (!d.amount) return notice('금액을 적어 주세요');
  if (!d.cats.length) return notice('카테고리를 골라 주세요');
  if (!d.pay) {
    return pickPay({ rich: true, value: null, onPick: (v) => { d.pay = v; d.payTouched = true; pg.render(); save(d, pg); } });
  }
  // 나눠쓰기 금액
  const parts = [];
  if (d.cats.length > 1) {
    const others = d.cats.slice(0, -1);
    const rest = d.amount - sum(others, (id) => d.split[id] || 0);
    if (rest < 0) return notice('나눈 금액이 전체보다 많아요');
    others.forEach((id) => d.split[id] && parts.push({ categoryId: id, amount: d.split[id] }));
    if (rest) parts.push({ categoryId: d.cats.at(-1), amount: rest });
  } else parts.push({ categoryId: d.cats[0], amount: d.amount });

  // 결제수단 (첫 번째 + 포인트 + 두 번째) → 카테고리별로 비율대로 나눔
  const payP = C.payOfValue(s, d.pay);
  if (d.mix && payP && d.mix > C.pointBalances(s)[payP.id]) return notice('가진 포인트보다 많아요');
  const whole = buildPay(s, d, d.amount);
  if (typeof whole === 'string') return notice(whole);
  const ptsAll = C.decodePay(d.pay).ptsAll;
  if (ptsAll && payP && d.amount > C.pointBalances(s)[payP.id]) {
    const ok = await confirmDialog({ title: '포인트가 모자라요', body: `있는 포인트 ${won(C.pointBalances(s)[payP.id])}보다 많아요. 그대로 저장할까요?`, ok: '저장' });
    if (!ok) return;
  }
  const fields = splitPayFields(whole, parts, d.amount);
  // 정산 받을 돈 (카테고리 하나일 때)
  if (d.settleOn && d.settleExpect && parts.length === 1) {
    if (d.settleExpect >= d.amount) return notice('받을 돈이 낸 돈보다 많아요');
    fields[0].settle = { expect: d.settleExpect, got: [], done: false };
  }
  const noBal = isNoBal(s, d);
  const chg = noBal ? null : chargeInfo(s, d);
  if (chg?.on && !chg.amount) return notice('충전 금액을 적어 주세요');
  if (chg?.on && !chg.from) return notice('충전한 통장을 골라 주세요');
  const chargeRec = chg?.on ? { id: uid(), kind: 'transfer', charge: true, date: d.date, fromId: chg.from.id, toId: chg.pay.id, amount: chg.amount, memo: '충전' } : null;
  if (!noBal && !chargeRec && !(await ensurePayMoney({ ...whole, pts: (whole.pts || 0) + (whole.pay2Amt || 0) }, d.amount, d.date))) return;
  if (!noBal && whole.pay2Id && !(await ensurePayMoney({ payId: whole.pay2Id, pts: d.amount - whole.pay2Amt }, d.amount, d.date))) return;

  // 예정 지출과 맞는지
  let match = null;
  if (parts.length === 1) {
    match = C.findPlannedMatch(s, { date: d.date, categoryIds: [parts[0].categoryId] });
    if (match) {
      Keypad.close();
      const yes = await confirmDialog({
        title: `'${match.memo || C.cat(s, match.categoryId)?.name}' 맞나요?`,
        body: `${match.date.slice(5).replace('-', '/')} 예정 ${won(match.amount)}원을 완료로 바꿀게요`,
        ok: '맞아요', cancel: '아니요',
      });
      if (!yes) match = null;
    }
  }
  const splitId = parts.length > 1 ? uid() : null;
  store.commit((st) => {
    if (chargeRec) st.ledger.push(chargeRec);
    if (match) {
      const e = st.entries.find((x) => x.id === match.id);
      Object.assign(e, { status: 'done', plannedAmount: e.amount, amount: parts[0].amount, date: d.date, ...fields[0], memo: d.memo || e.memo, noBalance: noBal || undefined });
      C.shiftPreRebalance(st, e, 1);
    } else {
      parts.forEach((p, i) => {
        const e = { id: uid(), date: d.date, amount: p.amount, categoryId: p.categoryId, ...fields[i], memo: d.memo, status: 'done', splitId, noBalance: noBal || undefined };
        st.entries.push(e);
        C.shiftPreRebalance(st, e, 1);
      });
    }
  }, { undo: true });
  pg.close();
  notice(`${won(d.amount)}원 기록했어요`, { undo: () => store.undo() });
}

function openCombos(d, pg) {
  const s = store.state;
  openSheet({
    title: '자주 쓰는 조합',
    render: (sh) => h('div.pick-list', s.combos.map((cb) => {
      const c = C.cat(s, cb.categoryId);
      return h('button.pick-row', {
        onclick: () => {
          sh.close();
          d.cats = c ? [c.id] : d.cats;
          if (cb.payId) { d.pay = cb.payId; d.mix = 0; d.payTouched = true; }
          pg.render();
        },
      }, dot(c?.color || '#ccc', 12), h('div.pick-text', `${c?.name || '?'} · ${C.payValueLabel(s, cb.payId)}`));
    })),
  });
}

// 카테고리 칩 순서 바꾸기
function orderSheet(pg) {
  Keypad.close();
  const s = store.state;
  openSheet({
    title: '카테고리 순서',
    render: (sh) => {
      const list = h('div', { dataset: { group: 'all' } }, chipCats(s).map((c) =>
        h('div.sort-item', { dataset: { id: c.id }, style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 0' } },
          dot(c.color, 12), h('span', { style: { flex: 1 } }, c.name), h('span.handle', '≡'))));
      sortable([list], {
        onDrop: (res) => {
          store.commit((st) => { st.settings.chipOrder = res[0].ids; });
          pg.render();
        },
      });
      return [h('div.sub', { style: { marginBottom: '8px' } }, '≡ 를 끌어서 바꿔요'), list,
        h('div.bottom-cta', h('button.btn.wide', { onclick: () => sh.close() }, '완료'))];
    },
  });
}

// ---------- 간편 기록 ----------
export function openBatch({ date } = {}) {
  const s = store.state;
  const newRow = () => ({ key: uid(), amount: 0, categoryId: null, payId: null, memo: '' });
  const d = { date: date || today(), rows: [newRow(), newRow(), newRow()] };
  return pushPage({
    title: '간편 기록',
    cls: 'white',
    render: (pg) => {
      const s = store.state;
      const filled = d.rows.filter((r) => r.amount && r.categoryId);
      return [
        h('div.entry-top', { style: { justifyContent: 'center' } }, dateNav(d.date, (v) => { d.date = v; pg.render(); })),
        h('div.page-pad',
          d.rows.map((r, i) => {
            const c = C.cat(s, r.categoryId);
            const pay = C.payValueLabel(s, r.payId);
            return h('div', { style: { background: 'var(--c-panel)', borderRadius: '18px', padding: '12px', marginBottom: '10px' } },
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                h('div', { style: { flex: 1 } }, amountField({ value: r.amount, replaceOnType: true, onChange: (v) => { r.amount = v; sumEl.textContent = summary(); } })),
                h('button.icon-btn', { onclick: () => { d.rows.splice(i, 1); pg.render(); }, 'aria-label': '줄 삭제' }, '✕')),
              h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
                h('button.chip', { style: { background: 'var(--c-surface)' }, onclick: () => pickCategory({ value: r.categoryId, onPick: (v) => { r.categoryId = v; if (!r.payId) r.payId = C.cat(store.state, v)?.defaultPayId || null; pg.render(); } }) },
                  c ? [dot(c.color), c.name] : '카테고리'),
                h('button.chip', { style: { background: 'var(--c-surface)' }, onclick: () => pickPay({ value: r.payId, rich: true, onPick: (v) => { r.payId = v; pg.render(); } }) },
                  pay || '결제수단'),
                h('input.input', { style: { height: '36px', fontSize: '14px', background: 'var(--c-surface)', flex: 1, minWidth: 0 }, value: r.memo, placeholder: '메모', onfocus: () => Keypad.close(), oninput: (e) => (r.memo = e.target.value) })));
          }),
          h('button.btn.gray.wide', { onclick: () => { d.rows.push(newRow()); pg.render(); } }, '+ 줄 추가')),
        h('div.bottom-cta', h('button.btn.wide', {
          onclick: () => {
            const ok = d.rows.filter((r) => r.amount && r.categoryId);
            if (!ok.length) return notice('금액과 카테고리를 적어 주세요');
            const noPay = ok.find((r) => !r.payId);
            if (noPay) return notice('결제수단을 골라 주세요');
            store.commit((st) => {
              for (const r of ok) st.entries.push({ id: uid(), date: d.date, amount: r.amount, categoryId: r.categoryId, ...payFields(st, r.payId, r.amount), memo: r.memo, status: 'done' });
            }, { undo: true });
            pg.close();
            notice(`${ok.length}건 · ${won(sum(ok, (r) => r.amount))}원 기록했어요`, { undo: () => store.undo() });
          },
        }, (sumEl = h('span', summary())))),
      ];
      function summary() {
        const ok = d.rows.filter((r) => r.amount && r.categoryId);
        return ok.length ? `모두 저장 · ${ok.length}건 ${won(sum(ok, (r) => r.amount))}원` : '모두 저장';
      }
    },
  });
  var sumEl; // eslint-disable-line no-var
}

// 잔고에 이미 빠진 돈 (잔고는 그대로 두고 예산에만 기록)
// 잔고로 다시 짠 날 이전 날짜면 기본으로 켜 둠
export function isNoBal(s, d) {
  if (d.noBal !== null && d.noBal !== undefined) return d.noBal;
  const r = C.lastRebalance(C.monthForDate(s, d.date));
  return !!(r && d.date <= r.date);
}
export function noBalRow(s, d, rerender) {
  const on = isNoBal(s, d);
  return h('button.check-row', { style: { width: '100%' }, onclick: () => { d.noBal = !on; rerender(); } },
    h('span.checkbox' + (on ? '.on' : ''), on ? '✓' : ''),
    h('div', { style: { flex: 1, textAlign: 'left' } },
      h('div', '잔고에 이미 반영된 지출'),
      h('div.sub', '통장 잔고는 그대로 두고 예산에만 기록해요')));
}


// 페이 충전하고 결제: 내 통장 → 페이 충전을 지출과 같이 기록
function chargeInfo(s, d) {
  const { payId, viaId, ptsAll } = C.decodePay(d.pay);
  const pay = C.acc(s, payId);
  if (!pay || pay.type !== 'pay' || viaId || ptsAll) return null;
  const cash = Math.max(0, d.amount - (d.mix || 0) - (d.pay2 ? d.pay2Amt || 0 : 0));
  const have = C.balances(s)[pay.id] || 0;
  const unit = Number(pay.chargeUnit) || 10000;
  const from = C.acc(s, d.chgFrom ?? pay.chargeFromId);
  const auto = cash > have ? Math.ceil((cash - have) / unit) * unit : unit;
  const amount = d.chgTouched ? d.chgAmt || 0 : auto;
  const on = d.chgOn ?? (cash > have && !!from);
  return { pay, from, cash, have, unit, amount, on };
}
function chargeBlock(s, d, rerender) {
  if (isNoBal(s, d)) return null;
  const c = chargeInfo(s, d);
  if (!c) return null;
  const row = h('button.check-row', { style: { width: '100%', marginTop: '10px' }, onclick: () => { d.chgOn = !c.on; rerender(); } },
    h('span.checkbox' + (c.on ? '.on' : ''), c.on ? '✓' : ''),
    h('div', { style: { flex: 1, textAlign: 'left' } },
      h('div', '충전하고 결제했어요'),
      h('div.sub', `지금 머니 ${won(c.have)}원`)));
  if (!c.on) return row;
  const amt = amountField({ value: c.amount, replaceOnType: true, pinned: true, onChange: (v) => { d.chgAmt = v; d.chgTouched = true; }, onDone: rerender });
  const after = c.have + c.amount - c.cash;
  return h('div', row,
    h('div.charge-box',
      h('div.field-label', '충전 금액'), amt,
      h('div.chips', { style: { marginTop: '8px' } },
        [10000, 50000].map((v) => chip('+' + v / 10000 + '만', false, () => { d.chgAmt = c.amount + v; d.chgTouched = true; rerender(); })),
        chip('지우기', false, () => { d.chgAmt = 0; d.chgTouched = true; rerender(); })),
      h('div.field-label', { style: { marginTop: '12px' } }, '충전한 통장'),
      selectRow(dot(c.from?.color || '#ddd', 12), c.from ? C.payLabel(s, c.from.id) : '고르기',
        () => pickAccount({ value: c.from?.id, types: ['bank'], title: '충전한 통장', onPick: (v) => { d.chgFrom = v; rerender(); } })),
      h('div.sub' + (after < 0 ? '.over-text' : ''), { style: { marginTop: '10px' } },
        after < 0 ? `머니가 ${won(-after)}원 모자라요` : `결제하고 남는 머니 ${won(after)}원`)));
}
