// 잔고: 기록한 대로 늘고 줄어드는 통장·카드·페이 금액
import { store } from '../store.js';
import { h, dot, bar, pushPage } from '../ui.js';
import { won, mdw, inRange, sum } from '../util.js';
import * as C from '../calc.js';
import { editAccount } from './settings.js';
import { chargeSheet, entrySheet } from './sheets.js';
import { openEntry } from './entry.js';
import { extraSheet } from './extra.js';

const signed = (n) => (n < 0 ? '−' : '') + won(Math.abs(n)) + '원';

export function render(s) {
  const b = C.balances(s);
  const pt = C.pointBalances(s);
  const isOd = (a) => a.type === 'bank' && Number(a.overdraftLimit) > 0;
  const banks = C.accs(s).filter((a) => (a.type === 'bank' || a.type === 'saving') && !isOd(a));
  const plainBanks = banks.filter((a) => a.type === 'bank');
  const savings = banks.filter((a) => a.type === 'saving');
  const label = (t, right) => h('div.section-label', { style: { display: 'flex' } }, h('span', { style: { flex: 1 } }, t), right ? h('span', { style: { color: 'var(--c-text)' } }, right) : null);
  const ods = C.accs(s).filter(isOd);
  const odTotal = sum(ods, (a) => b[a.id]);
  const pays = C.accs(s, 'pay');
  const cards = C.accs(s, 'credit');
  const total = sum(banks, (a) => b[a.id]);
  const payTotal = sum(pays, (a) => b[a.id]);
  const ptTotal = sum(pays, (a) => pt[a.id]);
  const cardTotal = sum(cards, (a) => b[a.id]);

  const bankRow = (a) => {
    const v = b[a.id];
    const limit = Number(a.overdraftLimit) || 0;
    return h('button.list-row', { onclick: () => editAccount(a.id), style: { flexWrap: 'wrap' } },
      dot(a.color || '#C9CFD6', 12),
      h('div.grow',
        h('div', a.name, a.isSalary ? h('span.tag', '월급') : null, a.check ? h('span.tag', '체크') : null, limit ? h('span.tag', '마이너스') : null),
        h('div.sub', limit ? `한도 ${won(limit)} · 쓸 수 있는 돈 ${won(v + limit)}` : [a.bank, a.memo].filter(Boolean).join(' · ') || C.accTypeLabel[a.type])),
      h('div' + (v < 0 ? '.over-text' : ''), { style: { fontWeight: 600 } }, signed(v)),
      limit && v < 0 ? h('div', { style: { width: '100%', paddingLeft: '24px', marginTop: '8px' } },
        bar(-v / limit, { color: 'var(--c-over)', height: 6 }),
        h('div.sub', { style: { marginTop: '4px' } }, `마이너스 ${won(-v)}원 쓰는 중 (${Math.round((-v / limit) * 100)}%)`)) : null);
  };

  return [
    h('div.top', h('h1', '잔고')),
    h('div.block.t-sum',
      h('div.sub', '통장에 있는 돈'), h('div.big-num.u' + (total < 0 ? '.over-text' : ''), signed(total)),
      ods.length ? h('div.sub', '마이너스 통장 ', h('span' + (odTotal < 0 ? '.over-text' : ''), signed(odTotal)),
        ` · 쓸 수 있는 돈 ${won(sum(ods, (a) => b[a.id] + Number(a.overdraftLimit)))}원`) : null,
      pays.length ? h('div.sub', `페이 머니 ${won(payTotal)}원 · 포인트 ${won(ptTotal)}`) : null,
      cards.length ? h('div.sub', `카드 결제할 돈 ${won(cardTotal)}원`) : null,
      h('button.btn.gray.wide', { style: { marginTop: '14px' }, onclick: () => extraSheet(C.currentMonth(s)?.key, { mode: 'move' }) }, '통장끼리 옮기기')),
    plainBanks.length ? [label('입출금', signed(sum(plainBanks, (a) => b[a.id]))), h('div.block.flat', plainBanks.map(bankRow))] : null,
    savings.length ? [label('저축·투자', signed(sum(savings, (a) => b[a.id]))), h('div.block.flat', savings.map(bankRow))] : null,
    banks.length ? null : h('div.block', h('div.empty-box', '설정에서 통장을 추가해 주세요')),
    ods.length ? [h('div.section-label', '마이너스 통장'), h('div.block.flat', ods.map(bankRow))] : null,
    pays.length ? [
      label('페이', `머니 ${won(payTotal)}원 · 포인트 ${won(ptTotal)}`),
      h('div.block.flat', pays.map((a) => h('div.list-row',
        dot(a.color || '#C9CFD6', 12),
        h('button.grow', { style: { textAlign: 'left' }, onclick: () => openPay(a.id) },
          h('div', a.name), h('div.sub', `머니 ${won(b[a.id])}원 · 포인트 ${won(pt[a.id])}`)),
        h('button.btn.soft.small', { onclick: () => chargeSheet(a.id) }, '충전'),
        h('button.chev', { onclick: () => openPay(a.id), style: { padding: '0 4px' } }, '›')))),
    ] : null,
    cards.length ? [label('신용카드 · 아직 안 낸 금액', won(cardTotal) + '원'), h('div.block.flat', cards.map((a) =>
      h('button.list-row', { onclick: () => editAccount(a.id) },
        dot(a.color || '#C9CFD6', 12),
        h('div.grow', h('div', a.name), h('div.sub', a.payDay ? `매달 ${a.payDay}일 결제` : '')),
        h('div', { style: { fontWeight: 600 } }, won(b[a.id]) + '원'))))] : null,
    h('div.sub', { style: { padding: '8px 24px' } }, '기록으로 계산한 금액이에요. 다르면 통장을 눌러 고쳐요.'),
  ];
}

