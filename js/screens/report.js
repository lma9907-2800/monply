// 월 정산: 처음 계획 · 최종 예산 · 쓴 돈을 나란히, 중간에 바꾼 예산과 잔고 맞춤 차이는 따로
import { h, bar, bar2, dot, openSheet, pickSheet } from '../ui.js';
import { ICON } from '../icons.js';
import { won, wonMan, monthLabel, short, today, sum } from '../util.js';
import * as C from '../calc.js';

const ui = { key: null, init: false };

export function render(s, app) {
  const cur = C.currentMonth(s);
  if (!ui.key || !s.months[ui.key]) ui.key = cur?.key || null;
  const m = ui.key ? s.months[ui.key] : null;
  const out = [h('div.top',
    m ? h('button', {
      style: { fontSize: '22px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '2px', flex: 1, letterSpacing: '-0.5px' },
      onclick: () => pickSheet({
        title: '어느 달 정산을 볼까요', value: m.key,
        options: C.monthList(s).slice().reverse().map((x) => ({ value: x.key, label: `${x.key.slice(0, 4)}년 ${monthLabel(x.key)}`, sub: `${short(x.start)} ~ ${short(x.end)}` })),
        onPick: (v) => { ui.key = v; app.render(); },
      }),
    }, `${monthLabel(m.key)} 정산`, h('span', { style: { width: '22px', display: 'inline-grid', color: 'var(--c-text3)' }, html: ICON.down })) : h('h1', '월 정산'))];
  if (!m) return [...out, h('div.block', h('div.empty-box', '예산을 짜면 정산을 볼 수 있어요'))];

  const st = C.monthStats(s, m);
  const init = m.initial?.alloc || m.alloc;
  const adjs = m.adjustments || [];
  const rebs = adjs.filter((a) => a.kind === 'rebalance' && a.expected !== undefined);
  const reb = rebs.at(-1);
  const split = !!(reb && reb.rest && reb.spentAt);
  const showInit = ui.init && !split;
  // 비교 기준: 다시 짰으면 그 뒤 예산·쓴 돈, 아니면 지금 예산(또는 처음 계획)
  const after = (id) => {
    const x = st.by[id] || { budget: 0, spent: 0, left: 0 };
    if (!split) return { budget: showInit ? Number(init[id]) || 0 : x.budget, spent: x.spent };
    // 다시 짠 뒤 예산 = 지금 예산 − 다시 짤 때까지 쓴 돈 (그 뒤 추가 편성·옮기기도 반영)
    return { budget: x.budget - (Number(reb.spentAt[id]) || 0), spent: x.spent - (Number(reb.spentAt[id]) || 0) };
  };
  const afterTotal = sum(C.cats(s), (c) => after(c.id).budget);
  const afterSpent = sum(C.cats(s), (c) => after(c.id).spent);

  // 1. 요약
  out.push(h('div.block.t-sum',
    h('div.sub', `${monthLabel(m.key)}에 쓴 돈`),
    h('div.big-num.u', won(st.total.spent) + '원'),
    split
      ? h('div.sub', { style: { marginTop: '4px' } }, `다시 짠 뒤 예산 ${won(afterTotal)} · 쓴 돈 ${won(afterSpent)}`)
      : h('div.sub', { style: { marginTop: '4px' } }, `${showInit ? '처음 계획' : '예산'} ${won(afterTotal)} · 남은 예산 `,
        h('span' + (afterTotal - st.total.spent < 0 ? '.over-text' : ''), won(afterTotal - st.total.spent))),
    split ? null : h('div.seg', { style: { marginTop: '12px' } },
      h('button' + (!ui.init ? '.on' : ''), { onclick: () => { ui.init = false; app.render(); } }, '지금 예산과 비교'),
      h('button' + (ui.init ? '.on' : ''), { onclick: () => { ui.init = true; app.render(); } }, '처음 계획과 비교')),
    adjs.length ? h('button.row', { style: { width: '100%', marginTop: '8px', padding: '8px 0 0' }, onclick: () => adjSheet(s, m) },
      h('span.grow', { style: { textAlign: 'left' } }, `중간에 바꾼 예산 ${adjs.length}건`), h('span.chev', '›')) : null));

  // 2. 잔고 맞춤 차이
  if (rebs.length) {
    out.push(h('div.block',
      h('div.block-title', '잔고 맞춤 차이'),
      rebs.map((a) => {
        const gap = a.expected - a.total;
        return h('div', { style: { padding: '6px 0' } },
          h('div.sub', `${short(a.date)} 다시 짜기`),
          h('b' + (gap > 0 ? '.over-text' : '.ok-text'), gap > 0 ? `기록 안 된 돈 약 ${won(gap)}원` : gap < 0 ? `${won(-gap)}원 더 있었어요` : '딱 맞았어요'),
          h('div.sub', `계산 ${won(a.expected)} · 실제 ${won(a.total)}`));
      }),
      h('div.sub', { style: { marginTop: '6px' } }, '잔고가 계산보다 적으면 적지 않은 지출이 있었을 수 있어요.')));
  }

  // 3. 예산보다 더 쓴 곳
  const overs = C.cats(s).filter((c) => { const x = after(c.id); return x.spent > x.budget && x.spent > 0; });
  if (overs.length) {
    out.push(h('div.block',
      h('div.block-title', '예산보다 더 쓴 곳', h('span.sub', { style: { marginLeft: 'auto', fontWeight: 400 } }, split ? '다시 짠 뒤' : showInit ? '처음 계획 기준' : '')),
      overs.map((c) => { const x = after(c.id); return h('div.row', dot(c.color), h('div.grow', c.name),
        h('div.over-text', { style: { fontWeight: 600 } }, '+' + won(x.spent - x.budget))); })));
  }

  // 4. 카테고리별
  const table = (title, cols, rowFn, filter) => h('div.block', { style: { padding: '16px 16px 12px' } },
    h('div.block-title', { style: { paddingLeft: '4px' } }, title),
    C.groups(s).map((g) => {
      const list = C.catsOf(s, g.id).filter(filter);
      if (!list.length) return null;
      return h('table.table', { style: { marginBottom: '8px' } },
        h('thead', h('tr', [g.name, ...cols].map((x, i) => h('th', i === 0 ? { style: { color: 'var(--c-text2)', fontSize: '13px' } } : null, x)))),
        h('tbody', list.map(rowFn)));
    }),
    h('div.sub', { style: { textAlign: 'right' } }, '만 원 단위'));
  if (split) {
    out.push(table(`다시 짜기 전 · ~${short(reb.date)}`, ['쓴 돈'],
      (c) => h('tr', h('td.name', dot(c.color), c.name), h('td', { style: { fontWeight: 600 } }, wonMan(reb.spentAt[c.id] || 0))),
      (c) => Number(reb.spentAt[c.id]) > 0));
  }
  out.push(table(split ? `다시 짠 뒤 · ${short(reb.date)} 이후` : '카테고리별', ['예산', '쓴 돈'],
    (c) => {
      const x = after(c.id);
      return h('tr',
        h('td.name', dot(c.color), c.name),
        h('td', wonMan(x.budget)),
        h('td' + (x.spent > x.budget && x.spent > 0 ? '.over-text' : ''), { style: { fontWeight: 600 } }, wonMan(x.spent)));
    },
    (c) => { const x = after(c.id); return x.budget || x.spent; }));

  // 5. 예비비 쓴 곳 (예상 못 한 일에만 쓰는지 보기)
  const reserve = C.cats(s).filter((c) => c.name.includes('예비비'));
  const resUsed = s.entries.filter((e) => e.status === 'done' && reserve.some((c) => c.id === e.categoryId) && e.date >= m.start && e.date <= m.end)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (reserve.length) {
    const rb = sum(reserve, (c) => st.by[c.id]?.budget || 0);
    out.push(h('div.block',
      h('div.block-title', '예비비 쓴 곳', h('span.sub', { style: { marginLeft: 'auto', fontWeight: 400 } }, `${won(sum(resUsed, C.budgetAmount))} / ${won(rb)}`)),
      resUsed.length ? resUsed.map((e) => h('div.row', h('span.sub', { style: { width: '40px' } }, short(e.date)),
        h('div.grow.ellipsis', e.memo || '메모 없음'), h('b', won(C.budgetAmount(e)))))
        : h('div.sub', '이번 달은 예비비를 안 썼어요'),
      resUsed.length >= 3 ? h('div.sub', { style: { marginTop: '6px' } }, '자주 쓰는 항목은 다음 달에 카테고리로 만들어 보세요') : null));
  }

  // 6. 연속으로 넘친 카테고리 (처음 계획 기준)
  const months = C.monthList(s).filter((x) => x.start <= m.start && x.confirmed).reverse();
  const streaks = C.cats(s).map((c) => {
    let n = 0;
    for (const mm of months) {
      const plan = Number((mm.initial?.alloc || mm.alloc)[c.id]) || 0;
      const sp = C.monthStats(s, mm).by[c.id]?.spent || 0;
      if (sp > plan && sp > 0) n++; else break;
    }
    return { c, n };
  }).filter((x) => x.n >= 2);
  if (streaks.length) {
    out.push(h('div.block',
      h('div.block-title', '계속 넘치는 카테고리'),
      streaks.map(({ c, n }) => h('div.row', dot(c.color), h('div.grow', c.name), h('b.over-text', `${n}달 연속`))),
      h('div.sub', { style: { marginTop: '6px' } }, '다음 달 예산을 조금 올리고 다른 곳을 줄여 보세요')));
  }

  // 7. 주간: 요약 · 주×카테고리 표 · 카테고리별 주 평균
  const wcats = C.weeklyCats(s);
  if (wcats.length) {
    const weeks = C.weekInfo(s, m);
    const t = today();
    const started = weeks.filter((w) => w.start <= t);
    const ended = weeks.filter((w) => w.end < t && !(split && w.end < reb.from));
    const kept = ended.filter((w) => w.spent <= w.limit).length;
    const overSum = sum(ended, (w) => Math.max(0, w.spent - w.limit));
    const shares = weeks.map((w) => C.weekCatShares(s, m, w));
    const cell = (v, over, before) => h('td', { style: { fontSize: '13px', padding: '10px 2px', color: over ? 'var(--c-over-text)' : before ? 'var(--c-text3)' : null, fontWeight: over ? 700 : 400 } }, v ? wonMan(v).replace('만', '') : '·');
    out.push(h('div.block', { style: { padding: '16px 14px 12px' } },
      h('div.block-title', { style: { paddingLeft: '4px' } }, '주간'),
      ended.length ? h('div', { style: { padding: '0 4px 10px' } },
        h('b', `${ended.length}주 중 ${kept}주 지켰어요`),
        overSum ? h('span.sub', ` · 넘친 금액 ${won(overSum)}`) : null) : h('div.sub', { style: { padding: '0 4px 10px' } }, '아직 끝난 주가 없어요'),
      h('table.table',
        h('thead', h('tr', h('th', ''), weeks.map((w, i) => h('th', { style: { textAlign: 'right', padding: '8px 2px' } }, `${i + 1}주${split && w.end < reb.from ? '*' : ''}`)))),
        h('tbody',
          wcats.map((c, ci) => h('tr',
            h('td.name', { style: { fontSize: '13px' } }, dot(c.color), c.name),
            weeks.map((w, wi) => {
              const x = shares[wi][ci];
              const before = split && w.end < reb.from;
              return cell(x.spent, !before && w.start <= t && x.spent > x.share, before);
            }))),
          h('tr.total',
            h('td', { style: { fontSize: '13px' } }, '합계 / 예산'),
            weeks.map((w) => {
              const before = split && w.end < reb.from;
              return h('td', { style: { fontSize: '12px', padding: '12px 2px', color: !before && w.spent > w.limit ? 'var(--c-over-text)' : null } },
                `${wonMan(w.spent).replace('만', '')}${before ? '' : '/' + wonMan(w.limit).replace('만', '')}`);
            })))),
      h('div.sub', { style: { textAlign: 'right', marginTop: '4px' } }, `만 원 단위 · 빨간 글씨는 그 주 몫보다 더 씀${split ? ' · *다시 짜기 전' : ''}`),
      started.length ? [
        h('div.block-title', { style: { margin: '18px 0 6px', paddingLeft: '4px' } }, '카테고리별 주 평균', h('span.sub', { style: { marginLeft: 'auto', fontWeight: 400 } }, ended.length ? `끝난 ${ended.length}주 기준` : '이번 주 기준')),
        wcats.map((c, ci) => {
          const base = ended.length ? ended : started;
          const sp = sum(base, (w) => shares[weeks.indexOf(w)][ci].spent) / base.length;
          const sh = sum(base, (w) => shares[weeks.indexOf(w)][ci].share) / base.length;
          const ratio = sh ? sp / sh : 0;
          const verdict = ratio > 1.05 ? ['조금 넘쳐요', '.over-text'] : ratio < 0.85 ? ['여유 있어요', '.ok-text'] : ['딱 맞아요', ''];
          return h('div.row', { style: { padding: '8px 4px' } }, dot(c.color),
            h('div.grow', c.name, h('div.sub', `쓴 돈 ${won(Math.round(sp / 100) * 100)} · 몫 ${won(Math.round(sh / 100) * 100)}`)),
            h('span' + verdict[1], { style: { fontWeight: 600 } }, verdict[0]));
        }),
      ] : null));
  }
  return out;
}

// 중간에 바꾼 예산 목록
function adjSheet(s, m) {
  const name = (id) => C.cat(s, id)?.name || '?';
  openSheet({
    title: '중간에 바꾼 예산',
    tall: true,
    render: () => (m.adjustments || []).slice().reverse().map((a) => {
      let title, body = null;
      if (a.kind === 'rebalance' || a.kind === 'replan') {
        const bt = sum(Object.values(a.before || {})), at = sum(Object.values(a.after || {}));
        title = `${a.kind === 'rebalance' ? '잔고로 다시 짜기' : '예산 다시 짜기'} · ${won(bt)} → ${won(at)}`;
        const ids = [...new Set([...Object.keys(a.before || {}), ...Object.keys(a.after || {})])]
          .filter((id) => (Number(a.before?.[id]) || 0) !== (Number(a.after?.[id]) || 0));
        body = ids.map((id) => h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '14px', padding: '2px 0' } },
          h('span', name(id)), h('span.sub', `${won(a.before?.[id] || 0)} → `, h('b', { style: { color: 'var(--c-text)' } }, won(a.after?.[id] || 0)))));
      } else if (a.kind === 'extra') {
        title = `추가 편성 · +${won(a.amount)}${a.fromId ? ` (${C.payLabel(s, a.fromId)})` : a.source === 'new' ? ' (새로 들어온 돈)' : ''}`;
        body = Object.entries(a.cats || {}).filter(([, v]) => v).map(([id, v]) => h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '14px', padding: '2px 0' } },
          h('span', name(id)), h('b', '+' + won(v))));
      } else if (a.kind === 'move') {
        title = `통장끼리 옮기기 · ${C.payLabel(s, a.fromAcc)} → ${C.payLabel(s, a.toAcc)} ${won(a.amount)}`;
      } else if (a.kind === 'week') {
        title = `주간 예산 바꾸기 · ${short(a.week)} 주 ${a.amount > 0 ? '+' : '−'}${won(Math.abs(a.amount))}`;
      } else {
        title = `${name(a.fromId)} → ${name(a.toId)} ${won(a.amount)}`;
        if (a.memo) body = h('div.sub', `이유: ${a.memo}`);
      }
      return h('div', { style: { padding: '12px 0' } },
        h('div.sub', short(a.date)), h('div', { style: { fontWeight: 600, margin: '2px 0 4px' } }, title), body);
    }),
  });
}
void bar;
