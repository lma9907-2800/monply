// 주간 예산: 예산은 월 단위로 짜고, 쓰는 건 주 단위로 관리
import { store } from '../store.js';
import { h, bar2, dot, catBadge, openSheet, amountField, notice, chip } from '../ui.js';
import { won, wonMan, short, today, datesOf, dow, DOW, isOff, inRange, sum, diffDays, uid, addDays } from '../util.js';
import * as C from '../calc.js';
import { completeSheet, entrySheet } from './sheets.js';
import { openEntry } from './entry.js';
import { handleWeek } from './home.js';
import { adjustSheet } from './budget.js';
import { ui as historyUi } from './history.js';

const wui = { key: null, idx: null };

export function renderWeekly(s, m, app) {
  const weeks = C.weekInfo(s, m);
  const t = today();
  if (wui.key !== m.key || wui.idx === null || !weeks[wui.idx]) {
    wui.key = m.key;
    const cur = weeks.findIndex((w) => inRange(t, w.start, w.end));
    wui.idx = cur >= 0 ? cur : t < m.start ? 0 : weeks.length - 1;
  }
  const w = weeks[wui.idx];
  const wcats = C.weeklyCats(s);
  const wset = new Set(wcats.map((c) => c.id));
  const isNow = inRange(t, w.start, w.end);
  const entriesIn = s.entries.filter((e) => inRange(e.date, w.start, w.end));
  const go = (i) => { wui.idx = i; app.render(); };

  const out = [];
  if (!wcats.length) {
    out.push(h('div.block', h('div.empty-box', '주간 관리 카테고리가 없어요'),
      h('div.sub', { style: { textAlign: 'center' } }, '설정 → 카테고리에서 "주간 관리"를 켜면 여기서 주마다 관리해요.')));
    return out;
  }

  // 주 이동
  out.push(h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '12px 0 4px' } },
    h('button.icon-btn', { disabled: wui.idx === 0, style: { opacity: wui.idx === 0 ? 0.3 : 1 }, onclick: () => go(wui.idx - 1) }, '‹'),
    h('div', { style: { textAlign: 'center', minWidth: '150px' } },
      h('div', { style: { fontWeight: 700, fontSize: '17px' } }, `${wui.idx + 1}주`, isNow ? h('span.tag', '이번 주') : null),
      h('div.sub', `${short(w.start)} ~ ${short(w.end)} · ${w.days}일`)),
    h('button.icon-btn', { disabled: wui.idx === weeks.length - 1, style: { opacity: wui.idx === weeks.length - 1 ? 0.3 : 1 }, onclick: () => go(wui.idx + 1) }, '›')));

  // 지난주 정리 (이 주가 끝났고 아직 정리 안 했으면)
  const later = weeks.filter((x) => x.start > w.end);
  if (w.end < t && !m.weekHandled?.[w.start] && w.left !== 0 && later.length) {
    out.push(h('div.confirm-card',
      h('div.q', w.left > 0 ? `이 주에 ${won(w.left)}원 남았어요` : `이 주에 ${won(-w.left)}원 더 썼어요`),
      h('div.btn-row', { style: { marginTop: '12px' } },
        h('button.btn.gray.small', { onclick: () => handleWeek(m, w, later, 'next') }, w.left > 0 ? '다음 주로 넘김' : '다음 주에서 빼기'),
        h('button.btn.small', { onclick: () => handleWeek(m, w, later, 'spread') }, '남은 주에 골고루'))));
  }

  out.push(h('div.block.t-sum', weekSummary(s, m, w, wui.idx, { limitBtn: true })));
  out.push(daysCard(s, w, wset));
  out.push(plansCard(s, w, wset));

  // 카테고리별: 주간 관리 카테고리 + 다른 카테고리 (지출 기록할 때 남은 예산 확인용)
  const ms = C.monthStats(s, m);
  const catRow = (c) => {
    const es = entriesIn.filter((e) => e.categoryId === c.id);
    const sp = sum(es.filter((e) => e.status === 'done'), (e) => C.budgetAmount(e));
    const pl = sum(es.filter((e) => e.status === 'planned'), (e) => e.amount);
    const x = ms.by[c.id] || { budget: 0, spent: 0, planned: 0, left: 0 };
    return h('button.row', { style: { width: '100%', textAlign: 'left' }, onclick: () => catMenu(c, m, w, app) },
      catBadge(c),
      h('div.grow',
        h('div', c.name),
        h('div.sub', `이번 주 ${won(sp)}`, pl ? h('span', { style: { color: 'var(--c-main)' } }, ` · 예정 ${won(pl)}`) : null)),
      h('div', { style: { textAlign: 'right' } },
        h('div.sub', x.left < 0 ? '이 달 넘침' : '이 달 남은 예산'),
        h('div' + (x.left < 0 ? '.over-text' : ''), { style: { fontWeight: 700 } }, (x.left < 0 ? '+' : '') + won(Math.abs(x.left)))));
  };
  const others = C.cats(s).filter((c) => !c.weekly && ((ms.by[c.id]?.budget || 0) || entriesIn.some((e) => e.categoryId === c.id)));
  out.push(h('div.block',
    h('div.block-title', '카테고리별 이번 주', h('span.sub', { style: { marginLeft: 'auto', fontWeight: 400 } }, '눌러서 옮기기·기록')),
    catWeekRows(s, m, w, app),
    others.length ? [h('div.block-title', { style: { marginTop: '18px' } }, '다른 카테고리'), others.map(catRow)] : null));

  // 이번 주 쓴 내역
  const done = entriesIn.filter((e) => e.status === 'done' && wset.has(e.categoryId)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const outside = sum(entriesIn.filter((e) => e.status === 'done' && !wset.has(e.categoryId)), (e) => C.budgetAmount(e));
  out.push(h('div.block.flat',
    h('div.block-title', { style: { padding: '12px 20px 0' } }, '쓴 내역', h('button.more', { onclick: () => showWeekHistory(app, w) }, '내역에서 보기 ›')),
    done.length ? done.map((e) => {
      const c = C.cat(s, e.categoryId);
      return h('button.entry-row', { onclick: () => entrySheet(e) },
        catBadge(c),
        h('div.grow', h('div.ellipsis', e.memo || c?.name, e.kind === 'payback' ? h('span.tag', '페이백') : null), h('div.sub', `${short(e.date)} (${DOW[dow(e.date)]}) · ${C.entryPayLabel(s, e)}`)),
        h('div.amt-col' + (e.kind === 'payback' ? '.ok-text' : ''), (e.kind === 'payback' ? '+' : '') + won(e.amount)));
    }) : h('div.empty-box', '아직 쓴 돈이 없어요'),
    outside ? h('div.sub', { style: { padding: '4px 20px 14px' } }, `주간 관리 밖 지출(고정비 등) ${won(outside)}원은 주간 예산에 안 들어가요`) : null));
  return out;
}

