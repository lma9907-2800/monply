// 설정: 통장·카드, 자동이체, 카테고리·묶음, 자주 쓰는 조합, 기간·백업
import { store, exportBackup, readBackupFile, emptyState } from '../store.js';
import { h, pushPage, openSheet, amountField, toggle, chip, dot, notice, confirmDialog, sortable, catBadge, Keypad, daySelect } from '../ui.js';
import { won, uid, today, PALETTE, ICONS, HOLIDAY_LAST_YEAR, inRange, short } from '../util.js';
import * as C from '../calc.js';
import { pickPay, pickAccount, pickCategory, selectRow } from './sheets.js';

export function openSettings() {
  return pushPage({
    title: '설정',
    live: true,
    render: () => {
      const s = store.state;
      const item = (label, sub, fn) => h('button.list-row', { onclick: fn },
        h('div.grow', h('div', label), sub ? h('div.sub', sub) : null), h('span.chev', '›'));
      const last = s.settings.lastBackup;
      return [
        h('div.block.flat',
          item('통장·카드', `${C.accs(s).length}개`, () => openSection('통장·카드', renderAccounts)),
          item('자동이체', `${s.autos.length}건`, () => openSection('자동이체', renderAutos)),
          item('카테고리·묶음', `${C.cats(s).length}개`, () => openSection('카테고리·묶음', renderCategories)),
          item('자주 쓰는 조합', `${s.combos.length}개`, () => openSection('자주 쓰는 조합', renderCombos))),
        h('div.block.flat',
          item('기간·백업', last ? `마지막 백업 ${last.slice(0, 10)}` : '아직 백업 안 함', () => openSection('기간·백업', renderBackup))),
        h('div', { style: { textAlign: 'center', padding: '24px 0' } },
          h('img', { src: 'icons/logo.svg', style: { height: '36px', opacity: 0.9 } }),
          h('div.sub', 'monply. — 돈에도 계획이 필요하니까.'),
          h('div.sub', { style: { marginTop: '4px', opacity: 0.6 } }, `버전 ${window.monply?.version || ''}`)),
      ];
    },
  });
}

export const openSection = (title, fn) => pushPage({ title, live: true, render: fn });

// ================= 통장·카드 =================
export function renderAccounts() {
  const s = store.state;
  const b = C.balances(s);
  const pt = C.pointBalances(s);
  const sec = (type, title) => {
    const list = C.accs(s, type);
    return [
      h('div.section-label', title),
      h('div.block.flat',
        list.map((a) => h('button.list-row', { onclick: () => editAccount(a.id) },
          dot(a.color || '#C9CFD6', 12),
          h('div.grow',
            h('div', a.name, a.isSalary ? h('span.tag', '월급') : null, a.check ? h('span.tag', '체크') : null),
            h('div.sub', type === 'credit'
              ? `${C.payLabel(s, a.payAccountId)}에서 매달 ${a.payDay || '?'}일`
              : type === 'pay' ? `포인트 ${won(pt[a.id])}` + (a.chargeFromId ? ` · ${C.payLabel(s, a.chargeFromId)}에서 충전` : '')
              : [a.bank, a.memo].filter(Boolean).join(' · ') || C.accTypeLabel[a.type])),
          h('div.sub', won(b[a.id]) + '원'))),
        h('button.list-row', { style: { color: 'var(--c-main)', fontWeight: 600 }, onclick: () => editAccount(null, type) }, `+ ${title} 추가`)),
    ];
  };
  return [
    sec('bank', '입출금'),
    sec('credit', '신용카드'),
    sec('pay', '페이'),
    sec('saving', '저축·투자'),
    h('div.sub', { style: { padding: '8px 24px 24px' } }, '체크카드는 입출금 통장 안에서 켜요.'),
  ];
}

