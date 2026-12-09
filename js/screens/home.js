// 홈
import { store, exportBackup } from '../store.js';
import { h, bar, bar2, dot, catBadge, pickSheet, notice } from '../ui.js';
import { ICON } from '../icons.js';
import { won, today, short, diffDays, monthLabel, addDays, md, inRange, sum } from '../util.js';
import * as C from '../calc.js';
import { confirmCard, completeSheet, settlesSheet } from './sheets.js';
import { openEntry } from './entry.js';
import { openSettings } from './settings.js';
import { openWizard } from './wizard.js';
import { showBudget } from './budget.js';
import { weekSummary, daysCard, plansCard, showWeekHistory, catWeekRows } from './weekly.js';

let showAllConfirm = false;
const homeUi = { monthOpen: false, catOpen: false, wcatOpen: true };

export function render(s, app) {
  const t = today();
  const m = C.currentMonth(s);
  const out = [];

  out.push(h('div.top',
    h('img.logo', { src: 'icons/logo.svg', alt: '' }),
    h('h1', 'monply.'),
    h('button.icon-btn', { onclick: () => openSettings(), html: ICON.gear, 'aria-label': '설정' })));

  // 확인할 항목 (맨 위)
  const items = C.confirmItems(s, t);
  if (items.length) {
    const shown = showAllConfirm ? items : items.slice(0, 2);
    if (items.length > 1) out.push(h('div.section-label', `확인할 항목 ${items.length}건`));
    shown.forEach((it) => out.push(confirmCard(s, it)));
    if (items.length > 2) {
      out.push(h('button.text-btn.gray', {
        style: { display: 'block', margin: '0 auto' },
        onclick: () => { showAllConfirm = !showAllConfirm; app.render(); },
      }, showAllConfirm ? '접기' : `${items.length - 2}건 더 보기`));
    }
  }

  // 받을 정산
  const settles = C.pendingSettles(s);
  if (settles.length) {
    out.push(h('button.banner', { style: { width: 'calc(100% - 32px)', textAlign: 'left' }, onclick: () => settlesSheet() },
      h('span', '🤝'),
      h('span', { style: { flex: 1 } }, `받을 정산 ${settles.length}건 · `, h('b', won(sum(settles, C.settleLeft)) + '원')),
      h('span.chev', '›')));
  }

  // 백업 알림
  const last = s.settings.lastBackup;
  const days = last ? diffDays(last.slice(0, 10), t) : null;
  if (s.entries.length >= 3 && (days === null || days >= 14)) {
    out.push(h('div.banner',
      h('span', '💾'),
      h('span', { style: { flex: 1 } }, days === null ? '아직 백업한 적이 없어요' : `마지막 백업이 ${days}일 전이에요`),
      h('button.text-btn', { onclick: () => exportBackup().then((ok) => ok && notice('백업 파일을 만들었어요')) }, '백업')));
  }

  if (!m) {
    out.push(h('button.next-card', { onclick: () => openWizard() },
      h('div', { style: { flex: 1 } }, h('div', { style: { fontWeight: 700 } }, '이번 달 예산 짜기'), h('div.sub', '월급과 이월금으로 이번 달 계획을 세워요')),
      h('span', '›')));
    out.push(h('div.empty-box', '예산을 짜면 여기에 남은 예산이 보여요'));
    return out;
  }

  // 다음 달 예산 (끝나기 3일 전부터)
  const next = C.nextMonthOf(s, m);
  if (diffDays(t, m.end) <= 3 && !(next && next.confirmed)) {
    const p = next || C.newPeriod(s, m);
    out.push(h('button.next-card', { onclick: () => openWizard({ after: m }) },
      h('div', { style: { flex: 1 } },
        h('div', { style: { fontWeight: 700 } }, `${monthLabel(C.keyOfPeriod(p))} 예산 짜기`),
        h('div.sub', `${short(p.start)} ~ ${short(p.end)} · ${m.end === t ? '오늘' : diffDays(t, m.end) + '일 뒤'} 이번 기간이 끝나요`)),
      h('span', '›')));
  }
  if (!m.confirmed) {
    out.push(h('button.next-card', { onclick: () => openWizard({ key: m.key }) },
      h('div', { style: { flex: 1 } }, h('div', { style: { fontWeight: 700 } }, `${monthLabel(m.key)} 예산 마저 짜기`), h('div.sub', '아직 확정하지 않았어요')),
      h('span', '›')));
  }

  // 지난주 정리 (매번 물어보기)
  const weeks = C.weekInfo(s, m);
  const lastWeek = weeks.filter((w) => w.end < t).pop();
  const nextWeeks = weeks.filter((w) => w.start > (lastWeek?.end || '0'));
  if (lastWeek && !m.weekHandled?.[lastWeek.start] && lastWeek.limit && lastWeek.left !== 0 && nextWeeks.length) {
    const diff = lastWeek.left;
    out.push(h('div.confirm-card',
      h('div.q', diff > 0 ? `지난주 ${won(diff)}원 남았어요` : `지난주 ${won(-diff)}원 더 썼어요`),
      h('div.sub', diff > 0 ? '남은 돈을 어떻게 할까요?' : '넘친 만큼 남은 주에서 줄일게요. 잔고도 한번 확인해 보세요'),
      h('div.btn-row', { style: { marginTop: '12px' } },
        h('button.btn.gray.small', { onclick: () => handleWeek(m, lastWeek, nextWeeks, 'next') }, diff > 0 ? '다음 주로 넘김' : '다음 주에서 빼기'),
        h('button.btn.small', { onclick: () => handleWeek(m, lastWeek, nextWeeks, 'spread') }, '남은 주에 골고루'))));
  }

  // 이번 주 예산 (주간 화면과 같은 카드) + 이 달 남은 예산(접기) + 지출 기록
  const st = C.monthStats(s, m);
  const wkIdx = weeks.findIndex((w) => inRange(t, w.start, w.end));
  const wk = weeks[wkIdx];
  const wset = new Set(C.weeklyCats(s).map((c) => c.id));
  const monthRow = h('div', { style: { marginTop: '14px' } },
    h('button.row', { style: { width: '100%', padding: '4px 0' }, onclick: () => { homeUi.monthOpen = !homeUi.monthOpen; app.render(); } },
      h('div.grow', { style: { textAlign: 'left' } }, h('span.sub', `${monthLabel(m.key)} 남은 예산`),
        homeUi.monthOpen ? null : h('span' + (st.total.left < 0 ? '.over-text' : ''), { style: { fontWeight: 600, marginLeft: '8px' } }, won(st.total.left) + '원')),
      h('span', { style: { width: '20px', display: 'inline-grid', color: 'var(--c-text3)', transform: homeUi.monthOpen ? 'rotate(180deg)' : '' }, html: ICON.down })),
    homeUi.monthOpen ? h('div', { style: { padding: '2px 0 4px' } },
      h('div.mid-num' + (st.total.left < 0 ? '.over-text' : ''), won(st.total.left) + '원'),
      h('div.sub', `예산 ${won(st.total.budget)} · 쓴 돈 ${won(st.total.spent)} · 예정 ${won(st.total.planned)} · ${diffDays(t, m.end) + 1}일 남음`),
      h('button.text-btn', { style: { fontSize: '13px', padding: '6px 0 0' }, onclick: () => showBudget(app, 'month') }, '월간 예산 보기 ›')) : null);
  out.push(h('div.block.t-sum',
    wk && wset.size ? [
      h('div', { style: { display: 'flex' } },
        h('div', { style: { flex: 1 } }, h('span.sum-label', '이번 주 남은 예산'), h('span.sub', `  ${short(wk.start)}~${short(wk.end)}`)),
        h('button.text-btn', { style: { fontSize: '13px', padding: 0 }, onclick: () => showBudget(app, 'week') }, '주간 예산 ›')),
      weekSummary(s, m, wk, wkIdx, { label: null }),
    ] : h('div.sub', '주간 관리 카테고리를 정하면 이번 주 예산이 여기에 보여요'),
    monthRow,
    h('button.btn.wide', { style: { marginTop: '14px' }, onclick: () => openEntry() }, '지출 기록')));

  if (wk && wset.size) {
    out.push(h('div.block',
      h('button.row', { style: { width: '100%', padding: '0 0 4px' }, onclick: () => { homeUi.wcatOpen = !homeUi.wcatOpen; app.render(); } },
        h('div.grow', { style: { textAlign: 'left', fontWeight: 700, fontSize: '17px' } }, '카테고리별 이번 주'),
        h('span', { style: { width: '20px', display: 'inline-grid', color: 'var(--c-text3)', transform: homeUi.wcatOpen ? 'rotate(180deg)' : '' }, html: ICON.down })),
      homeUi.wcatOpen ? catWeekRows(s, m, wk, app) : null));
    out.push(daysCard(s, wk, wset, { extra: h('button.more', { onclick: () => showWeekHistory(app, wk) }, '쓴 내역 보기 ›') }));
    out.push(plansCard(s, wk, wset, { title: '이번 주 예정' }));
  }

  // 카테고리별 남은 예산 (월간 계획이라 접어 둠)
  const rows = C.cats(s).filter((c) => (st.by[c.id]?.budget || st.by[c.id]?.spent));
  if (rows.length) {
    out.push(h('div.block', { style: { paddingTop: homeUi.catOpen ? '20px' : '6px', paddingBottom: homeUi.catOpen ? '20px' : '6px' } },
      h('button.row', { style: { width: '100%' }, onclick: () => { homeUi.catOpen = !homeUi.catOpen; app.render(); } },
        h('div.grow', { style: { textAlign: 'left', fontWeight: 700, fontSize: '17px' } }, '카테고리별 남은 예산'),
        h('span', { style: { width: '20px', display: 'inline-grid', color: 'var(--c-text3)', transform: homeUi.catOpen ? 'rotate(180deg)' : '' }, html: ICON.down })),
      homeUi.catOpen ? rows.map((c) => {
        const x = st.by[c.id];
        return h('div.row',
          catBadge(c),
          h('div.grow',
            h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
              h('span', c.name), h('span' + (x.left < 0 ? '.over-text' : ''), { style: { fontWeight: 600 } }, won(x.left))),
            h('div', { style: { marginTop: '6px' } }, bar(x.budget ? (x.spent + x.planned) / x.budget : x.spent ? 1 : 0, { color: c.color, over: x.left < 0, height: 6 }))));
      }) : null));
  }

  // 다가오는 자동이체
  const upcoming = s.entries.filter((e) => e.status === 'planned' && e.autoId && e.date > t && e.date <= m.end)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (upcoming.length) {
    out.push(h('div.block',
      h('div.block-title', '다가오는 자동이체'),
      upcoming.slice(0, 6).map((e) => h('div.row',
        h('div.sub', { style: { width: '44px' } }, short(e.date)),
        h('div.grow.ellipsis', e.memo || C.cat(s, e.categoryId)?.name),
        h('div.r', won(e.amount))))));
  }

  // 카드 실적
  const cards = C.accs(s, 'credit').filter((c) => Number(c.perfTarget) > 0);
  if (cards.length) {
    out.push(h('div.block',
      h('div.block-title', '카드 실적'),
      cards.map((card) => {
        const p = C.cardNow(card, t);
        const used = p ? C.cardUsageAll(s, card, p, p.payYm) : 0;
        const target = Number(card.perfTarget);
        return h('div', { style: { padding: '6px 0' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' } },
            h('span', dot(card.color || '#C9CFD6', 10), ' ', card.name),
            h('span.sub', used >= target ? '달성' : `${won(target - used)}원 남음`)),
          bar(used / target, { color: card.color || 'var(--c-sub)', height: 8 }),
          p ? h('div.sub', { style: { marginTop: '4px' } }, `${short(p.start)}~${short(p.end)} · ${won(used)} / ${won(target)}`) : null);
      })));
  }

  return out;
}

export function handleWeek(m, w, nextWeeks, mode) {
  const diff = w.left;
  store.commit((st) => {
    const mm = st.months[m.key];
    const lim = { ...C.weekInfo(st, mm).reduce((o, x) => ((o[x.start] = x.limit), o), {}) };
    lim[w.start] -= diff;
    if (mode === 'next') lim[nextWeeks[0].start] += diff;
    else {
      const each = Math.floor(diff / nextWeeks.length / 10) * 10;
      nextWeeks.forEach((x, i) => (lim[x.start] += i === nextWeeks.length - 1 ? diff - each * (nextWeeks.length - 1) : each));
    }
    mm.weekLimits = lim;
    mm.weekHandled = { ...(mm.weekHandled || {}), [w.start]: true };
  }, { undo: true });
  notice(mode === 'next' ? '다음 주 예산에 반영했어요' : '남은 주에 나눴어요', { undo: () => store.undo() });
}
void pickSheet; void addDays; void md;