// 하루 내역
function daySheet(date, wset) {
  openSheet({
    title: `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${DOW[dow(date)]})`,
    render: (sh) => {
      const s = store.state;
      const es = s.entries.filter((e) => e.date === date).sort((a, b) => (a.status === b.status ? 0 : a.status === 'planned' ? 1 : -1));
      return [
        es.length ? h('div', es.map((e) => {
          const c = C.cat(s, e.categoryId);
          return h('div.row',
            e.status === 'planned' ? h('button.circle', { onclick: () => { sh.close(); completeSheet(e); } }) : catBadge(c),
            h('button.grow', { style: { textAlign: 'left' }, onclick: () => { sh.close(); entrySheet(e); } },
              h('div', e.memo || c?.name, wset.has(e.categoryId) ? null : h('span.tag', '주간 밖')), h('div.sub', `${c?.name || ''} · ${C.entryPayLabel(s, e)}`)),
            h('div' + (e.status === 'planned' ? '' : ''), { style: { fontWeight: 600, color: e.status === 'planned' ? 'var(--c-main)' : null } },
              (e.status === 'planned' ? '예정 ' : e.kind === 'payback' ? '+' : '') + won(e.amount)));
        })) : h('div.empty-box', '기록이 없어요'),
        h('div.bottom-cta', h('button.btn.wide', { onclick: () => { sh.close(); openEntry({ date }); } }, '이 날 지출 기록')),
      ];
    },
  });
}