export function editAccount(id, type = 'bank') {
  const s = store.state;
  const orig = id ? C.acc(s, id) : null;
  const bal = id ? C.balances(s)[id] : 0;
  const ptsNow = id ? C.pointBalances(s)[id] || 0 : 0;
  const d = orig ? { links: [], chargeUnit: 10000, ...orig, now: Math.abs(bal), nowNeg: bal < 0, nowPts: ptsNow, overdraft: Number(orig.overdraftLimit) > 0 } : {
    id: uid(), type, name: '', bank: '', memo: '', color: PALETTE[(s.accounts.length * 3) % PALETTE.length],
    check: false, isSalary: !C.accs(s, 'bank').length && type === 'bank', payAccountId: null, payDay: 14,
    useStartDay: 1, useMonthsBefore: 1, perfTarget: 0, now: 0, order: s.accounts.length, since: today(),
    links: [], chargeFromId: null, chargeUnit: 10000, nowPts: 0, nowNeg: false, overdraft: false, overdraftLimit: 0,
  };
  openSheet({
    title: orig ? orig.name : `${C.accTypeLabel[d.type]} 추가`,
    tall: true,
    render: (sh) => {
      const isCard = d.type === 'credit';
      const isPay = d.type === 'pay';
      const chargeFrom = C.acc(store.state, d.chargeFromId);
      const pay = C.acc(store.state, d.payAccountId);
      const preview = () => {
        const p = C.cardPeriod(d, today().slice(0, 7));
        return `${d.payDay}일 결제분: ${short(p.start)}~${short(p.end)} 사용`;
      };
      return [
        h('div.field', h('div.field-label', '이름'), h('input.input', { value: d.name, placeholder: isCard ? '예: 삼성카드' : isPay ? '예: 네이버페이' : '예: 카카오 생활비', oninput: (e) => (d.name = e.target.value), onfocus: () => Keypad.close() })),
        isPay ? null : h('div.field', h('div.field-label', isCard ? '카드사' : '은행'), h('input.input', { value: d.bank, placeholder: isCard ? '삼성' : '카카오뱅크', oninput: (e) => (d.bank = e.target.value), onfocus: () => Keypad.close() })),
        !isCard && !isPay ? h('div.field', h('div.field-label', '메모'), h('input.input', { value: d.memo || '', placeholder: '예: 고정비 나가는 통장', oninput: (e) => (d.memo = e.target.value), onfocus: () => Keypad.close() })) : null,
        isCard ? cardOpeningFields(d, sh) : null,
        isCard ? null : h('div.field', h('div.field-label', isPay ? '지금 머니 잔액' : '지금 잔고'),
          d.type === 'bank' && d.overdraft ? h('div.seg', { style: { marginBottom: '8px' } },
            h('button' + (!d.nowNeg ? '.on' : ''), { onclick: () => { d.nowNeg = false; sh.render(); } }, '+ 잔고 있음'),
            h('button' + (d.nowNeg ? '.on' : ''), { onclick: () => { d.nowNeg = true; sh.render(); } }, '− 마이너스 사용 중')) : null,
          amountField({ value: d.now, replaceOnType: true, onChange: (v) => (d.now = v) }),
          orig ? h('div.sub', { style: { marginTop: '6px' } }, '고치면 이 금액에서부터 다시 계산해요') : null),
        isPay ? [
          h('div.field', h('div.field-label', '지금 포인트'),
            amountField({ value: d.nowPts, replaceOnType: true, suffix: 'P', onChange: (v) => (d.nowPts = v) })),
          h('div.field', h('div.field-label', '충전하는 통장'),
            selectRow(dot(chargeFrom?.color || '#ddd', 12), chargeFrom?.name || '고르기', () => pickAccount({ value: d.chargeFromId, types: ['bank'], onPick: (v) => { d.chargeFromId = v; sh.render(); } }))),
          h('div.field', h('div.field-label', '충전 단위'),
            h('div.chips', [10000, 50000, 100000].map((u) => chip((u / 10000) + '만 원', Number(d.chargeUnit) === u, () => { d.chargeUnit = u; sh.render(); }))),
            h('div.sub', { style: { marginTop: '6px' } }, '머니가 모자랄 때 이 단위로 올려서 충전할지 물어봐요.')),
          h('div.field', h('div.field-label', '페이에 연결한 카드·계좌'),
            h('div.chips', C.accs(store.state).filter((x) => x.type === 'credit' || x.type === 'bank').map((x) =>
              chip(x.name, d.links.includes(x.id), () => { d.links = d.links.includes(x.id) ? d.links.filter((y) => y !== x.id) : [...d.links, x.id]; sh.render(); }))),
            h('div.sub', { style: { marginTop: '6px' } }, '결제수단에 "네이버페이 · 삼성카드"로 나와요.')),
        ] : null,
        d.type === 'bank' ? [
          h('div.row', h('div.grow', h('div', '체크카드 연결'), h('div.sub', '지출 기록 때 결제수단으로 골라요')), toggle(d.check, (v) => (d.check = v))),
          h('div.row', h('div.grow', h('div', '월급 통장'), h('div.sub', '통장 쪼개기는 여기서 시작해요')), toggle(d.isSalary, (v) => (d.isSalary = v))),
          h('div.row', h('div.grow', h('div', '마이너스 통장'), h('div.sub', '잔고가 0 아래로 내려가도 돼요')), toggle(d.overdraft, (v) => { d.overdraft = v; if (!v) d.nowNeg = false; sh.render(); })),
          d.overdraft ? h('div.field', h('div.field-label', '마이너스 한도'),
            amountField({ value: d.overdraftLimit, replaceOnType: true, onChange: (v) => (d.overdraftLimit = v) }),
            h('div.sub', { style: { marginTop: '6px' } }, '이자는 자동이체(금액 달라요)로 등록해요.')) : null,
        ] : null,
        isCard ? [
          h('div.field', h('div.field-label', '결제 통장'),
            selectRow(dot(pay?.color || '#ddd', 12), pay?.name || '고르기', () => pickAccount({ value: d.payAccountId, types: ['bank'], onPick: (v) => { d.payAccountId = v; sh.render(); } }))),
          h('div.field', h('div.field-label', '결제일'),
            daySelect({ value: d.payDay, onChange: (v) => { d.payDay = v; sh.render(); } })),
          h('div.field', h('div.field-label', '사용 기간'),
            h('div.seg', { style: { marginBottom: '8px' } },
              h('button' + (Number(d.useMonthsBefore) === 2 ? '.on' : ''), { onclick: () => { d.useMonthsBefore = 2; sh.render(); } }, '전전월부터'),
              h('button' + (Number(d.useMonthsBefore) === 1 ? '.on' : ''), { onclick: () => { d.useMonthsBefore = 1; sh.render(); } }, '전월부터')),
            daySelect({ value: d.useStartDay, suffix: '일부터 한 달', onChange: (v) => { d.useStartDay = v; sh.render(); } }),
            h('div.sub', { style: { marginTop: '6px' } }, preview())),
          h('div.field', h('div.field-label', '실적 목표 (없으면 0)'),
            amountField({ value: d.perfTarget, replaceOnType: true, onChange: (v) => (d.perfTarget = v) })),
        ] : null,
        h('div.field', h('div.field-label', '색'),
          h('div.color-grid', PALETTE.map((c) => h('button' + (d.color === c ? '.on' : ''), { style: { background: c }, onclick: () => { d.color = c; sh.render(); } })))),
        h('div.bottom-cta', h('div.btn-row',
          orig ? h('button.btn.danger', {
            style: { flex: '0 0 96px' },
            onclick: async () => {
              const ok = await confirmDialog({ title: `${orig.name} 삭제할까요?`, body: '지난 기록에서는 이름이 그대로 보여요.', ok: '삭제', danger: true });
              if (!ok) return;
              sh.close();
              store.commit((st) => { C.acc(st, orig.id).deleted = true; }, { undo: true });
              notice('삭제했어요', { undo: () => store.undo() });
            },
          }, '삭제') : null,
          h('button.btn', {
            onclick: () => {
              if (!d.name.trim()) return notice('이름을 적어 주세요');
              if (isCard && !d.payAccountId) return notice('결제 통장을 골라 주세요');
              if (d.overdraft && !d.overdraftLimit) return notice('마이너스 한도를 적어 주세요');
              sh.close();
              store.commit((st) => {
                const { now: nowAbs, nowNeg, nowPts, overdraft, ...rest } = d;
                const now = nowNeg ? -nowAbs : nowAbs;
                rest.overdraftLimit = rest.type === 'bank' && overdraft ? Number(d.overdraftLimit) || 0 : 0;
                let a = st.accounts.find((x) => x.id === d.id);
                if (!a) { a = { ...rest, opening: 0 }; st.accounts.push(a); }
                else Object.assign(a, rest);
                if (a.type === 'credit') {
                  // 지난달 사용분 + 이번 달 사용분(카테고리를 고르면 지출로 기록)
                  const cur = Number(d.openCur) || 0;
                  const asEntry = !!(d.curCat && cur);
                  if (asEntry) st.entries.push({ id: uid(), date: today(), amount: cur, categoryId: d.curCat, payId: a.id, memo: '카드 사용분 (앱 쓰기 전)', status: 'done' });
                  a.openPrev = Number(d.openPrev) || 0;
                  a.openCur = asEntry ? 0 : cur;
                  a.prevPayYm = d.prevPayYm; a.curPayYm = d.curPayYm;
                  delete a.curCat;
                  a.opening = a.openPrev + a.openCur;
                } else {
                  const computed = C.balances(st)[a.id];
                  a.opening = (Number(a.opening) || 0) + (now - computed);
                }
                if (a.type === 'pay') a.pointsOpening = (Number(a.pointsOpening) || 0) + (nowPts - (C.pointBalances(st)[a.id] || 0));
                if (a.isSalary) st.accounts.forEach((x) => { if (x.id !== a.id) x.isSalary = false; });
              });
              notice(orig ? '저장했어요' : '추가했어요');
            },
          }, '저장'))),
      ];
    },
  });
}

