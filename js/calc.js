// 계산: 잔고, 예산, 주간 한도, 카드 사용액, 확인할 항목
import {
  today, addDays, addMonths, diffDays, ym, dayOf, nextBizDay, weeksOf, inRange, sum, parse,
} from './util.js';

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

export const groups = (s) => [...s.groups].sort(byOrder);
export const cats = (s) => s.categories.filter((c) => !c.deleted).sort(byOrder);
export const catsOf = (s, gid) => cats(s).filter((c) => c.groupId === gid);
export const cat = (s, id) => s.categories.find((c) => c.id === id);
export const accs = (s, type) =>
  s.accounts.filter((a) => !a.deleted && (!type || a.type === type)).sort(byOrder);
export const acc = (s, id) => s.accounts.find((a) => a.id === id);
export const salaryAcc = (s) => accs(s).find((a) => a.isSalary) || accs(s, 'bank')[0];
export const payOptions = (s) => accs(s).filter((a) => a.type === 'credit' || a.type === 'bank' || a.type === 'pay');
export const payLabel = (s, id) => {
  const a = acc(s, id);
  if (!a) return '';
  return a.name + (a.type === 'pay' ? ' 머니' : '') + (a.deleted ? ' (삭제됨)' : '');
};
export const accTypeLabel = { bank: '입출금', credit: '신용카드', pay: '페이', saving: '저축·투자' };
// 고르기 목록의 보조 줄: 입출금 · 케이뱅크 · 체크카드
export const accSub = (a) => [accTypeLabel[a.type], a.bank, a.type === 'bank' && a.check ? '체크카드' : null, Number(a.overdraftLimit) > 0 ? '마이너스' : null].filter(Boolean).join(' · ');

// ---------- 페이 결제수단 값 ----------
// 'id'          : 통장·카드, 또는 페이 머니
// 'id|payId'    : 페이에 연결한 카드·계좌로 결제 (예: 네이버페이 · 삼성카드)
// 'pt|payId'    : 페이 포인트로 전액 결제
export function decodePay(v) {
  if (!v) return { payId: null, viaId: null, ptsAll: false };
  if (v.startsWith('pt|')) return { payId: v.slice(3), viaId: null, ptsAll: true };
  const [payId, viaId] = v.split('|');
  return { payId, viaId: viaId || null, ptsAll: false };
}
export function encodePay(e) {
  if (!e?.payId) return null;
  if (e.pts && e.pts >= e.amount && e.ptsFrom) return 'pt|' + e.ptsFrom;
  return e.viaId ? `${e.payId}|${e.viaId}` : e.payId;
}
export function payValueLabel(s, v) {
  const d = decodePay(v);
  const a = acc(s, d.payId);
  if (!a) return '';
  if (d.ptsAll) return a.name + ' 포인트';
  if (d.viaId) return `${acc(s, d.viaId)?.name || '페이'} · ${a.name}`;
  return payLabel(s, a.id);
}
// 이 결제수단에 얽힌 페이 (포인트를 섞어 낼 수 있는지)
export function payOfValue(s, v) {
  const d = decodePay(v);
  if (d.viaId) return acc(s, d.viaId);
  const a = acc(s, d.payId);
  return a?.type === 'pay' ? a : null;
}
export function entryPayLabel(s, e) {
  if (e.kind === 'payback') {
    return e.toPts ? `${acc(s, e.toPts)?.name || ''} 포인트 적립` : `${payLabel(s, e.toId)}에 들어옴`;
  }
  let t = payValueLabel(s, encodePay(e));
  if (e.pts && e.pts < e.amount) t += ` + 포인트 ${e.pts.toLocaleString('ko-KR')}`;
  if (e.pay2Id && e.pay2Amt) t += ` + ${e.pay2Via ? `${acc(s, e.pay2Via)?.name} · ` : ''}${payLabel(s, e.pay2Id)} ${Number(e.pay2Amt).toLocaleString('ko-KR')}`;
  return t;
}
// 잔고로 다시 짜기 '전'에 쓴 돈인데 나중에 기록한 경우: 그 예산·쓴 돈 기록에 더해 줌
export function lastRebalance(m) {
  return (m?.adjustments || []).filter((a) => a.kind === 'rebalance' && a.spentAt).at(-1) || null;
}
export function shiftPreRebalance(st, e, sign) {
  if (!e?.noBalance || !e.categoryId || e.kind === 'payback' || e.status !== 'done') return 0;
  const m = monthForDate(st, e.date);
  const r = lastRebalance(m);
  if (!r || e.date > r.date) return 0;
  const v = sign * e.amount;
  m.alloc[e.categoryId] = (Number(m.alloc[e.categoryId]) || 0) + v;
  r.spentAt[e.categoryId] = (Number(r.spentAt[e.categoryId]) || 0) + v;
  if (m.rebalance?.spentAt) m.rebalance.spentAt[e.categoryId] = (Number(m.rebalance.spentAt[e.categoryId]) || 0) + v;
  return v;
}
// 정산(더치페이): 받을 돈은 처음부터 내 몫에서 빼고, 다 받으면 실제 받은 만큼으로
export const settleGot = (e) => sum(e.settle?.got || [], (g) => g.amount);
export const myShare = (e) => {
  if (!e.settle) return e.amount;
  return e.amount - (e.settle.done ? settleGot(e) : Math.max(Number(e.settle.expect) || 0, settleGot(e)));
};
export const settleLeft = (e) => (e.settle && !e.settle.done ? Math.max(0, (Number(e.settle.expect) || 0) - settleGot(e)) : 0);
export const pendingSettles = (s) => s.entries.filter((e) => e.status === 'done' && e.settle && !e.settle.done);
// 예산에 잡히는 금액 (페이백은 빼기, 정산은 내 몫만)
export const budgetAmount = (e) => (e.kind === 'payback' ? -e.amount : myShare(e));

