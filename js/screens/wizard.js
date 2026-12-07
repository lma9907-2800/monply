// 예산 짜기 6단계: 수입 → 카테고리 배분 → 배분 확인 → 통장 쪼개기 → 예정 지출 → 주간 배분
import { store } from '../store.js';
import { h, pushPage, openSheet, amountField, chip, dot, notice, confirmDialog, catBadge, bar, Keypad, toggle, dateButton, pickSheet } from '../ui.js';
import { won, today, uid, clone, short, monthLabel, weeksOf, datesOf, dow, DOW, isOff, inRange, sum, addDays, diffDays } from '../util.js';
import * as C from '../calc.js';
import { pickCategory, pickPay, dateNav, selectRow } from './sheets.js';
import { syncAutos } from './settings.js';

const STEP_NAMES = ['수입', '배분', '배분 확인', '통장 쪼개기', '예정 지출', '주간 배분'];

export function openWizard({ key, after, onFinish, mode } = {}) {
  const s = store.state;
  let d, replan = false;
  if (key && s.months[key]) {
    d = clone(s.months[key]);
    replan = d.confirmed;
  } else {
    const p = C.newPeriod(s, after || C.monthList(s).at(-1));
    const k = C.keyOfPeriod(p);
    d = s.months[k] ? clone(s.months[k]) : prefill(s, C.blankMonth(p));
    replan = !!s.months[k]?.confirmed;
  }
  d.plans = s.entries.filter((e) => e.status === 'planned' && !e.autoId && inRange(e.date, d.start, d.end)).map((e) => ({ ...e }));
  d.catBank ||= {};
  // 잔고 기준 다시 짜기: 지금 통장 잔고로 남은 기간 예산을 다시 나눔 (d.alloc = 남은 기간 배분)
  const bal = mode === 'balance' && replan;
  const orig = bal ? s.months[key] : null;
  const spentBy = bal ? Object.fromEntries(Object.entries(C.monthStats(s, orig).by).map(([k, v]) => [k, v.spent])) : {};
  if (bal) {
    d.restStart = today() < d.start ? d.start : today() > d.end ? d.end : today();
    d.transfers = {};
    d.funds = defaultFunds(s);
    d.fill = 'rest';
    d.alloc = restAlloc();
    d.weekLimits = {};
    delete d.wkBasis;
  }
  function restAlloc() {
    const st0 = C.monthStats(store.state, orig);
    const out = {};
    for (const [id, v] of Object.entries(st0.by)) if (v.budget - v.spent > 0) out[id] = v.budget - v.spent;
    return out;
  }
  const fundsTotal = () => sum(Object.values(d.funds || {}).filter((f) => f.on), (f) => (f.neg ? -f.amount : f.amount));
  const wizTotal = () => (bal ? fundsTotal() : C.monthTotal(d));
  const remain = () => wizTotal() - C.allocTotal(d);
  const ui = { step: 0, max: replan ? STEP_NAMES.length - 1 : 0, coin: 0, undo: [] };

  const page = pushPage({
    title: `${monthLabel(d.key)} 예산 ${bal ? '잔고로 다시 짜기' : replan ? '다시 짜기' : '짜기'}`,
    cls: 'up',
    back: '✕',
    render: (pg) => {
      const body = [bal ? renderFunds : renderStep1, renderStep2, renderReview, renderStep3, renderStep4, renderStep5][ui.step](pg);
      const last = ui.step === STEP_NAMES.length - 1;
      const r = remain();
      const nextLabel = last ? (replan ? '다시 짠 예산 확정' : '예산 확정') : ui.step === 1 && r !== 0 ? `다음 · ${won(r)}원 ${r > 0 ? '남음' : '넘침'}` : '다음';
      return [
        h('div.wiz-steps', STEP_NAMES.map((n, i) => (bal && i === 3) ? null : h('button' + (i === ui.step ? '.on' : i <= ui.max ? '.done' : ''), {
          disabled: i > ui.max + 1, onclick: () => go(i),
        }, h('i'), n))),
        ...[].concat(body),
        h('div.bottom-cta', h('div.btn-row',
          ui.step > 0 ? h('button.btn.gray', { style: { flex: '0 0 96px' }, onclick: () => go(ui.step - 1) }, '이전') : null,
          h('button.btn', { onclick: () => (last ? confirmFinal() : go(ui.step + 1)) }, nextLabel))),
      ];
    },
  });
  // 닫기 전에 물어보기
  const backBtn = page.el.querySelector('.page-back');
  backBtn.replaceWith(h('button.page-back', {
    onclick: async () => {
      if (ui.step > 0) { ui.step--; if (bal && ui.step === 3) ui.step = 2; page.render(); page.body.scrollTop = 0; return; }
      const ok = await confirmDialog({ title: '그만할까요?', body: '확정하기 전까지는 저장되지 않아요.', ok: '그만하기', cancel: '계속 짜기' });
      if (ok) page.close();
    },
  }, '‹'));

  // 단계 이동: 앞으로 갈 때는 지나가는 단계마다 확인
  function go(target) {
    Keypad.close();
    // 잔고로 다시 짜기는 돈이 이미 통장에 있으니 통장 쪼개기를 건너뜀
    if (bal && target === 3) target = target > ui.step ? 4 : 2;
    if (target < 0 || target >= STEP_NAMES.length || target === ui.step) return;
    if (target > ui.step) {
      for (let i = ui.step; i < target; i++) {
        if (!validate(i, () => go(target))) { if (i !== ui.step) { ui.step = i; page.render(); } return; }
      }
    }
    ui.step = target;
    ui.max = Math.max(ui.max, target);
    page.render();
    page.body.scrollTop = 0;
  }
  const next = () => go(ui.step + 1);
  function validate(i, cont) {
    if (i === 1 && d.leftoverMode === 'keep' && remain() > 0 && ui.keepOk === remain()) return true;
    if (i === 0) {
      if (d.start > d.end) return notice('기간을 확인해 주세요'), false;
      const clash = C.monthList(store.state).find((m) => m.key !== d.key && !(d.end < m.start || d.start > m.end));
      if (clash) return notice(`${monthLabel(clash.key)} 기간과 겹쳐요`), false;
      if (!bal && !wizTotal()) return notice('월급이나 이월금을 적어 주세요'), false;
      if (bal && wizTotal() <= 0) return notice('예산에 쓸 금액을 골라 주세요'), false;
    }
    if (i === 1) {
      const rr = remain();
      if (rr < 0) return notice(`${won(-rr)}원 더 나눴어요. 줄여 주세요`), false;
      if (rr > 0) return leftoverSheet(page, rr, cont), false;
    }
    return true;
  }

  // ---------- 1'. 잔고 기준: 예산에 쓸 통장과 금액 고르기 ----------
  function renderFunds(pg) {
    const st = store.state;
    const b = C.balances(st);
    const totalEl = h('div.mid-num', won(wizTotal()) + '원');
    const upd = () => (totalEl.textContent = won(wizTotal()) + '원');
    const row = (id, f, label, sub) => h('div.block', { style: { margin: '0 0 10px', padding: '14px 16px' } },
      h('button.check-row', { style: { width: '100%', padding: 0 }, onclick: () => { f.on = !f.on; pg.render(); } },
        h('span.checkbox' + (f.on ? '.on' : ''), f.on ? '✓' : ''),
        h('div', { style: { flex: 1, textAlign: 'left' } }, h('div', label), h('div.sub', sub))),
      f.on ? h('div', { style: { marginTop: '10px' } },
        h('div.sub', { style: { marginBottom: '6px' } }, f.neg ? '빼 둘 금액' : '예산에 쓸 금액'),
        amountField({ value: f.amount, replaceOnType: true, onChange: (v) => { f.amount = v; upd(); } })) : null);
    const groups = [['bank', '입출금'], ['pay', '페이'], ['saving', '저축·투자']];
    return h('div.page-pad',
      h('div.wiz-title', '남은 기간 쓸 돈'),
      h('div.wiz-desc', '예산에 쓸 통장과 금액을 골라요.'),
      groups.map(([type, title]) => {
        const list = C.accs(st, type);
        if (!list.length) return null;
        return [h('div.field-label', { style: { margin: '14px 4px 8px' } }, title), list.map((a) => {
          const f = d.funds[a.id];
          const v = b[a.id] || 0;
          const lim = Number(a.overdraftLimit) || 0;
          const sub = lim
            ? `마이너스 · 잔고 ${v < 0 ? '−' : ''}${won(Math.abs(v))} · 가능 ${won(v + lim)}`
            : `${C.accSub(a)} · 잔고 ${won(v)}`;
          return row(a.id, f, a.name, sub);
        })];
      }),
      d.funds._card ? [h('div.field-label', { style: { margin: '14px 4px 8px' } }, '신용카드'),
        row('_card', d.funds._card, '카드 결제할 돈 빼기', `카드값 ${won(d.funds._card.base)}원`)] : null,
      h('div.block.t-sum', { style: { margin: '14px 0 8px' } },
        h('div.sub', '남은 기간 쓸 돈'), totalEl,
        h('div.sub', `${short(d.restStart)}~${short(d.end)} · ${diffDays(d.restStart, d.end) + 1}일`)));
  }

  // ---------- 1. 수입 ----------
  function renderStep1(pg) {
    const st = store.state;
    const prev = C.monthList(st).filter((m) => m.end < d.start && m.confirmed).at(-1);
    const prevLeft = prev ? C.monthStats(st, prev).total.left : 0;
    const totalEl = h('div.mid-num', won(wizTotal()) + '원');
    const upd = () => (totalEl.textContent = won(wizTotal()) + '원');
    const sal = C.salaryAcc(st);
    return h('div.page-pad',
      h('div.wiz-title', '이번 달 쓸 돈'),
      h('div.wiz-desc', '월급과 이월금을 합쳐요.'),
      h('div.field', h('div.field-label', '예산 기간'),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          dateButton(d.start, (v) => { d.start = v; d.key = C.keyOfPeriod(d); d.weekLimits = {}; pg.render(); }),
          h('span.sub', '~'),
          dateButton(d.end, (v) => { d.end = v; d.key = C.keyOfPeriod(d); d.weekLimits = {}; pg.render(); }))),
      h('div.field', h('div.field-label', '월급'),
        amountField({ value: d.salary, replaceOnType: true, onChange: (v) => { d.salary = v; upd(); } }),
        h('button.check-row', {
          style: { width: '100%' },
          onclick: () => { d.salaryReceived = !d.salaryReceived; pg.render(); },
        }, h('span.checkbox' + (d.salaryReceived ? '.on' : ''), d.salaryReceived ? '✓' : ''),
          h('span', { style: { flex: 1, textAlign: 'left' } }, '월급 들어왔어요', h('div.sub', sal ? `${sal.name} 잔고에 실제 금액을 더해요` : '설정에서 월급 통장을 정해 주세요')))),
      h('div.field', h('div.field-label', '이월금 (지난 기간에서 남은 돈)'),
        amountField({ value: d.carry, replaceOnType: true, onChange: (v) => { d.carry = v; upd(); } }),
        prev && prevLeft > 0 ? h('button.text-btn', { style: { marginTop: '6px' }, onclick: () => { d.carry = prevLeft; pg.render(); } }, `${monthLabel(prev.key)} 남은 예산 ${won(prevLeft)}원 가져오기`) : null),
      h('div.block.t-sum', { style: { margin: '8px 0' } },
        h('div.sub', '이번 달 예산'), totalEl,
        h('div.sub', `${short(d.start)} ~ ${short(d.end)} · ${diffDays(d.start, d.end) + 1}일`)));
  }

  // ---------- 2. 카테고리 배분 (동전 끌어 넣기) ----------
  function renderStep2(pg) {
    const st = store.state;
    const r = remain();
    const total = wizTotal();
    const autoSum = autoSumByCat(st, d);
    const coinAmt = amountField({ value: ui.coin, replaceOnType: true, placeholder: '넣을 금액', onChange: (v) => { ui.coin = v; coinLbl.textContent = v ? won(v) : '금액'; } });
    const coinLbl = h('span', ui.coin ? won(ui.coin) : '금액');
    const coin = h('div.coin', coinLbl);
    coin.addEventListener('pointerdown', (e) => startCoinDrag(e, coin, pg));

    const add = (catId, amt) => {
      ui.undo.push(clone(d.alloc));
      d.alloc[catId] = (Number(d.alloc[catId]) || 0) + amt;
      pg.render();
      notice(`${C.cat(st, catId)?.name}에 ${won(amt)}원 넣었어요`, { undo: () => { d.alloc = ui.undo.pop() || d.alloc; pg.render(); } });
    };
    ui.add = add;

    const setFill = (v) => {
      if (d.fill === v) return;
      ui.undo.push(clone(d.alloc));
      d.fill = v;
      d.alloc = v === 'rest' ? restAlloc() : {};
      pg.render();
    };
    return [
      bal ? h('div', { style: { padding: '4px 20px 8px' } },
        h('div.seg',
          h('button' + (d.fill === 'rest' ? '.on' : ''), { onclick: () => setFill('rest') }, '남은 예산 그대로 채우기'),
          h('button' + (d.fill === 'new' ? '.on' : ''), { onclick: () => setFill('new') }, '처음부터 새로 배분')),
        h('div.sub', { style: { marginTop: '6px' } }, d.fill === 'rest' ? '카테고리마다 예산 − 쓴 돈을 채워 뒀어요. 합계가 맞게 고쳐요.' : '빈 상태에서 남은 기간 예산을 새로 나눠요.'),
        r !== 0 && C.allocTotal(d) > 0 ? h('button.text-btn', { style: { fontSize: '14px', marginTop: '4px' }, onclick: () => fitToFunds(pg) },
          r < 0 ? `쓸 돈에 맞게 비율로 줄이기 (${won(-r)}원)` : `쓸 돈에 맞게 비율로 늘리기 (${won(r)}원)`) : null) : null,
      h('div.alloc-head',
        h('div', { style: { display: 'flex', alignItems: 'flex-end', gap: '12px' } },
          h('div', { style: { flex: 1 } },
            h('div.sub', '남은 돈'),
            h('div.mid-num' + (r < 0 ? '.over-text' : ''), won(r) + '원'),
            h('div.sub', `전체 ${won(total)}원`)),
          coin),
        h('div.stack-bar', C.cats(st).filter((c) => d.alloc[c.id] > 0).map((c) =>
          h('div', { style: { width: (d.alloc[c.id] / Math.max(total, C.allocTotal(d))) * 100 + '%', background: c.color } }))),
        h('div', { style: { marginTop: '12px' } }, coinAmt),
        h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: '8px', marginTop: '6px' } },
          h('div.sub', { style: { flex: 1 } }, '동전을 카테고리로 끌어 놓거나, 카테고리를 눌러 고쳐요.'),
          h('button.text-btn', { style: { fontSize: '13px', whiteSpace: 'nowrap' }, onclick: () => weeklySheet(pg) }, '주간 관리 고르기'))),
      h('div', { style: { padding: '0 16px' } },
        C.groups(st).map((g) => {
          const list = C.catsOf(st, g.id);
          if (!list.length) return null;
          const gsum = sum(list, (c) => d.alloc[c.id] || 0);
          return [
            h('div', { style: { display: 'flex', justifyContent: 'space-between', padding: '14px 8px 4px' } },
              h('span', { style: { fontWeight: 700 } }, g.name), h('span.sub', won(gsum) + '원')),
            list.map((c) => {
              const v = Number(d.alloc[c.id]) || 0;
              return h('button.alloc-row', { dataset: { cat: c.id }, onclick: () => editAlloc(c, pg) },
                catBadge(c),
                h('div.grow',
                  h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
                    h('span', c.name, c.weekly ? h('span.tag', '주간') : null), h('span', { style: { fontWeight: 600 } }, v ? won(v) : '')),
                  bal ? (spentBy[c.id] ? h('div.sub', `쓴 돈 ${won(spentBy[c.id])}원`) : null)
                    : autoSum[c.id] ? h('div.sub', `자동이체 ${won(autoSum[c.id])}원${v < autoSum[c.id] ? ' · 모자라요' : ''}`) : null,
                  bar(total ? v / total : 0, { color: c.color, height: 5 })));
            }),
          ];
        })),
    ];
  }

  // 배분 합계를 쓸 돈에 맞게 비율로 조정 (천 원 단위, 나머지는 가장 큰 카테고리에)
  function fitToFunds(pg) {
    const T = wizTotal(), A = C.allocTotal(d);
    if (!A) return;
    ui.undo.push(clone(d.alloc));
    const ids = Object.keys(d.alloc).filter((id) => d.alloc[id] > 0);
    let used = 0;
    for (const id of ids) { d.alloc[id] = Math.max(0, Math.floor((d.alloc[id] * T) / A / 1000) * 1000); used += d.alloc[id]; }
    const big = ids.sort((x, y) => d.alloc[y] - d.alloc[x])[0];
    if (big) d.alloc[big] += T - used;
    pg.render();
    notice('쓸 돈에 맞게 나눴어요', { undo: () => { d.alloc = ui.undo.pop() || d.alloc; pg.render(); } });
  }

  function startCoinDrag(e, coin, pg) {
    if (!ui.coin) { notice('넣을 금액을 먼저 적어 주세요'); return; }
    e.preventDefault();
    Keypad.close();
    const ghost = coin.cloneNode(true);
    ghost.classList.add('dragging');
    document.body.append(ghost);
    document.body.classList.add('no-select');
    let hover = null;
    const place = (ev) => {
      ghost.style.left = ev.clientX - 28 + 'px';
      ghost.style.top = ev.clientY - 28 + 'px';
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.alloc-row');
      if (el !== hover) { hover?.classList.remove('hover'); hover = el; hover?.classList.add('hover'); }
      // 화면 끝에 가면 스크롤
      const r = pg.body.getBoundingClientRect();
      if (ev.clientY > r.bottom - 60) pg.body.scrollTop += 12;
      else if (ev.clientY < r.top + 200) pg.body.scrollTop -= 12;
    };
    place(e);
    const up = () => {
      window.removeEventListener('pointermove', place);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      ghost.remove();
      document.body.classList.remove('no-select');
      if (hover) { hover.classList.remove('hover'); ui.add(hover.dataset.cat, ui.coin); }
    };
    window.addEventListener('pointermove', place);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function editAlloc(c, pg) {
    let v = Number(d.alloc[c.id]) || 0;
    openSheet({
      title: c.name,
      render: (sh) => [
        h('div.field', h('div.field-label', '이 카테고리 예산'), amountField({ value: v, replaceOnType: true, onChange: (x) => (v = x) })),
        h('div.row', h('div.grow', h('div', '주간 관리'), h('div.sub', '주간 예산에 포함해요')),
          toggle(!!C.cat(store.state, c.id)?.weekly, (on) => store.commit((st) => { C.cat(st, c.id).weekly = on; }))),
        h('div.btn-row', { style: { marginBottom: '8px' } },
          h('button.btn.gray.small', { onclick: () => { v = 0; sh.render(); } }, '빼기 (0원)'),
          h('button.btn.gray.small', { onclick: () => { v = v + Math.max(0, remain()); sh.render(); } }, '남은 돈 전부 넣기')),
        h('div.bottom-cta', h('button.btn.wide', {
          onclick: () => {
            sh.close();
            ui.undo.push(clone(d.alloc));
            d.alloc[c.id] = v;
            pg.render();
            notice(`${c.name} ${won(v)}원`, { undo: () => { d.alloc = ui.undo.pop() || d.alloc; pg.render(); } });
          },
        }, '확인')),
      ],
    });
  }

  function leftoverSheet(pg, rr, cont = next) {
    const st = store.state;
    openSheet({
      title: `${won(rr)}원이 남았어요`,
      render: (sh) => [
        h('div.sub', { style: { marginBottom: '8px' } }, '남은 돈을 어떻게 할까요?'),
        h('div.pick-list',
          h('button.pick-row', { onclick: () => { sh.close(); d.leftoverMode = 'keep'; ui.keepOk = rr; cont(); } },
            h('div.pick-text', h('div', '그대로 두기'), h('div.sub', '월급 통장에 남겨 둬요'))),
          h('button.pick-row', {
            onclick: () => { sh.close(); pickCategory({ title: '어느 카테고리에 넣을까요', onPick: (id) => { d.alloc[id] = (Number(d.alloc[id]) || 0) + rr; d.leftoverMode = 'cat'; cont(); } }); },
          }, h('div.pick-text', h('div', '카테고리에 추가'))),
          h('button.pick-row', {
            onclick: () => {
              sh.close();
              const saving = C.groups(st).at(-1);
              openSheet({
                title: '투자·저축',
                render: (s2) => h('div.pick-list', C.cats(st).filter((c) => c.groupId === saving?.id).concat(C.cats(st).filter((c) => c.groupId !== saving?.id)).map((c) =>
                  h('button.pick-row', { onclick: () => { s2.close(); d.alloc[c.id] = (Number(d.alloc[c.id]) || 0) + rr; d.leftoverMode = 'save'; cont(); } }, dot(c.color, 12), h('div.pick-text', c.name)))),
              });
            },
          }, h('div.pick-text', h('div', '투자·저축'), h('div.sub', '저축 카테고리로 보내요')))),
      ],
    });
  }

  // ---------- 2-1. 배분 확인 (카테고리별 통계) ----------
  function renderReview(pg) {
    const st = store.state;
    const total = wizTotal();
    const prev = bal ? null : C.monthList(st).filter((m) => m.key !== d.key && m.end < d.start && m.confirmed).at(-1);
    const wsum = C.weeklyBudget(st, d);
    const weeks = weeksOf(d.start, d.end);
    const pct = (v) => (total ? Math.round((v / total) * 1000) / 10 : 0);
    return h('div.page-pad',
      h('div.wiz-title', '배분 확인'),
      h('div.wiz-desc', '이렇게 나눴어요.'),
      h('div.block', { style: { margin: '0 0 12px' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
          h('span.sub', bal ? '남은 기간 쓸 돈' : '이번 달 예산'), h('span.mid-num', won(total) + '원')),
        h('div.stack-bar', C.cats(st).filter((c) => d.alloc[c.id] > 0).map((c) =>
          h('div', { style: { width: (d.alloc[c.id] / Math.max(total, C.allocTotal(d))) * 100 + '%', background: c.color } }))),
        h('div', { style: { marginTop: '12px' } }, C.groups(st).map((g) => {
          const v = sum(C.catsOf(st, g.id), (c) => d.alloc[c.id] || 0);
          return h('div', { style: { display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: '15px' } },
            h('span', g.name), h('span', h('b', won(v)), h('span.sub', `  ${pct(v)}%`)));
        })),
        d.leftoverMode === 'keep' && remain() > 0 ? h('div.sub', { style: { marginTop: '6px' } }, `월급 통장에 남겨 둔 돈 ${won(remain())}원`) : null),
      wsum ? h('div.block', { style: { margin: '0 0 12px' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, h('span', '주간 관리 합계'), h('b', won(wsum) + '원')),
        h('div.sub', `${C.weeklyCats(st).map((c) => c.name).join(', ')} · 7일 기준 주 ${won(Math.round((wsum / (diffDays(d.start, d.end) + 1)) * 7 / 1000) * 1000)}원쯤 (${weeks.length}주)`),
        h('button.text-btn', { style: { fontSize: '14px', marginTop: '4px' }, onclick: () => weeklySheet(pg) }, '주간 관리 고르기')) : null,
      C.groups(st).map((g) => {
        const list = C.catsOf(st, g.id).filter((c) => d.alloc[c.id] || prev?.alloc?.[c.id]);
        if (!list.length) return null;
        return [
          h('div.field-label', { style: { margin: '16px 4px 6px' } }, g.name),
          h('div.block', { style: { margin: 0, padding: '6px 16px' } }, list.map((c) => {
            const v = Number(d.alloc[c.id]) || 0;
            const pv = prev ? Number(prev.alloc?.[c.id]) || 0 : null;
            const diff = pv === null ? 0 : v - pv;
            return h('div', { style: { padding: '10px 0' } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' } },
                dot(c.color, 10), h('span', { style: { flex: 1 } }, c.name, c.weekly ? h('span.tag', '주간') : null),
                h('b', won(v)), h('span.sub', { style: { width: '44px', textAlign: 'right' } }, pct(v) + '%')),
              bar(total ? v / total : 0, { color: c.color, height: 6 }),
              pv !== null && diff ? h('div.sub', { style: { marginTop: '4px' } }, `지난달보다 ${diff > 0 ? '+' : '−'}${won(Math.abs(diff))}`) : null);
          })),
        ];
      }),
    );
  }

  // 주간 관리 카테고리 고르기 (카테고리 설정에도 반영)
  function weeklySheet(pg) {
    openSheet({
      title: '주간 관리 카테고리',
      render: (sh) => {
        const st = store.state;
        return [
          h('div.sub', { style: { marginBottom: '12px' } }, '고른 카테고리 예산을 주마다 나눠서 관리해요.'),
          h('div.chips', C.cats(st).map((c) => chip([dot(c.color), c.name, d.alloc[c.id] ? h('span', { style: { opacity: 0.7, fontSize: '12px' } }, won(d.alloc[c.id])) : null], !!c.weekly, () => {
            store.commit((x) => { C.cat(x, c.id).weekly = !c.weekly; });
            d.weekLimits = {};
            sh.render();
          }))),
          h('div.bottom-cta', h('button.btn.wide', { onclick: () => { sh.close(); pg.render(); } }, '완료')),
        ];
      },
    });
  }

  // ---------- 3. 통장 쪼개기 ----------
  // 통장마다 들어갈 카테고리를 보여 주고, 필요한 돈 − 지금 잔고 만큼 월급 통장에서 보내기
  function splitPlan(st) {
    const sal = C.salaryAcc(st);
    const by = {}; // accId -> { need, lines: [{catId, amount, auto, note}] }
    const add = (acc, line) => { if (!acc) return; (by[acc] ||= { need: 0, lines: [] }); by[acc].need += line.amount; by[acc].lines.push(line); };
    const autoPart = {};
    for (const a of C.autosOn(st)) {
      const n = C.autoDates(a, d.start, d.end).length;
      const bank = C.bankOfPay(st, a.fromId);
      if (!n || !bank || !a.categoryId) continue;
      const amt = Math.min(n * C.autoEstimate(st, a), Math.max(0, (Number(d.alloc[a.categoryId]) || 0) - (autoPart[a.categoryId] || 0)));
      autoPart[a.categoryId] = (autoPart[a.categoryId] || 0) + amt;
      if (amt) add(bank, { catId: a.categoryId, amount: amt, auto: a.name });
    }
    for (const c of C.cats(st)) {
      const rest = Math.max(0, (Number(d.alloc[c.id]) || 0) - (autoPart[c.id] || 0));
      if (!rest) continue;
      const bank = d.catBank[c.id] || C.bankOfCat(st, c);
      const pay = C.acc(st, c.defaultPayId);
      add(bank, { catId: c.id, amount: rest, note: !d.catBank[c.id] && pay?.type === 'credit' ? pay.name + ' 결제' : '' });
    }
    return { sal, by };
  }

  function moveCatBank(pg, catId) {
    const st = store.state;
    const cur = d.catBank[catId] || C.bankOfCat(st, C.cat(st, catId));
    pickSheet({
      title: `${C.cat(st, catId)?.name} 예산을 둘 통장`,
      value: cur,
      options: C.accs(st).filter((a) => a.type !== 'credit').map((a) => ({ value: a.id, label: C.payLabel(st, a.id), sub: C.accSub(a) + (a.isSalary ? ' · 월급 통장' : ''), left: dot(a.color || '#ccc', 12) })),
      onPick: (v) => {
        const def = C.bankOfCat(st, C.cat(st, catId));
        if (v === def) delete d.catBank[catId]; else d.catBank[catId] = v;
        pg.render();
        notice('이번 달만 바꿨어요');
      },
    });
  }

  // 이 통장에 둘 카테고리를 여러 개 고르기 (이번 달 기준, 다음 달에도 이어짐)
  function pickCatsForBank(pg, accId) {
    openSheet({
      title: `${C.payLabel(store.state, accId)}에 둘 카테고리`,
      render: (sh) => {
        const st = store.state;
        const here = (c) => (d.catBank[c.id] || C.bankOfCat(st, c)) === accId;
        return [
          h('div.sub', { style: { marginBottom: '12px' } }, '고른 카테고리 예산을 이 통장으로 보내요.'),
          C.groups(st).map((g) => {
            const list = C.catsOf(st, g.id);
            if (!list.length) return null;
            return [h('div.field-label', g.name), h('div.chips', { style: { marginBottom: '14px' } }, list.map((c) => chip(
              [dot(c.color), c.name, d.alloc[c.id] ? h('span', { style: { opacity: 0.7, fontSize: '12px' } }, won(d.alloc[c.id])) : null],
              here(c), () => {
                const def = C.bankOfCat(st, c);
                const salId = C.salaryAcc(st)?.id;
                if (!here(c)) {
                  if (def === accId) delete d.catBank[c.id]; else d.catBank[c.id] = accId;
                } else if (d.catBank[c.id] && def !== accId) {
                  delete d.catBank[c.id];
                } else if (accId !== salId) {
                  d.catBank[c.id] = salId;
                } else {
                  notice('월급 통장에서 빼려면 옮길 통장에서 이 카테고리를 골라 주세요');
                }
                sh.render();
              })))];
          }),
          h('div.bottom-cta', h('button.btn.wide', { onclick: () => { sh.close(); pg.render(); } }, '완료')),
        ];
      },
    });
  }

  function renderStep3(pg) {
    const st = store.state;
    const { sal, by } = splitPlan(st);
    const bal = C.balances(st);
    const incomeIn = d.salaryReceived && !st.ledger.some((l) => l.kind === 'income' && l.monthKey === d.key) ? Number(d.salary) || 0 : 0;
    const accounts = C.accs(st).filter((a) => a.type !== 'credit');
    const others = accounts.filter((a) => a.id !== sal?.id);
    for (const a of others) {
      const auto = Math.max(0, (by[a.id]?.need || 0) - (bal[a.id] || 0));
      const t = (d.transfers[a.id] ||= { amount: auto, done: false });
      if (!t.manual) t.amount = auto;
    }
    const used = others.filter((a) => by[a.id] || d.transfers[a.id]?.amount);
    const idle = others.filter((a) => !used.includes(a));
    const sendTotal = sum(used, (a) => d.transfers[a.id]?.amount || 0);
    const salNow = (bal[sal?.id] || 0) + incomeIn;
    const cards = C.accs(st, 'credit');
    const lines = (a) => (by[a.id]?.lines || []).map((l) => {
      const c = C.cat(st, l.catId);
      return h('button.acc-cat', { onclick: () => (l.auto ? notice('자동이체는 나가는 통장을 자동이체 설정에서 바꿔요') : moveCatBank(pg, l.catId)) },
        dot(c?.color || '#ccc', 8),
        h('span.grow', c?.name, h('span.sub', l.auto ? `  자동이체 · ${l.auto}` : l.note ? `  ${l.note}` : '')),
        h('span', won(l.amount)), l.auto ? h('span', { style: { width: '14px' } }) : h('span.chev', { style: { width: '14px', color: 'var(--c-text3)' } }, '›'));
    });
    return h('div.page-pad',
      h('div.wiz-title', '통장 쪼개기'),
      h('div.wiz-desc', `${sal?.name || '월급 통장'}에서 각 통장으로 이체할 금액이에요. (필요한 예산 − 현재 잔고)`),
      h('div.block', { style: { margin: '0 0 12px' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          dot(sal?.color || '#ccc', 12), h('b', { style: { flex: 1 } }, sal?.name || '월급 통장', h('span.tag', '월급')), h('b', won(salNow) + '원')),
        h('div.sub', { style: { margin: '4px 0 6px' } }, `보낼 돈 ${won(sendTotal)}원 · 보내고 나면 ${won(salNow - sendTotal)}원`),
        by[sal?.id] ? [h('div.sub', { style: { marginTop: '6px' } }, `이 통장에 남겨 둘 예산 ${won(by[sal.id].need)}원`), lines(sal)] : null,
        sal ? h('button.text-btn', { style: { fontSize: '14px', marginTop: '4px' }, onclick: () => pickCatsForBank(pg, sal.id) }, '카테고리 고르기') : null),
      used.map((a) => {
        const t = d.transfers[a.id];
        return h('div.block', { style: { margin: '0 0 10px', padding: '16px' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
            dot(a.color || '#ccc', 12), h('b', { style: { flex: 1 } }, C.payLabel(st, a.id)),
            h('button.check-row', { style: { padding: 0 }, onclick: () => { t.done = !t.done; pg.render(); } },
              h('span.checkbox' + (t.done ? '.on' : ''), t.done ? '✓' : ''), h('span.sub', '보냈어요'))),
          h('div.sub', { style: { margin: '4px 0 4px' } }, `필요 ${won(by[a.id]?.need || 0)} · 지금 ${(bal[a.id] || 0) < 0 ? '−' : ''}${won(Math.abs(bal[a.id] || 0))}`),
          lines(a),
          h('button.text-btn', { style: { fontSize: '14px', marginTop: '4px' }, onclick: () => pickCatsForBank(pg, a.id) }, '카테고리 고르기'),
          h('div.field-label', { style: { margin: '10px 0 6px' } }, '보낼 돈'),
          amountField({ value: t.amount, replaceOnType: true, onChange: (v) => { t.amount = v; t.manual = true; }, onDone: () => pg.render() }),
          t.manual ? h('button.text-btn.gray', { style: { fontSize: '13px' }, onclick: () => { t.manual = false; pg.render(); } }, '계산한 금액으로 되돌리기') : null);
      }),
      idle.length ? [
        h('div.field-label', { style: { marginTop: '18px' } }, '이번 달 배정된 예산이 없는 통장'),
        h('div.block', { style: { margin: '0 0 10px', padding: '6px 16px' } }, idle.map((a) => h('button.row', { style: { width: '100%', textAlign: 'left' }, onclick: () => pickCatsForBank(pg, a.id) },
          dot(a.color || '#ccc', 10), h('span.grow', C.payLabel(st, a.id), h('div.sub', `지금 ${(bal[a.id] || 0) < 0 ? '−' : ''}${won(Math.abs(bal[a.id] || 0))}`)), h('span.text-btn', { style: { fontSize: '13px' } }, '카테고리 고르기')))),
      ] : null,
      cards.length ? [
        h('div.field-label', { style: { marginTop: '18px' } }, '신용카드 사용분'),
        cards.map((card) => h('div.block', { style: { margin: '0 0 10px', padding: '16px' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' } }, dot(card.color || '#ccc', 12), h('b', card.name), h('span.sub', `${C.payLabel(st, card.payAccountId)}에서 결제`)),
          h('div.seg',
            h('button' + (d.cardMode[card.id] !== 'defer' ? '.on' : ''), { onclick: () => { d.cardMode[card.id] = 'deduct'; pg.render(); } }, '이번 달 예산에서 차감'),
            h('button' + (d.cardMode[card.id] === 'defer' ? '.on' : ''), { onclick: () => { d.cardMode[card.id] = 'defer'; pg.render(); } }, '다음 달로 넘김')),
          d.cardMode[card.id] === 'defer' ? h('div.sub', { style: { marginTop: '8px' } }, '이번 달 카드값은 다음 달 예산에 넣어요.') : null)),
      ] : null,
    );
  }

  // ---------- 4. 예정 지출 ----------
  function renderStep4(pg) {
    const st = store.state;
    const autos = C.autosOn(st).flatMap((a) => C.autoDates(a, d.start, d.end).map((date) => ({ date, a })))
      .sort((x, y) => (x.date < y.date ? -1 : 1));
    const plans = [...d.plans].sort((x, y) => (x.date < y.date ? -1 : 1));
    return h('div.page-pad',
      h('div.wiz-title', '예정 지출'),
      h('div.wiz-desc', '미리 알고 있는 지출이에요.'),
      h('div.field-label', '자동이체'),
      h('div.block', { style: { margin: '0 0 16px', padding: '6px 16px' } },
        autos.length ? autos.map(({ date, a }) => h('div.row',
          h('span.sub', { style: { width: '40px' } }, short(date)),
          h('div.grow.ellipsis', a.name, h('div.sub', C.cat(st, a.categoryId)?.name || '')),
          h('span', (a.variable ? '약 ' : '') + won(C.autoEstimate(st, a))))) : h('div.empty-box', '없어요')),
      h('div.field-label', '직접 추가'),
      h('div.block', { style: { margin: '0 0 12px', padding: '6px 16px' } },
        plans.length ? plans.map((p) => h('button.row', { style: { width: '100%', textAlign: 'left' }, onclick: () => planSheet(pg, p) },
          h('span.sub', { style: { width: '40px' } }, short(p.date)),
          h('div.grow.ellipsis', p.memo || C.cat(st, p.categoryId)?.name, h('div.sub', C.cat(st, p.categoryId)?.name || '')),
          h('span', won(p.amount)))) : h('div.empty-box', '약속, 생일 선물처럼 미리 알고 있는 지출을 넣어요'),
        h('button.list-row', { style: { color: 'var(--c-main)', fontWeight: 600, padding: '14px 0' }, onclick: () => planSheet(pg, null) }, '+ 예정 추가')),
    );
  }

  function planSheet(pg, p) {
    const st = store.state;
    const x = p ? { ...p } : { id: uid(), date: d.start > today() ? d.start : today(), amount: 0, categoryId: null, payId: null, memo: '', status: 'planned' };
    openSheet({
      title: p ? '예정 지출' : '예정 추가',
      render: (sh) => {
        const c = C.cat(st, x.categoryId);
        return [
          h('div.field', h('div.field-label', '금액'), amountField({ value: x.amount, replaceOnType: true, onChange: (v) => (x.amount = v) })),
          h('div.field', h('div.field-label', '날짜'), dateNav(x.date, (v) => { x.date = v; sh.render(); })),
          h('div.field', h('div.field-label', '카테고리'), selectRow(c ? dot(c.color, 12) : null, c?.name || '고르기',
            () => pickCategory({ value: x.categoryId, onPick: (v) => { x.categoryId = v; x.payId ||= C.cat(st, v)?.defaultPayId || null; sh.render(); } }))),
          h('div.field', h('div.field-label', '결제수단'), selectRow(dot(C.acc(st, x.payId)?.color || '#ddd', 12), C.acc(st, x.payId)?.name || '고르기',
            () => pickPay({ value: x.payId, onPick: (v) => { x.payId = v; sh.render(); } }))),
          h('div.field', h('div.field-label', '메모'), h('input.input', { value: x.memo, placeholder: '예: 친구 생일', onfocus: () => Keypad.close(), oninput: (e) => (x.memo = e.target.value) })),
          h('div.bottom-cta', h('div.btn-row',
            p ? h('button.btn.danger', { style: { flex: '0 0 96px' }, onclick: () => { sh.close(); d.plans = d.plans.filter((y) => y.id !== p.id); pg.render(); } }, '삭제') : null,
            h('button.btn', {
              onclick: () => {
                if (!x.amount || !x.categoryId) return notice('금액과 카테고리를 적어 주세요');
                if (!inRange(x.date, d.start, d.end)) return notice('이번 예산 기간 안의 날짜로 골라 주세요');
                sh.close();
                d.plans = d.plans.filter((y) => y.id !== x.id).concat([x]);
                pg.render();
              },
            }, '저장'))),
        ];
      },
    });
  }

  // ---------- 6. 주간 배분 (위클리 플래너) ----------
  function renderStep5(pg) {
    const st = store.state;
    const wcats = C.weeklyCats(st);
    const weeks = weeksOf(d.start, d.end);
    const wsetIds = new Set(wcats.map((c) => c.id));
    // 잔고 기준이면: 지난 주는 쓴 돈으로 고정, 남은 날에만 새로 나눔
    const spentW = {};
    if (bal) for (const w of weeks) spentW[w.start] = sum(st.entries.filter((e) => e.status === 'done' && wsetIds.has(e.categoryId) && inRange(e.date, w.start, w.end) && !C.isDeferred(st, orig, e.payId)), (e) => C.budgetAmount(e));
    const restW = C.weeklyBudget(st, d);
    const total = bal ? restW + sum(Object.values(spentW)) : restW;
    const defaults = () => {
      if (!bal) return C.defaultWeekLimits(d, total);
      const days = diffDays(d.restStart, d.end) + 1;
      const out = {};
      let used = 0;
      const live = weeks.filter((w) => w.end >= d.restStart);
      for (const w of weeks) {
        if (w.end < d.restStart) { out[w.start] = spentW[w.start]; continue; }
        const n = diffDays(w.start > d.restStart ? w.start : d.restStart, w.end) + 1;
        const share = w === live.at(-1) ? restW - used : Math.round((restW * n) / days / 1000) * 1000;
        used += share;
        out[w.start] = spentW[w.start] + share;
      }
      return out;
    };
    if (!Object.keys(d.weekLimits).length || d.wkBasis !== total || Object.keys(d.weekLimits).some((k) => !weeks.find((w) => w.start === k))) {
      if (d.wkBasis !== undefined && d.wkBasis !== total && Object.keys(d.weekLimits).length) notice('주간 예산이 바뀌어서 날짜 비율로 다시 나눴어요');
      d.weekLimits = defaults();
      d.wkBasis = total;
    }
    const assigned = sum(Object.values(d.weekLimits));
    const gap = total - assigned;
    ui.wkGap = wcats.length ? gap : 0;
    ui.wkTotal = total;
    // 날짜별 예정 (자동이체 + 직접 추가)
    const byDate = {};
    for (const a of C.autosOn(st)) for (const date of C.autoDates(a, d.start, d.end)) (byDate[date] ||= []).push({ label: a.name, weekly: false });
    for (const p of d.plans) (byDate[p.date] ||= []).push({ label: p.memo || C.cat(st, p.categoryId)?.name, weekly: !!C.cat(st, p.categoryId)?.weekly, amount: p.amount });
    const setW = (k, v) => { d.weekLimits[k] = Math.max(0, v); pg.render(); };
    return h('div.page-pad',
      h('div.wiz-title', '주간 배분'),
      h('div.wiz-desc', wcats.length
        ? (bal ? `${won(restW)}원을 ${short(d.restStart)}부터 나눠요.` : `${won(total)}원을 날짜 수만큼 나눴어요.`)
        : '주간 관리 카테고리를 골라 주세요.'),
      h('div.block', { style: { margin: '0 0 12px', padding: '12px 16px' } },
        wcats.map((c) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0', fontSize: '15px' } },
          dot(c.color, 8), h('span', { style: { flex: 1 } }, c.name), h('span', won(d.alloc[c.id] || 0)))),
        h('button.text-btn', { style: { fontSize: '14px', marginTop: '4px' }, onclick: () => weeklySheet(pg) }, '주간 관리 고르기')),
      wcats.length ? [
        h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: '6px' } },
          h('span' + (gap ? '.over-text' : '.ok-text'), { style: { flex: 1, fontWeight: 600 } }, gap === 0 ? '딱 맞게 나눴어요' : gap > 0 ? `${won(gap)}원 덜 나눴어요` : `${won(-gap)}원 더 나눴어요`),
          h('button.text-btn', { style: { fontSize: '14px' }, onclick: () => { d.weekLimits = defaults(); pg.render(); } }, '날짜 비율로 다시')),
        weeks.map((w, i) => {
          const cells = [];
          const lead = (dow(w.start) + 6) % 7;
          for (let k = 0; k < lead; k++) cells.push(h('div.d.out'));
          for (const date of datesOf(w.start, w.end)) {
            cells.push(h('div.d' + (isOff(date) ? '.off' : ''),
              h('div.n', date.slice(8).replace(/^0/, '')),
              (byDate[date] || []).slice(0, 2).map((x) => h('span.pill', { style: x.weekly ? { background: 'var(--c-main-soft)', color: 'var(--c-main)' } : null }, x.label))));
          }
          const plannedW = sum(d.plans.filter((p) => inRange(p.date, w.start, w.end) && C.cat(st, p.categoryId)?.weekly), (p) => p.amount);
          const amt = amountField({ value: d.weekLimits[w.start] || 0, replaceOnType: true, onChange: (v) => (d.weekLimits[w.start] = v), onDone: () => pg.render() });
          amt.classList.add('inline');
          const locked = bal && w.end < d.restStart;
          if (locked) return h('div.week-box', { style: { opacity: 0.6 } },
            h('div.wk-top', h('div.grow', `${i + 1}주`, h('span.sub', { style: { fontWeight: 400, marginLeft: '6px' } }, `${short(w.start)}~${short(w.end)} · 지난 주`)),
              h('span', `쓴 돈 ${won(d.weekLimits[w.start] || 0)}원`)));
          return h('div.week-box',
            h('div.wk-top',
              h('div.grow', `${i + 1}주`, h('span.sub', { style: { fontWeight: 400, marginLeft: '6px' } }, `${short(w.start)}~${short(w.end)} · ${w.days}일`)),
              h('div.stepper',
                h('button', { onclick: () => setW(w.start, (d.weekLimits[w.start] || 0) - 10000) }, '−'),
                amt,
                h('button', { onclick: () => setW(w.start, (d.weekLimits[w.start] || 0) + 10000) }, '+'))),
            plannedW ? h('div.sub', { style: { marginTop: '4px' } }, `이 주 예정 ${won(plannedW)}원 포함`) : null,
            h('div.cal-head', { style: { marginTop: '8px' } }, ['월', '화', '수', '목', '금', '토', '일'].map((x) => h('span', x))),
            h('div.cal', cells));
        }),
      ] : null,
    );
  }

  async function confirmFinal() {
    if (ui.wkGap) {
      const ok = await confirmDialog({ title: '주간 합계가 달라요', body: `주간 예산 ${won(ui.wkTotal)}원과 ${won(Math.abs(ui.wkGap))}원 차이가 나요. 그대로 확정할까요?`, ok: '그대로 확정', cancel: '고치기' });
      if (!ok) return;
    }
    finish();
  }

  function finish() {
    Keypad.close();
    const { plans, funds, restStart, fill, ...m } = d;
    if (bal) {
      // 남은 기간 배분 + 이미 쓴 돈 = 이 달 카테고리 예산
      var restSnap = clone(m.alloc);
      const fin = {};
      for (const id of new Set([...Object.keys(m.alloc), ...Object.keys(spentBy)])) {
        const v = (Number(spentBy[id]) || 0) + (Number(m.alloc[id]) || 0);
        if (v) fin[id] = v;
      }
      m.alloc = fin;
      m.extra = sum(Object.values(fin)) - (Number(m.salary) || 0) - (Number(m.carry) || 0);
      const before = C.monthStats(store.state, orig).total;
      const prevWeeks = Object.fromEntries(C.weekInfo(store.state, orig).map((w) => [w.start, w.limit]));
      m.rebalance = { date: today(), from: restStart, funds, expected: before.budget - before.spent, total: fundsTotal(), prevWeeks, rest: restSnap, spentAt: clone(spentBy) };
    }
    const newSplits = bal ? m.transfers : null;
    store.commit((st) => {
      const old = st.months[m.key];
      if (old && old.confirmed) {
        m.adjustments = [...(old.adjustments || []), { id: uid(), date: today(), kind: bal ? 'rebalance' : 'replan', before: old.alloc, after: m.alloc, ...(bal ? { expected: m.rebalance.expected, total: m.rebalance.total, from: m.rebalance.from, prevWeeks: m.rebalance.prevWeeks, rest: m.rebalance.rest, spentAt: m.rebalance.spentAt } : {}) }];
        m.initial = old.initial || { alloc: clone(old.alloc), weekLimits: clone(old.weekLimits || {}), total: C.monthTotal(old), date: old.start };
        if (bal) m.transfers = old.transfers;
      }
      m.confirmed = true;
      m.initial ||= { alloc: clone(m.alloc), weekLimits: clone(m.weekLimits), total: C.monthTotal(m), date: today() };
      st.months[m.key] = m;
      // 월급 입금
      const sal = C.salaryAcc(st);
      if (!bal && m.salaryReceived && sal) {
        const inc = st.ledger.find((l) => l.kind === 'income' && l.monthKey === m.key);
        if (inc) inc.amount = Number(m.salary) || 0;
        else st.ledger.push({ id: uid(), kind: 'income', date: today(), toId: sal.id, amount: Number(m.salary) || 0, monthKey: m.key, memo: '월급' });
      }
      // 잔고 기준: 새로 보낸 이체만 더하기
      if (bal) {
        for (const [accId, t] of Object.entries(newSplits || {})) {
          if (t.done && t.amount) st.ledger.push({ id: uid(), kind: 'transfer', date: today(), fromId: sal?.id, toId: accId, amount: t.amount, monthKey: m.key, memo: '통장 쪼개기 (다시 짜기)' });
        }
      }
      // 통장 쪼개기 이체
      for (const [accId, t] of Object.entries(bal ? {} : m.transfers || {})) {
        const exist = st.ledger.find((l) => l.kind === 'transfer' && l.monthKey === m.key && l.toId === accId && l.split);
        if (t.done && t.amount) {
          if (exist) exist.amount = t.amount;
          else st.ledger.push({ id: uid(), kind: 'transfer', split: true, date: today(), fromId: sal?.id, toId: accId, amount: t.amount, monthKey: m.key, memo: '통장 쪼개기' });
        } else if (exist) st.ledger.splice(st.ledger.indexOf(exist), 1);
      }
      // 직접 넣은 예정 지출
      st.entries = st.entries.filter((e) => !(e.status === 'planned' && !e.autoId && inRange(e.date, m.start, m.end)));
      for (const p of plans) st.entries.push({ ...p, status: 'planned' });
      syncAutos(st, st.months[m.key]);
    });
    page.close();
    notice(`${monthLabel(m.key)} 예산을 ${bal ? '잔고로 다시 ' : replan ? '다시 ' : ''}확정했어요`);
    onFinish?.();
  }

  return page;
}

// 잔고 기준 다시 짜기의 기본 선택: 입출금·페이는 켜고, 저축·투자·마이너스 통장은 꺼 둠
function defaultFunds(s) {
  const b = C.balances(s);
  const out = {};
  for (const a of C.accs(s)) {
    if (a.type === 'credit') continue;
    const v = b[a.id] || 0;
    const lim = Number(a.overdraftLimit) || 0;
    if (lim) out[a.id] = { on: false, amount: Math.max(0, v + lim) };
    else if (a.type === 'saving') out[a.id] = { on: false, amount: Math.max(0, v) };
    else out[a.id] = { on: v > 0, amount: Math.max(0, v) };
  }
  const card = sum(C.accs(s, 'credit'), (a) => b[a.id] || 0);
  if (card > 0) out._card = { on: true, amount: card, base: card, neg: true };
  return out;
}

// 새 달 기본값: 지난달 값 + 자동이체 금액
function prefill(s, m) {
  const prev = C.monthList(s).filter((x) => x.confirmed && x.end < m.start).at(-1) || C.monthList(s).at(-1);
  if (prev) {
    m.salary = prev.salary;
    m.alloc = clone(prev.alloc);
    m.cardMode = clone(prev.cardMode || {});
    m.catBank = clone(prev.catBank || {});
  }
  const autos = autoSumByCat(s, m);
  for (const [id, v] of Object.entries(autos)) if ((Number(m.alloc[id]) || 0) < v) m.alloc[id] = v;
  for (const id of Object.keys(m.alloc)) if (!C.cat(s, id)) delete m.alloc[id];
  return m;
}

function autoSumByCat(s, m) {
  const out = {};
  for (const a of C.autosOn(s)) {
    const n = C.autoDates(a, m.start, m.end).length;
    if (n && a.categoryId) out[a.categoryId] = (out[a.categoryId] || 0) + n * C.autoEstimate(s, a);
  }
  return out;
}
void DOW; void addDays; void chip;
