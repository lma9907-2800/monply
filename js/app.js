// 시작점: 데이터 불러오기, 하단 탭, 화면 그리기
import { store } from './store.js';
import { h, rerenderLivePages } from './ui.js';
import { ICON } from './icons.js';
import * as home from './screens/home.js';
import * as history from './screens/history.js';
import * as budget from './screens/budget.js';
import * as balance from './screens/balance.js';
import * as report from './screens/report.js';
import { startOnboarding } from './screens/onboarding.js';

const TABS = [
  { id: 'home', label: '홈', icon: 'home', mod: home },
  { id: 'history', label: '내역', icon: 'list', mod: history },
  { id: 'budget', label: '예산', icon: 'budget', mod: budget },
  { id: 'balance', label: '잔고', icon: 'wallet', mod: balance },
  { id: 'report', label: '월 정산', icon: 'report', mod: report },
];

export const app = {
  tab: 'home',
  view: null,
  go(tab) {
    if (this.tab === 'history' && tab !== 'history') history.ui.range = null;
    this.tab = tab;
    this.view.scrollTop = 0;
    this.render();
  },
  render() {
    const t = TABS.find((x) => x.id === this.tab);
    const st = this.view.scrollTop;
    this.view.replaceChildren(...[t.mod.render(store.state, this)].flat(Infinity).filter(Boolean));
    this.view.scrollTop = st;
    this.bar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
  },
};
window.monply = { app, store };

async function boot() {
  await store.load();
  const root = document.getElementById('app');
  app.view = h('main.tab-view');
  app.bar = h('nav.tabbar', TABS.map((t) =>
    h('button', { dataset: { tab: t.id }, onclick: () => app.go(t.id), html: ICON[t.icon] + `<span>${t.label}</span>` })));
  root.append(app.view, app.bar);
  store.on(() => { app.render(); rerenderLivePages(); });
  app.render();
  if (!store.state.settings.onboarded) startOnboarding(app);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // 날짜가 바뀌면 다시 그리기
  document.addEventListener('visibilitychange', () => { if (!document.hidden) app.render(); });
}
boot();