// 결제수단 → 실제로 돈이 빠지는 통장
export const bankOfPay = (s, payId) => {
  const a = acc(s, payId);
  if (!a) return null;
  return a.type === 'credit' ? a.payAccountId || null : a.id;
};
export const bankOfCat = (s, c) => bankOfPay(s, c?.defaultPayId) || salaryAcc(s)?.id || null;
// 이번 달에만 통장을 바꿔 둔 게 있으면 그걸로
export const bankOfCatIn = (s, m, c) => m?.catBank?.[c?.id] || bankOfCat(s, c);

// ---------- 잔고 ----------
// 입출금·저축 = 지금 있는 돈, 신용카드 = 아직 안 낸 사용액
export function balances(s) {
  const b = {};
  for (const a of s.accounts) b[a.id] = Number(a.opening) || 0;
  for (const e of s.entries) {
    if (e.status !== 'done' || e.noBalance) continue; // 잔고에 이미 반영된 지출은 잔고를 건드리지 않음
    if (e.kind === 'payback') {
      if (!e.toPts && e.toId) b[e.toId] = (b[e.toId] || 0) + e.amount;
      continue;
    }
    // 두 결제수단으로 나눠 낸 경우: 두 번째 결제수단 몫(pay2Amt)은 따로
    const p2 = Number(e.pay2Amt) || 0;
    const cash = e.amount - (Number(e.pts) || 0) - p2;
    const a = acc(s, e.payId);
    if (a && cash) b[a.id] += a.type === 'credit' ? cash : -cash;
    const a2 = acc(s, e.pay2Id);
    if (a2 && p2) b[a2.id] = (b[a2.id] || 0) + (a2.type === 'credit' ? p2 : -p2);
    for (const g of e.settle?.got || []) if (g.toId) b[g.toId] = (b[g.toId] || 0) + g.amount;
    if (e.toId && b[e.toId] !== undefined) b[e.toId] += e.amount;
  }
  for (const l of s.ledger) {
    if (l.kind === 'income') b[l.toId] = (b[l.toId] || 0) + l.amount;
    else if (l.kind === 'transfer') {
      if (l.fromId) b[l.fromId] = (b[l.fromId] || 0) - l.amount;
      if (l.toId) b[l.toId] = (b[l.toId] || 0) + l.amount;
    } else if (l.kind === 'cardpay') {
      if (l.fromId) b[l.fromId] = (b[l.fromId] || 0) - l.amount;
      b[l.cardId] = (b[l.cardId] || 0) - l.amount;
    }
  }
  return b;
}