// ================= 카테고리·묶음 =================
export function renderCategories(page) {
  const s = store.state;
  const containers = [];
  const blocks = C.groups(s).map((g) => {
    const list = h('div', { dataset: { group: g.id }, style: { minHeight: '20px' } },
      C.catsOf(s, g.id).map((c) => h('div.sort-item', { dataset: { id: c.id }, style: { display: 'flex', alignItems: 'center', padding: '4px 0 4px 20px' } },
        h('button', { style: { display: 'flex', alignItems: 'center', gap: '12px', flex: 1, textAlign: 'left', padding: '8px 0', minWidth: 0 }, onclick: () => editCategory(c.id) },
          catBadge(c),
          h('div', { style: { minWidth: 0 } },
            h('div', c.name, c.weekly ? h('span.tag', '주간') : null),
            h('div.sub', c.defaultPayId ? C.payLabel(s, c.defaultPayId) : '결제수단 그때그때'))),
        h('span.handle', { style: { marginRight: '8px' } }, '≡'))));
    containers.push(list);
    return [
      h('div', { style: { display: 'flex', alignItems: 'center', padding: '18px 24px 6px' } },
        h('button', { style: { fontWeight: 700, fontSize: '15px', flex: 1, textAlign: 'left' }, onclick: () => editGroup(g.id) }, g.name, h('span.sub', { style: { marginLeft: '6px', fontWeight: 400 } }, '이름 바꾸기')),
        h('button.text-btn', { style: { fontSize: '14px' }, onclick: () => editCategory(null, g.id) }, '+ 추가')),
      h('div.block.flat', { style: { margin: '0 16px' } }, list),
    ];
  });
  sortable(containers, {
    onDrop: (res) => store.commit((st) => {
      for (const { group, ids } of res) ids.forEach((id, i) => { const c = C.cat(st, id); c.groupId = group; c.order = i; });
    }),
  });
  return [
    page ? h('div.sub', { style: { padding: '4px 24px 0' } }, '이름이나 아이콘을 누르면 고치고, ≡ 를 끌면 순서·묶음을 바꿔요.') : null,
    blocks,
    h('div', { style: { padding: '16px' } }, h('button.btn.gray.wide', { onclick: () => editGroup(null) }, '+ 묶음 추가')),
  ];
}

