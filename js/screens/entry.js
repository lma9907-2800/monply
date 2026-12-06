// 지출 기록 (빠른 입력) + 간편 기록 (여러 건 한 번에)
import { store } from '../store.js';
import { h, pushPage, openSheet, amountField, chip, dot, notice, confirmDialog, Keypad, sortable } from '../ui.js';
import { won, today, uid, sum } from '../util.js';
import * as C from '../calc.js';
import { dateNav, pickPay, pickCategory, selectRow } from './sheets.js';

const chipCats = (s) => {
  const order = s.settings.chipOrder || [];
  const list = C.cats(s);
  return [...list].sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 999 + list.indexOf(a) : ia) - (ib < 0 ? 999 + list.indexOf(b) : ib);
  });
};

export function openEntry({ date } = {}) {
  const s = store.state;
  const d = { date: date || today(), amount: 0, cats: [], split: {}, payId: null, payTouched: false, memo: '' };
  let amountEl;

  const page = pushPage({
    title: '',
    cls: 'white up',
    back: '✕',
    render: (pg) => {
      const s = store.state;
      const selected = d.cats.map((id) => C.cat(s, id)).filter(Boolean);
      amountEl = amountField({
        value: d.amount, big: true, pinned: true, placeholder: '얼마 썼나요?', suffix: d.amount ? '원' : '',
        onChange: (v) => { d.amount = v; if (selected.length > 1) pg.render(); },
      });

      // 나눠 쓰기 (카테고리 여러 개)
      let splitRows = null;
      let restEl;
      if (selected.length > 1) {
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
      const payAcc = C.acc(s, d.payId);
      return [
        h('div.entry-top',
          dateNav(d.date, (v) => { d.date = v; pg.render(); }),
          h('button.chip', { onclick: () => { pg.close(); openBatch({ date: d.date }); } }, '간편 기록')),
        h('div.page-pad',
          amountEl,
          splitRows,
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', margin: '18px 0 10px' } },
            h('span.field-label', { style: { margin: 0, flex: 1 } }, '카테고리', d.cats.length > 1 ? ' · 나눠서 기록' : ''),
            combos.length ? h('button.text-btn', { style: { fontSize: '14px' }, onclick: () => openCombos(d, pg) }, '자주 쓰는 조합') : null,
            h('button.icon-btn', { style: { width: '32px', height: '32px', fontSize: '15px' }, onclick: () => orderSheet(pg), 'aria-label': '순서 바꾸기' }, '⚙')),
          h('div.chips', chipCats(s).map((c) => chip([dot(c.color), c.name], d.cats.includes(c.id), () => {
            d.cats = d.cats.includes(c.id) ? d.cats.filter((x) => x !== c.id) : [...d.cats, c.id];
            if (!d.payTouched) {
              const first = C.cat(s, d.cats[0]);
              d.payId = first?.defaultPayId || d.payId;
            }
            pg.render();
          }))),
          h('div.field', { style: { marginTop: '20px' } }, h('div.field-label', '결제수단'),
            selectRow(dot(payAcc?.color || '#ddd', 12), payAcc ? payAcc.name : '고르기',
              () => pickPay({ value: d.payId, onPick: (v) => { d.payId = v; d.payTouched = true; pg.render(); } }))),
          h('div.field', h('div.field-label', '메모'),
            h('input.input', { value: d.memo, placeholder: '어디서 썼나요? (선택)', onfocus: () => Keypad.close(), oninput: (e) => (d.memo = e.target.value) }))),
        h('div.bottom-cta', h('button.btn.wide', { onclick: () => save(d, pg) }, '저장')),
      ];
    },
  });
  setTimeout(() => amountEl?.click(), 280);
  return page;
}

async function save(d, pg) {
  const s = store.state;
  if (!d.amount) return notice('금액을 적어 주세요');
  if (!d.cats.length) return notice('카테고리를 골라 주세요');
  if (!d.payId) {
    return pickPay({ value: null, onPick: (v) => { d.payId = v; d.payTouched = true; pg.render(); save(d, pg); } });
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
    if (match) {
      const e = st.entries.find((x) => x.id === match.id);
      Object.assign(e, { status: 'done', plannedAmount: e.amount, amount: parts[0].amount, date: d.date, payId: d.payId, memo: d.memo || e.memo });
    } else {
      for (const p of parts) {
        st.entries.push({ id: uid(), date: d.date, amount: p.amount, categoryId: p.categoryId, payId: d.payId, memo: d.memo, status: 'done', splitId });
      }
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
          if (cb.payId) { d.payId = cb.payId; d.payTouched = true; }
          pg.render();
        },
      }, dot(c?.color || '#ccc', 12), h('div.pick-text', `${c?.name || '?'} · ${C.payLabel(s, cb.payId)}`));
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
            const pay = C.acc(s, r.payId);
            return h('div', { style: { background: 'var(--c-bg)', borderRadius: '18px', padding: '12px', marginBottom: '10px' } },
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                h('div', { style: { flex: 1 } }, amountField({ value: r.amount, replaceOnType: true, onChange: (v) => { r.amount = v; sumEl.textContent = summary(); } })),
                h('button.icon-btn', { onclick: () => { d.rows.splice(i, 1); pg.render(); }, 'aria-label': '줄 삭제' }, '✕')),
              h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
                h('button.chip', { style: { background: '#fff' }, onclick: () => pickCategory({ value: r.categoryId, onPick: (v) => { r.categoryId = v; if (!r.payId) r.payId = C.cat(store.state, v)?.defaultPayId || null; pg.render(); } }) },
                  c ? [dot(c.color), c.name] : '카테고리'),
                h('button.chip', { style: { background: '#fff' }, onclick: () => pickPay({ value: r.payId, onPick: (v) => { r.payId = v; pg.render(); } }) },
                  pay ? pay.name : '결제수단'),
                h('input.input', { style: { height: '36px', fontSize: '14px', background: '#fff', flex: 1, minWidth: 0 }, value: r.memo, placeholder: '메모', onfocus: () => Keypad.close(), oninput: (e) => (r.memo = e.target.value) })));
          }),
          h('button.btn.gray.wide', { onclick: () => { d.rows.push(newRow()); pg.render(); } }, '+ 줄 추가')),
        h('div.bottom-cta', h('button.btn.wide', {
          onclick: () => {
            const ok = d.rows.filter((r) => r.amount && r.categoryId);
            if (!ok.length) return notice('금액과 카테고리를 적어 주세요');
            const noPay = ok.find((r) => !r.payId);
            if (noPay) return notice('결제수단을 골라 주세요');
            store.commit((st) => {
              for (const r of ok) st.entries.push({ id: uid(), date: d.date, amount: r.amount, categoryId: r.categoryId, payId: r.payId, memo: r.memo, status: 'done' });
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