// 페이 포인트 잔액
export function pointBalances(s) {
  const p = {};
  for (const a of s.accounts) if (a.type === 'pay') p[a.id] = Number(a.pointsOpening) || 0;
  for (const e of s.entries) {
    if (e.status !== 'done') continue;
    if (e.kind === 'payback' && e.toPts) p[e.toPts] = (p[e.toPts] || 0) + e.amount;
    else if (e.pts && e.ptsFrom) p[e.ptsFrom] = (p[e.ptsFrom] || 0) - e.pts;
  }
  return p;
}

// ---------- 예산 기간 ----------
export const monthList = (s) => Object.values(s.months).sort((a, b) => (a.start < b.start ? -1 : 1));
export const monthForDate = (s, d) => monthList(s).find((m) => inRange(d, m.start, m.end));
export function currentMonth(s) {
  const t = today();
  const m = monthForDate(s, t);
  if (m) return m;
  const past = monthList(s).filter((x) => x.start <= t);
  return past[past.length - 1] || monthList(s)[0] || null;
}
export const nextMonthOf = (s, m) => monthList(s).find((x) => x.start > m.end);

export function newPeriod(s, after) {
  // after: 직전 기간 (없으면 오늘 기준)
  if (after) {
    const start = addDays(after.end, 1);
    const end = addDays(addMonths(start, 1), -1);
    return { start, end };
  }
  const t = parse(today());
  const day = s.settings.periodStartDay || 1;
  let start = dayOf(t.getFullYear(), t.getMonth() + 1, day);
  if (start > today()) start = addMonths(start, -1);
  return { start, end: addDays(addMonths(start, 1), -1) };
}
export const keyOfPeriod = (p) => ym(p.end);

export function blankMonth(p) {
  return {
    key: keyOfPeriod(p), start: p.start, end: p.end,
    salary: 0, salaryReceived: false, carry: 0, extra: 0,
    alloc: {}, weekLimits: {}, transfers: {}, cardMode: {},
    leftoverMode: 'keep', confirmed: false, initial: null,
    adjustments: [], weekHandled: {}, todos: [],
  };
}
export const monthTotal = (m) => (Number(m.salary) || 0) + (Number(m.carry) || 0) + (Number(m.extra) || 0);
export const allocTotal = (m) => sum(Object.values(m.alloc || {}));

export const isDeferred = (s, m, payId) => {
  const a = acc(s, payId);
  return !!(a && a.type === 'credit' && m?.cardMode?.[a.id] === 'defer');
};

// 이 기간 동안 카테고리별 예산·쓴 돈·예정·남은 예산
export function monthStats(s, m) {
  const by = {};
  const ensure = (id) => (by[id] ||= { budget: 0, spent: 0, planned: 0, left: 0 });
  for (const c of cats(s)) ensure(c.id);
  for (const [id, v] of Object.entries(m.alloc || {})) ensure(id).budget = Number(v) || 0;
  for (const e of s.entries) {
    if (!inRange(e.date, m.start, m.end) || !e.categoryId) continue;
    if (isDeferred(s, m, e.payId)) continue;
    const t = ensure(e.categoryId);
    if (e.status === 'done') t.spent += budgetAmount(e);
    else t.planned += budgetAmount(e);
  }
  for (const t of Object.values(by)) t.left = t.budget - t.spent - t.planned;
  const total = { budget: 0, spent: 0, planned: 0, left: 0 };
  for (const [id, t] of Object.entries(by)) {
    if (!cat(s, id)) continue;
    total.budget += t.budget; total.spent += t.spent; total.planned += t.planned; total.left += t.left;
  }
  const byGroup = {};
  for (const g of s.groups) {
    const t = { budget: 0, spent: 0, planned: 0, left: 0 };
    for (const c of catsOf(s, g.id)) {
      const x = by[c.id];
      t.budget += x.budget; t.spent += x.spent; t.planned += x.planned; t.left += x.left;
    }
    byGroup[g.id] = t;
  }
  return { by, total, byGroup };
}