// 이 주 한도 바꾸기: 월 합계는 그대로, 다른 주에서 가져오거나 보내기
function limitSheet(key, idx) {
  const s = store.state;
  const m = s.months[key];
  const weeks = C.weekInfo(s, m);
  const w = weeks[idx];
  const d = { value: w.limit, from: 'spread' };
  const others = weeks.filter((x, i) => i !== idx && x.end >= today());
  openSheet({
    title: `${idx + 1}주 예산`,
    render: (sh) => {
      const diff = d.value - w.limit;
      return [
        h('div.sub', { style: { marginBottom: '10px' } }, `지금 예산 ${won(w.limit)}원 · 쓴 돈 ${won(w.spent)} · 예정 ${won(w.planned)}`),
        h('div.field', h('div.field-label', '새 예산'),
          amountField({ value: d.value, replaceOnType: true, onChange: (v) => (d.value = v), onDone: () => sh.render() }),
          diff ? h('div.sub', { style: { marginTop: '6px' } }, diff > 0 ? `${won(diff)}원 늘려요` : `${won(-diff)}원 줄여요`) : null),
        others.length ? h('div.field', h('div.field-label', diff >= 0 ? '늘린 만큼 어디서 가져올까요?' : '줄인 만큼 어디로 보낼까요?'),
          h('div.chips',
            chip('남은 주에서 골고루', d.from === 'spread', () => { d.from = 'spread'; sh.render(); }),
            others.map((x) => chip(`${weeks.indexOf(x) + 1}주 (${wonMan(x.limit)})`, d.from === x.start, () => { d.from = x.start; sh.render(); })))) :
          h('div.sub', { style: { marginBottom: '12px' } }, '바꿀 수 있는 다른 주가 없어요.'),
        h('div.bottom-cta', h('button.btn.wide', {
          disabled: !others.length,
          onclick: () => {
            const diff2 = d.value - w.limit;
            if (!diff2) return sh.close();
            sh.close();
            store.commit((st) => {
              const mm = st.months[key];
              const lim = Object.fromEntries(C.weekInfo(st, mm).map((x) => [x.start, x.limit]));
              lim[w.start] += diff2;
              if (d.from === 'spread') {
                const each = Math.floor(diff2 / others.length / 10) * 10;
                others.forEach((x, i) => (lim[x.start] -= i === others.length - 1 ? diff2 - each * (others.length - 1) : each));
              } else lim[d.from] -= diff2;
              mm.weekLimits = lim;
              mm.adjustments.push({ id: uid(), date: today(), kind: 'week', week: w.start, amount: diff2 });
            }, { undo: true });
            notice(`${idx + 1}주 예산을 ${won(d.value)}원으로 바꿨어요`, { undo: () => store.undo() });
          },
        }, '바꾸기')),
      ];
    },
  });
}

// ---------- 홈·주간 화면이 같이 쓰는 카드 ----------
export function weekSummary(s, m, w, idx, { limitBtn = false, label = '남은 예산' } = {}) {
  const t = today();
  const isNow = inRange(t, w.start, w.end);
  const daysLeft = isNow ? diffDays(t, w.end) + 1 : w.start > t ? w.days : 0;
  const perDay = (left, days) => Math.floor(left / days / 100) * 100;
  // 어제와 비교: 어제 아침 기준 하루 금액
  let delta = 0;
  if (isNow && w.left > 0 && daysLeft < w.days) {
    const wc = new Set(C.weeklyCats(s).map((c) => c.id));
    const y = addDays(t, -1);
    const back = sum(s.entries.filter((e) => e.status === 'done' && wc.has(e.categoryId) && (e.date === t || e.date === y)), (e) => C.budgetAmount(e));
    delta = perDay(w.left, daysLeft) - perDay(w.left + back, daysLeft + 1);
  }
  return [
    h('div', { style: { display: 'flex', alignItems: 'flex-start' } },
      h('div', { style: { flex: 1 } },
        label ? h('div.sum-label', label) : null,
        h('div.big-num.u' + (w.left < 0 ? '.over-text' : ''), won(w.left) + '원')),
      limitBtn ? h('button.btn.gray.small', { onclick: () => limitSheet(m.key, idx) }, '예산 바꾸기') : null),
    daysLeft && w.left > 0 ? h('div.sub', { style: { marginBottom: '10px' } }, `하루 ${won(perDay(w.left, daysLeft))}원씩 (${daysLeft}일 남음)`,
      delta ? h('span', { style: { color: delta > 0 ? 'var(--c-main)' : 'var(--c-over)', fontWeight: 600 } }, ` · 어제보다 ${delta > 0 ? '+' : '−'}${won(Math.abs(delta))}`) : null) : null,
    bar2(w.spent, w.planned, w.limit, 10),
    h('div.mini-stats',
      [['이번 주 예산', w.limit], ['쓴 돈', w.spent], ['예정', w.planned]].map(([l, v], k) =>
        h('div', h('span', k === 0 && !isNow ? '예산' : l), h('b', { style: { color: k === 2 && v ? 'var(--c-main)' : null } }, won(v))))),
  ];
}