function editGroup(id) {
  const s = store.state;
  const g = id ? s.groups.find((x) => x.id === id) : null;
  const d = { name: g?.name || '' };
  openSheet({
    title: g ? '묶음 이름' : '묶음 추가',
    render: (sh) => [
      h('div.field', h('input.input', { value: d.name, placeholder: '예: 저축', oninput: (e) => (d.name = e.target.value) })),
      h('div.bottom-cta', h('div.btn-row',
        g ? h('button.btn.danger', {
          style: { flex: '0 0 96px' },
          onclick: async () => {
            if (C.catsOf(s, g.id).length) return notice('카테고리를 다른 묶음으로 옮긴 뒤 지울 수 있어요');
            if (s.groups.length <= 1) return notice('묶음은 하나 이상 있어야 해요');
            sh.close();
            store.commit((st) => { st.groups = st.groups.filter((x) => x.id !== g.id); }, { undo: true });
            notice('삭제했어요', { undo: () => store.undo() });
          },
        }, '삭제') : null,
        h('button.btn', {
          onclick: () => {
            if (!d.name.trim()) return notice('이름을 적어 주세요');
            sh.close();
            store.commit((st) => {
              if (g) st.groups.find((x) => x.id === g.id).name = d.name.trim();
              else st.groups.push({ id: uid(), name: d.name.trim(), order: st.groups.length });
            });
          },
        }, '저장'))),
    ],
  });
}