// ---------- 주간 ----------
export const weeklyCats = (s) => cats(s).filter((c) => c.weekly);
export const weeklyBudget = (s, m) => sum(weeklyCats(s), (c) => m.alloc?.[c.id] || 0);

export function defaultWeekLimits(m, total) {
  const ws = weeksOf(m.start, m.end);
  const days = sum(ws, (w) => w.days);
  const out = {};
  let used = 0;
  ws.forEach((w, i) => {
    const v = i === ws.length - 1 ? total - used : Math.round((total * w.days) / days / 1000) * 1000;
    out[w.start] = v;
    used += v;
  });
  return out;
}

export function weekInfo(s, m) {
  const wcats = new Set(weeklyCats(s).map((c) => c.id));
  const total = weeklyBudget(s, m);
  const limits = Object.keys(m.weekLimits || {}).length ? m.weekLimits : defaultWeekLimits(m, total);
  return weeksOf(m.start, m.end).map((w, i) => {
    let spent = 0, planned = 0;
    for (const e of s.entries) {
      if (!wcats.has(e.categoryId) || !inRange(e.date, w.start, w.end)) continue;
      if (isDeferred(s, m, e.payId)) continue;
      if (e.status === 'done') spent += budgetAmount(e); else planned += budgetAmount(e);
    }
    const limit = Number(limits[w.start]) || 0;
    return { ...w, idx: i, limit, spent, planned, left: limit - spent - planned };
  });
}

// 이번 주 예산을 주간 관리 카테고리의 월 예산 비율로 나눈 몫 (안내용, 한도는 주 전체 하나)
export function weekCatShares(s, m, w) {
  const wc = weeklyCats(s);
  const total = sum(wc, (c) => Number(m.alloc?.[c.id]) || 0);
  let used = 0;
  return wc.map((c, i) => {
    const share = i === wc.length - 1 ? w.limit - used : total ? Math.round((w.limit * (Number(m.alloc?.[c.id]) || 0)) / total / 100) * 100 : 0;
    used += share;
    let spent = 0, planned = 0;
    for (const e of s.entries) {
      if (e.categoryId !== c.id || !inRange(e.date, w.start, w.end) || isDeferred(s, m, e.payId)) continue;
      if (e.status === 'done') spent += budgetAmount(e); else planned += budgetAmount(e);
    }
    return { cat: c, share, spent, planned, left: share - spent - planned };
  });
}

// ---------- 신용카드 ----------
// payYm(결제하는 달)의 사용 기간
export function cardPeriod(card, payYm) {
  const [y, mo] = payYm.split('-').map(Number);
  const before = Number(card.useMonthsBefore ?? 1);
  const startDay = Number(card.useStartDay || 1);
  const base = dayOf(y, mo, 1);
  const sm = addMonths(base, -before);
  const start = dayOf(Number(sm.slice(0, 4)), Number(sm.slice(5, 7)), startDay);
  const end = addDays(addMonths(start, 1), -1);
  return { start, end };
}
export const cardUsage = (s, cardId, p) =>
  sum(s.entries.filter((e) => (e.payId === cardId || e.pay2Id === cardId) && e.kind !== 'payback' && !e.noBalance && e.status === 'done' && inRange(e.date, p.start, p.end)),
    (e) => (e.payId === cardId ? e.amount - (Number(e.pts) || 0) - (Number(e.pay2Amt) || 0) : 0) + (e.pay2Id === cardId ? Number(e.pay2Amt) || 0 : 0));