export function daysCard(s, w, wset, { extra } = {}) {
  const t = today();
  const entriesIn = s.entries.filter((e) => inRange(e.date, w.start, w.end));
  const cells = [];
  const lead = (dow(w.start) + 6) % 7;
  for (let k = 0; k < lead; k++) cells.push(h('div'));
  for (const date of datesOf(w.start, w.end)) {
    const es = entriesIn.filter((e) => e.date === date && wset.has(e.categoryId));
    const spent = sum(es.filter((e) => e.status === 'done'), (e) => C.budgetAmount(e));
    const plan = sum(es.filter((e) => e.status === 'planned'), (e) => e.amount);
    cells.push(h('button.wday' + (date === t ? '.today' : '') + (date > t ? '.future' : ''), { onclick: () => daySheet(date, wset) },
      h('div.wd' + (isOff(date) ? '.off' : ''), DOW[dow(date)]),
      h('div.wn', String(Number(date.slice(8)))),
      h('div.wv', spent ? wonMan(spent) : ''),
      plan ? h('div.wp', wonMan(plan)) : null));
  }
  return h('div.block',
    h('div.block-title', '요일별', extra || h('span.sub', { style: { marginLeft: 'auto', fontWeight: 400 } }, '진하게 쓴 돈 · 파랗게 예정')),
    h('div.week-days', cells),
    extra ? h('div.sub', { style: { marginTop: '8px' } }, '진하게 쓴 돈 · 파랗게 예정 · 날짜를 누르면 그날 내역') : null);
}

export function plansCard(s, w, wset, { title = '예정' } = {}) {
  const t = today();
  const plans = s.entries.filter((e) => e.status === 'planned' && inRange(e.date, w.start, w.end) && wset.has(e.categoryId))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return h('div.block',
    h('div.block-title', title, h('button.more', { onclick: () => openEntry({ date: w.start > t ? w.start : t }) }, '지출 기록 ›')),
    plans.length ? plans.map((e) => {
      const c = C.cat(s, e.categoryId);
      return h('div.row',
        h('button.circle', { onclick: () => completeSheet(e), 'aria-label': '완료' }),
        h('button.grow', { style: { textAlign: 'left' }, onclick: () => entrySheet(e) }, h('div.ellipsis', e.memo || c?.name), h('div.sub', `${short(e.date)} · ${c?.name || ''}`)),
        h('div', { style: { color: 'var(--c-main)', fontWeight: 600 } }, won(e.amount)));
    }) : h('div.sub', { style: { padding: '4px 0 8px' } }, '이 주에 예정된 지출이 없어요'));
}

// 내역 탭에서 이 주 내역 보기
export function showWeekHistory(app, w, catId = null) {
  historyUi.range = { start: w.start, end: w.end, label: `${short(w.start)}~${short(w.end)} 주간` };
  historyUi.tab = 'done';
  historyUi.cat = catId;
  app.go('history');
}

// ---------- 카테고리별 이번 주 (홈·주간 화면 공통) ----------
export function catWeekRows(s, m, w, app) {
  return C.weekCatShares(s, m, w).map((x) => h('button.row', { style: { width: '100%', textAlign: 'left' }, onclick: () => catMenu(x.cat, m, w, app) },
    catBadge(x.cat),
    h('div.grow',
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
        h('span', x.cat.name),
        h('span', h('span.sub', x.left < 0 ? '넘침 ' : '남음 '), h('b' + (x.left < 0 ? '.over-text' : ''), (x.left < 0 ? '+' : '') + wonMan(Math.abs(x.left))), h('span.sub', ` / ${wonMan(x.share)}`))),
      h('div', { style: { marginTop: '6px' } }, bar2(x.spent, x.planned, x.share, 6)),
      x.planned ? h('div.sub', { style: { marginTop: '3px', color: 'var(--c-main)' } }, `예정 ${won(x.planned)}`) : null)));
}

export function catMenu(c, m, w, app) {
  openSheet({
    title: c.name,
    render: (sh) => h('div.pick-list',
      h('button.pick-row', { onclick: () => { sh.close(); adjustSheet(c.id, m.key); } },
        h('div.pick-text', h('div', '예산 옮기기'), h('div.sub', '다른 카테고리와 예산을 주고받아요'))),
      h('button.pick-row', { onclick: () => { sh.close(); openEntry({ cat: c.id }); } },
        h('div.pick-text', h('div', '이 카테고리로 지출 기록'))),
      h('button.pick-row', { onclick: () => { sh.close(); showWeekHistory(app, w, c.id); } },
        h('div.pick-text', h('div', '이번 주 내역 보기')))),
  });
}