export function editCategory(id, groupId) {
  const s = store.state;
  const orig = id ? C.cat(s, id) : null;
  const d = orig ? { ...orig } : {
    id: uid(), name: '', color: PALETTE[C.cats(s).length % PALETTE.length], icon: ICONS[0],
    groupId: groupId || C.groups(s)[0]?.id, defaultPayId: null, weekly: false, order: 999, deleted: false,
  };
  openSheet({
    title: orig ? orig.name : '카테고리 추가',
    tall: true,
    render: (sh) => [
      h('div', { style: { display: 'flex', justifyContent: 'center', marginBottom: '14px' } }, catBadge(d)),
      h('div.field', h('div.field-label', '이름'), h('input.input', { value: d.name, placeholder: '예: 카페·간식', oninput: (e) => (d.name = e.target.value) })),
      h('div.field', h('div.field-label', '묶음'),
        h('div.chips', C.groups(store.state).map((g) => chip(g.name, d.groupId === g.id, () => { d.groupId = g.id; sh.render(); })))),
      h('div.field', h('div.field-label', '기본 결제수단'),
        selectRow(d.defaultPayId ? dot(C.acc(store.state, d.defaultPayId)?.color || '#ddd', 12) : null,
          d.defaultPayId ? C.payLabel(store.state, d.defaultPayId) : '없음',
          () => pickPay({ value: d.defaultPayId, allowNone: true, onPick: (v) => { d.defaultPayId = v; sh.render(); } }))),
      h('div.row', h('div.grow', h('div', '주간 관리'), h('div.sub', '주간 예산에 포함해요')), toggle(d.weekly, (v) => (d.weekly = v))),
      h('div.field', h('div.field-label', '색'),
        h('div.color-grid', PALETTE.map((c) => h('button' + (d.color === c ? '.on' : ''), { style: { background: c }, onclick: () => { d.color = c; sh.render(); } })))),
      h('div.field', h('div.field-label', '아이콘'),
        h('div.icon-grid', ICONS.map((ic) => h('button' + (d.icon === ic ? '.on' : ''), { onclick: () => { d.icon = ic; sh.render(); } }, ic)))),
      h('div.bottom-cta', h('div.btn-row',
        orig ? h('button.btn.danger', {
          style: { flex: '0 0 96px' },
          onclick: async () => {
            const ok = await confirmDialog({ title: `${orig.name} 삭제할까요?`, body: '지난 기록에서는 이름이 그대로 보여요.', ok: '삭제', danger: true });
            if (!ok) return;
            sh.close();
            store.commit((st) => { C.cat(st, orig.id).deleted = true; }, { undo: true });
            notice('삭제했어요', { undo: () => store.undo() });
          },
        }, '삭제') : null,
        h('button.btn', {
          onclick: () => {
            if (!d.name.trim()) return notice('이름을 적어 주세요');
            sh.close();
            store.commit((st) => {
              const c = st.categories.find((x) => x.id === d.id);
              if (c) Object.assign(c, d, { name: d.name.trim() });
              else st.categories.push({ ...d, name: d.name.trim(), order: C.catsOf(st, d.groupId).length });
            });
          },
        }, '저장'))),
    ],
  });
}