// 페이 상세: 머니·포인트 잔액, 충전·페이백, 최근 내역
export function openPay(id) {
  return pushPage({
    title: '',
    live: true,
    render: (pg) => {
      const s = store.state;
      const a = C.acc(s, id);
      if (!a) return h('div.empty-box', '삭제된 페이예요');
      pg.setTitle(a.name);
      const b = C.balances(s)[id];
      const pt = C.pointBalances(s)[id];
      // 이 페이와 관련된 기록
      const rows = [];
      for (const e of s.entries) {
        if (e.status !== 'done') continue;
        if (e.kind === 'payback' && (e.toPts === id || e.toId === id)) rows.push({ date: e.date, label: e.memo || '페이백', sub: e.toPts ? '포인트 적립' : '머니 페이백', amt: e.amount, plus: true, e });
        else if (e.kind !== 'payback' && (e.payId === id || e.viaId === id || e.ptsFrom === id || e.pay2Id === id || e.pay2Via === id)) {
          const parts = [];
          if (e.viaId === id) parts.push(C.payLabel(s, e.payId));
          else if (e.payId === id && e.amount - (e.pts || 0) > 0) parts.push('머니 ' + won(e.amount - (e.pts || 0)));
          if (e.ptsFrom === id && e.pts) parts.push('포인트 ' + won(e.pts));
          if (e.pay2Id === id && e.pay2Amt) parts.push('머니 ' + won(e.pay2Amt));
          if (e.pay2Via === id) parts.push(C.payLabel(s, e.pay2Id) + ' ' + won(e.pay2Amt));
          rows.push({ date: e.date, label: e.memo || C.cat(s, e.categoryId)?.name || '지출', sub: parts.join(' + '), amt: e.amount, e });
        }
      }
      for (const l of s.ledger) {
        if (l.kind === 'transfer' && l.toId === id) rows.push({ date: l.date, label: '충전', sub: C.payLabel(s, l.fromId) + '에서', amt: l.amount, plus: true });
        else if (l.kind === 'transfer' && l.fromId === id) rows.push({ date: l.date, label: '보내기', sub: C.payLabel(s, l.toId) + '(으)로', amt: l.amount });
      }
      rows.sort((x, y) => (x.date < y.date ? 1 : -1));
      return [
        h('div.block.t-sum',
          h('div', { style: { display: 'flex', gap: '12px' } },
            h('div', { style: { flex: 1 } }, h('div.sub', '머니'), h('div.mid-num', won(b) + '원')),
            h('div', { style: { flex: 1 } }, h('div.sub', '포인트'), h('div.mid-num', won(pt) + 'P'))),
          a.chargeFromId ? h('div.sub', { style: { marginTop: '6px' } }, `${C.payLabel(s, a.chargeFromId)}에서 충전`) : null,
          h('div.btn-row', { style: { marginTop: '14px' } },
            h('button.btn.small', { onclick: () => chargeSheet(id) }, '충전'),
            h('button.btn.gray.small', { onclick: () => openEntry({ mode: 'back' }) }, '페이백 기록'),
            h('button.btn.gray.small', { onclick: () => editAccount(id) }, '설정'))),
        h('div.block.flat',
          rows.length ? rows.slice(0, 60).map((r) => h('button.entry-row', { onclick: () => r.e && entrySheet(r.e) },
            h('div.grow', h('div.ellipsis', r.label), h('div.sub', `${mdw(r.date)}${r.sub ? ' · ' + r.sub : ''}`)),
            h('div.amt-col' + (r.plus ? '.ok-text' : ''), (r.plus ? '+' : '−') + won(r.amt)))) : h('div.empty-box', '아직 기록이 없어요')),
      ];
    },
  });
}
void inRange;
