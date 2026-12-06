// 월 정산 (2차에서 완성 예정: 정산·카테고리·결제수단 탭, 남은 예산 정리)
import { h, bar, dot } from '../ui.js';
import { won, monthLabel } from '../util.js';
import * as C from '../calc.js';

export function render(s) {
  const m = C.currentMonth(s);
  const out = [h('div.top', h('h1', '월 정산'))];
  if (!m) return [...out, h('div.block', h('div.empty-box', '예산을 짜면 정산을 볼 수 있어요'))];
  const st = C.monthStats(s, m);
  const init = m.initial?.alloc || m.alloc;
  out.push(h('div', { style: { padding: '0 20px 8px' } },
    h('div.sub', `${monthLabel(m.key)}에 쓴 돈`),
    h('div.big-num.u', won(st.total.spent) + '원'),
    h('div.sub', `처음 계획 ${won(Object.values(init).reduce((a, b) => a + (Number(b) || 0), 0))}원 · 중간에 바꾼 예산 ${m.adjustments.length}건`)));
  out.push(h('div.block',
    h('div.block-title', '묶음별'),
    C.groups(s).map((g) => {
      const x = st.byGroup[g.id];
      return h('div', { style: { padding: '8px 0' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' } },
          h('span', g.name), h('span.sub', `${won(x.spent)} / ${won(x.budget)}`)),
        bar(x.budget ? x.spent / x.budget : 0, { over: x.spent > x.budget, height: 8 }));
    })));
  const over = C.cats(s).filter((c) => st.by[c.id].spent > (Number(init[c.id]) || 0) && st.by[c.id].spent > 0);
  if (over.length) {
    out.push(h('div.block',
      h('div.block-title', '계획보다 더 쓴 곳'),
      over.map((c) => h('div.row', dot(c.color), h('div.grow', c.name),
        h('div.over-text', '+' + won(st.by[c.id].spent - (Number(init[c.id]) || 0)))))));
  }
  out.push(h('div.sub', { style: { padding: '8px 24px' } }, '카테고리·결제수단 비율과 남은 예산 정리는 다음 업데이트에서 열려요.'));
  return out;
}
