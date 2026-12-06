// 잔고: 기록한 대로 늘고 줄어드는 통장별 금액
import { h, dot } from '../ui.js';
import { won } from '../util.js';
import * as C from '../calc.js';
import { editAccount } from './settings.js';

export function render(s) {
  const b = C.balances(s);
  const banks = C.accs(s).filter((a) => a.type !== 'credit');
  const cards = C.accs(s, 'credit');
  const total = banks.reduce((x, a) => x + b[a.id], 0);
  const cardTotal = cards.reduce((x, a) => x + b[a.id], 0);
  const row = (a, label) => h('button.list-row', { onclick: () => editAccount(a.id) },
    dot(a.color || '#C9CFD6', 12),
    h('div.grow', h('div', a.name, a.isSalary ? h('span.tag', '월급') : null, a.check ? h('span.tag', '체크') : null), h('div.sub', [a.bank, a.memo].filter(Boolean).join(' · ') || C.accTypeLabel[a.type])),
    h('div', { style: { textAlign: 'right' } }, h('div', { style: { fontWeight: 600 } }, won(b[a.id]) + '원'), label ? h('div.sub', label) : null));
  return [
    h('div.top', h('h1', '잔고')),
    h('div', { style: { padding: '0 20px 8px' } },
      h('div.sub', '통장에 있는 돈'), h('div.big-num', won(total) + '원'),
      cards.length ? h('div.sub', `카드 결제할 돈 ${won(cardTotal)}원`) : null),
    banks.length ? h('div.block.flat', banks.map((a) => row(a))) : h('div.block', h('div.empty-box', '설정에서 통장을 추가해 주세요')),
    cards.length ? [h('div.section-label', '신용카드 · 아직 안 낸 금액'), h('div.block.flat', cards.map((a) => row(a, a.payDay ? `매달 ${a.payDay}일 결제` : '')))] : null,
    h('div.sub', { style: { padding: '8px 24px' } }, '기록한 지출·이체로 계산한 금액이에요. 실제와 다르면 통장을 눌러 지금 잔고를 고쳐 주세요.'),
  ];
}