// ================= 자동이체 =================
export function renderAutos() {
  const s = store.state;
  const list = [...s.autos].sort((a, b) => a.day - b.day);
  return [
    h('div.block.flat',
      list.length ? list.map((a) => {
        const c = C.cat(s, a.categoryId);
        return h('button.list-row', { onclick: () => editAuto(a.id), style: { opacity: a.active === false ? 0.45 : 1 } },
          h('div.sub', { style: { width: '36px' } }, a.day + '일'),
          h('div.grow', h('div.ellipsis', a.name), h('div.sub.ellipsis', [C.payLabel(s, a.fromId), c?.name].filter(Boolean).join(' · '))),
          h('div', { style: { textAlign: 'right' } }, a.variable ? h('div.sub', '약') : null, won(C.autoEstimate(s, a))));
      }) : h('div.empty-box', '등록한 자동이체가 없어요'),
      h('button.list-row', { style: { color: 'var(--c-main)', fontWeight: 600 }, onclick: () => editAuto(null) }, '+ 자동이체 추가')),
    h('div.sub', { style: { padding: '8px 24px' } }, '주말·공휴일이면 다음 평일로 잡아요.'),
  ];
}

export function editAuto(id) {
  const s = store.state;
  const orig = id ? s.autos.find((a) => a.id === id) : null;
  const d = orig ? { ...orig } : { id: uid(), name: '', amount: 0, variable: false, day: 25, fromId: null, toId: null, categoryId: null, active: true };
  openSheet({
    title: orig ? orig.name : '자동이체 추가',
    tall: true,
    render: (sh) => {
      const st = store.state;
      const c = C.cat(st, d.categoryId);
      const to = C.acc(st, d.toId);
      return [
        h('div.field', h('div.field-label', '이름'), h('input.input', { value: d.name, placeholder: '예: 관리비, 청년적금', oninput: (e) => (d.name = e.target.value), onfocus: () => Keypad.close() })),
        h('div.field', h('div.field-label', d.variable ? '보통 금액 (처음 예상값)' : '금액'), amountField({ value: d.amount, replaceOnType: true, onChange: (v) => (d.amount = v) })),
        h('div.row', h('div.grow', h('div', '매달 금액이 달라요'), h('div.sub', '최근 3달 평균으로 예상하고, 나갈 때 실제 금액을 적어요')), toggle(d.variable, (v) => (d.variable = v))),
        h('div.field', h('div.field-label', '매달 며칠'), daySelect({ value: d.day, onChange: (v) => (d.day = v) })),
        h('div.field', h('div.field-label', '나가는 곳 (통장·카드)'),
          selectRow(dot(C.acc(st, d.fromId)?.color || '#ddd', 12), C.acc(st, d.fromId)?.name || '고르기', () => pickPay({ value: d.fromId, onPick: (v) => { d.fromId = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '카테고리'),
          selectRow(c ? dot(c.color, 12) : null, c?.name || '고르기', () => pickCategory({ value: d.categoryId, onPick: (v) => { d.categoryId = v; sh.render(); } }))),
        h('div.field', h('div.field-label', '받는 통장 (적금·투자면)'),
          selectRow(to ? dot(to.color || '#ddd', 12) : null, to?.name || '없음',
            () => openSheet({
              title: '받는 통장',
              render: (s2) => h('div.pick-list',
                h('button.pick-row', { onclick: () => { s2.close(); d.toId = null; sh.render(); } }, h('div.pick-text', '없음')),
                C.accs(st, 'saving').concat(C.accs(st, 'bank')).map((a) => h('button.pick-row', { onclick: () => { s2.close(); d.toId = a.id; sh.render(); } }, dot(a.color || '#ddd', 12), h('div.pick-text', a.name)))),
            }))),
        orig ? h('div.row', h('div.grow', '사용 중'), toggle(d.active !== false, (v) => (d.active = v))) : null,
        h('div.bottom-cta', h('div.btn-row',
          orig ? h('button.btn.danger', {
            style: { flex: '0 0 96px' },
            onclick: async () => {
              const ok = await confirmDialog({ title: `${orig.name} 삭제할까요?`, body: '이미 기록된 지출은 남아요.', ok: '삭제', danger: true });
              if (!ok) return;
              sh.close();
              store.commit((st2) => {
                st2.autos = st2.autos.filter((a) => a.id !== orig.id);
                st2.entries = st2.entries.filter((e) => !(e.autoId === orig.id && e.status === 'planned'));
              }, { undo: true });
              notice('삭제했어요', { undo: () => store.undo() });
            },
          }, '삭제') : null,
          h('button.btn', {
            onclick: () => {
              if (!d.name.trim()) return notice('이름을 적어 주세요');
              if (!d.fromId) return notice('나가는 곳을 골라 주세요');
              if (!d.categoryId) return notice('카테고리를 골라 주세요');
              sh.close();
              store.commit((st2) => {
                const a = st2.autos.find((x) => x.id === d.id);
                if (a) Object.assign(a, d); else st2.autos.push(d);
                syncAutos(st2);
              });
              notice('저장했어요');
            },
          }, '저장'))),
      ];
    },
  });
}

// 확정된 예산 기간에 자동이체 예정 지출 맞추기 (오늘 이후만)
export function syncAutos(st, onlyMonth) {
  const t = today();
  const months = onlyMonth ? [onlyMonth] : Object.values(st.months).filter((m) => m.confirmed && m.end >= t);
  for (const m of months) {
    for (const a of st.autos) {
      const dates = a.active === false ? [] : C.autoDates(a, m.start, m.end);
      const mine = st.entries.filter((e) => e.autoId === a.id && e.status === 'planned' && inRange(e.date, m.start, m.end));
      // 필요 없어진 예정 지우기 / 값 갱신
      for (const e of mine) {
        if (!dates.includes(e.date) && e.date >= t) st.entries.splice(st.entries.indexOf(e), 1);
        else if (e.date >= t) Object.assign(e, { amount: C.autoEstimate(st, a), categoryId: a.categoryId, payId: a.fromId, toId: a.toId || null, memo: a.name });
      }
      for (const date of dates) {
        const exists = st.entries.some((e) => e.autoId === a.id && e.date.slice(0, 7) === date.slice(0, 7));
        if (exists || (date < t && onlyMonth === undefined)) continue;
        st.entries.push({ id: uid(), date, amount: C.autoEstimate(st, a), categoryId: a.categoryId, payId: a.fromId, toId: a.toId || null, memo: a.name, status: 'planned', autoId: a.id });
      }
    }
  }
}

// ================= 자주 쓰는 조합 =================
export function renderCombos() {
  const s = store.state;
  const list = h('div', { dataset: { group: 'c' } }, s.combos.map((cb) => {
    const c = C.cat(s, cb.categoryId);
    return h('div.sort-item', { dataset: { id: cb.id }, style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '6px 8px 6px 20px' } },
      dot(c?.color || '#ccc', 12),
      h('div', { style: { flex: 1 } }, `${c?.name || '?'} · ${C.payValueLabel(s, cb.payId)}`),
      h('button.icon-btn', { onclick: () => store.commit((st) => { st.combos = st.combos.filter((x) => x.id !== cb.id); }), 'aria-label': '삭제' }, '✕'),
      h('span.handle', '≡'));
  }));
  sortable([list], { onDrop: (res) => store.commit((st) => { st.combos = res[0].ids.map((id) => st.combos.find((x) => x.id === id)); }) });
  return [
    h('div.sub', { style: { padding: '4px 24px 8px' } }, '카테고리와 결제수단을 묶어 두면 지출 기록에서 한 번에 골라요.'),
    h('div.block.flat', s.combos.length ? list : h('div.empty-box', '아직 없어요'),
      h('button.list-row', {
        style: { color: 'var(--c-main)', fontWeight: 600 },
        onclick: () => pickCategory({
          title: '카테고리',
          onPick: (catId) => pickPay({
            title: '결제수단',
            rich: true,
            onPick: (payId) => store.commit((st) => { st.combos.push({ id: uid(), categoryId: catId, payId }); }),
          }),
        }),
      }, '+ 조합 추가')),
  ];
}

// ================= 기간·백업 =================
export function renderBackup() {
  const s = store.state;
  const last = s.settings.lastBackup;
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', style: { display: 'none' },
    onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const data = await readBackupFile(f);
        const ok = await confirmDialog({ title: '이 백업으로 바꿀까요?', body: `지금 앱에 있는 기록은 백업 파일 내용으로 바뀌어요. (지출 ${data.entries.length}건)`, ok: '복원', danger: true });
        if (!ok) return;
        store.replace(data);
        notice('복원했어요');
      } catch (err) {
        notice(err.message || '파일을 읽지 못했어요');
      }
      e.target.value = '';
    },
  });
  return [
    h('div.section-label', '예산 기간'),
    h('div.block',
      h('div.field-label', '새 기간 시작일 (매달)'),
      daySelect({ value: s.settings.periodStartDay || 1, max: 28, onChange: (v) => store.commit((st) => { st.settings.periodStartDay = v; }) }),
      h('div.sub', { style: { marginTop: '8px' } }, '예산 짜기 1단계에서 기간마다 따로 바꿀 수도 있어요.')),
    h('div.section-label', '백업'),
    h('div.block',
      h('div', last ? `마지막 백업 ${last.slice(0, 10)}` : '아직 백업한 적이 없어요'),
      h('div.sub', { style: { margin: '6px 0 14px' } }, '공유 → 파일에 저장 → iCloud Drive에 저장해요. 2주에 한 번 해 주세요.'),
      h('div.btn-row',
        h('button.btn', { onclick: () => exportBackup().then((ok) => ok && notice('백업 파일을 만들었어요')) }, '백업하기'),
        h('button.btn.gray', { onclick: () => fileInput.click() }, '복원하기')),
      fileInput),
    h('div.section-label', '기타'),
    h('div.block',
      h('div.sub', `공휴일은 ${HOLIDAY_LAST_YEAR}년까지 들어 있어요.`),
      h('button.text-btn.gray', {
        style: { marginTop: '12px', color: 'var(--c-over-text)' },
        onclick: async () => {
          const ok = await confirmDialog({ title: '모든 기록을 지울까요?', body: '되돌릴 수 없어요. 먼저 백업해 두세요.', ok: '모두 지우기', danger: true });
          if (!ok) return;
          store.replace(emptyState());
          location.reload();
        },
      }, '모든 기록 지우기')),
  ];
}

