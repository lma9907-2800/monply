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
import { openSettings } from './screens/settings.js';

const TABS = [
  { id: 'home', label: '홈', icon: 'home', mod: home },
  { id: 'history', label: '내역', icon: 'list', mod: history },
  { id: 'budget', label: '예산', icon: 'budget', mod: budget },
  { id: 'balance', label: '잔고', icon: 'wallet', mod: balance },
  { id: 'report', label: '월 정산', icon: 'report', mod: report },
];

export const APP_VERSION = '2026.12.08-26';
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
    // 모든 탭 상단에 설정 버튼
    const top = this.view.querySelector(':scope > .top');
    if (top && !top.querySelector('[aria-label="설정"]')) top.append(h('button.icon-btn', { onclick: () => openSettings(), html: ICON.gear, 'aria-label': '설정' }));
    this.view.scrollTop = st;
    this.bar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
  },
};
window.monply = { app, store, version: APP_VERSION };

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
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // 앱을 다시 열 때마다 새 버전 확인
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    // 새 버전이 설치되면 한 번 새로고침
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }
  // 날짜가 바뀌면 다시 그리기
  document.addEventListener('visibilitychange', () => { if (!document.hidden) app.render(); });
}
boot();