// 앱 쓰기 전에 적어 둔 사용 금액(지난달·이번 달)을 그 결제월에 더한 사용액
export function cardUsageAll(s, card, p, payYm) {
  let amount = cardUsage(s, card.id, p);
  if (card.prevPayYm) {
    if (payYm === card.prevPayYm) amount += Number(card.openPrev) || 0;
    if (payYm === card.curPayYm) amount += Number(card.openCur) || 0;
  } else if (card.since && p.end < card.since) amount += Number(card.opening) || 0;
  return amount;
}
export function cardNow(card, t = today()) {
  for (let k = 0; k < 4; k++) {
    const payYm = ym(addMonths(t.slice(0, 8) + '01', k));
    const p = cardPeriod(card, payYm);
    if (inRange(t, p.start, p.end)) return { ...p, payYm };
  }
  return null;
}
export const cardDue = (card, payYm) => {
  const [y, mo] = payYm.split('-').map(Number);
  return nextBizDay(dayOf(y, mo, Number(card.payDay || 1)));
};

// ---------- 자동이체 ----------
export function autoDates(auto, start, end) {
  const out = [];
  let cur = start.slice(0, 8) + '01';
  while (cur <= end) {
    const [y, mo] = cur.split('-').map(Number);
    const raw = dayOf(y, mo, Number(auto.day || 1));
    if (inRange(raw, start, end)) out.push(nextBizDay(raw));
    cur = addMonths(cur, 1);
  }
  return out;
}
export function autoEstimate(s, auto) {
  if (!auto.variable) return Number(auto.amount) || 0;
  const past = s.entries
    .filter((e) => e.autoId === auto.id && e.status === 'done')
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 3);
  if (!past.length) return Number(auto.amount) || 0;
  return Math.round(sum(past, (e) => e.amount) / past.length / 10) * 10;
}
export const autosOn = (s) => s.autos.filter((a) => a.active !== false);

// ---------- 확인할 항목 (홈 "나갔나요?") ----------
export function confirmItems(s, t = today()) {
  const out = [];
  const snooze = s.settings.snooze || {};
  for (const e of s.entries) {
    if (e.status !== 'planned' || !e.autoId || e.date > t) continue;
    if (e.snoozeUntil && e.snoozeUntil > t) continue;
    out.push({ type: 'auto', key: 'e:' + e.id, entry: e, date: e.date, late: diffDays(e.date, t) > 3 });
  }
  for (const card of accs(s, 'credit')) {
    if (!card.payDay) continue;
    for (const k of [-1, 0]) {
      const payYm = ym(addMonths(t.slice(0, 8) + '01', k));
      const due = cardDue(card, payYm);
      if (due > t || (card.since && due < card.since)) continue;
      if (s.ledger.some((l) => l.kind === 'cardpay' && l.cardId === card.id && l.payYm === payYm)) continue;
      const key = `c:${card.id}:${payYm}`;
      if (snooze[key] && snooze[key] > t) continue;
      const p = cardPeriod(card, payYm);
      const amount = cardUsageAll(s, card, p, payYm);
      out.push({ type: 'card', key, card, payYm, period: p, amount, date: due, late: diffDays(due, t) > 3 });
    }
  }
  for (const m of monthList(s)) {
    for (const td of m.todos || []) {
      if (td.done) continue;
      const key = 't:' + td.id;
      if (snooze[key] && snooze[key] > t) continue;
      out.push({ type: 'todo', key, todo: td, month: m, date: td.date || m.start, late: false });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// 예정 지출 중 이 지출과 맞을 만한 것
export function findPlannedMatch(s, { date, categoryIds }) {
  return s.entries
    .filter((e) => e.status === 'planned' && e.kind !== 'payback' && categoryIds.includes(e.categoryId) && Math.abs(diffDays(e.date, date)) <= 3)
    .sort((a, b) => Math.abs(diffDays(a.date, date)) - Math.abs(diffDays(b.date, date)))[0];
}