// 신용카드: 앱에 기록 안 된 사용 금액을 지난달 / 이번 달로 나눠 적기
function payYmsFrom(d) {
  const t = today();
  const list = [];
  for (let k = -1; k < 4; k++) {
    const y = Number(t.slice(0, 4)), mo = Number(t.slice(5, 7)) + k;
    const yy = y + Math.floor((mo - 1) / 12), mm = ((((mo - 1) % 12) + 12) % 12) + 1;
    list.push(`${yy}-${String(mm).padStart(2, '0')}`);
  }
  const next = list.find((ym) => C.cardDue(d, ym) >= t);
  return [next, list[list.indexOf(next) + 1]];
}
function cardOpeningFields(d, sh) {
  if (!d.prevPayYm) [d.prevPayYm, d.curPayYm] = payYmsFrom(d);
  if (d.openPrev === undefined) d.openPrev = Number(d.opening) || 0;
  if (d.openCur === undefined) d.openCur = 0;
  const lbl = (ym) => {
    const p = C.cardPeriod(d, ym), due = C.cardDue(d, ym);
    return { m: Number(p.start.slice(5, 7)), p, due: `${Number(due.slice(5, 7))}월 ${Number(due.slice(8))}일` };
  };
  const a = lbl(d.prevPayYm), b = lbl(d.curPayYm);
  const c = C.cat(store.state, d.curCat);
  return [
    h('div.field', h('div.field-label', `지난달 사용 금액 (${a.m}월)`),
      amountField({ value: d.openPrev, replaceOnType: true, onChange: (v) => (d.openPrev = v) }),
      h('div.sub', { style: { marginTop: '6px' } }, `${short(a.p.start)}~${short(a.p.end)} 사용분 · ${a.due} 결제`)),
    h('div.field', h('div.field-label', `이번 달 사용 금액 (${b.m}월, 아직 기록 안 한 것)`),
      amountField({ value: d.openCur, replaceOnType: true, onChange: (v) => (d.openCur = v), onDone: () => sh.render() }),
      h('div.sub', { style: { marginTop: '6px' } }, `${short(b.p.start)}~오늘 중 안 적은 금액 · ${b.due} 결제`),
      d.openCur ? h('div', { style: { marginTop: '10px' } },
        h('div.sub', { style: { marginBottom: '6px' } }, '카테고리를 고르면 예산에도 반영돼요.'),
        h('div.chips',
          chip('고르지 않음', !d.curCat, () => { d.curCat = null; sh.render(); }),
          C.cats(store.state).map((x) => chip([dot(x.color), x.name], d.curCat === x.id, () => { d.curCat = x.id; sh.render(); })))) : null),
  ];
}
