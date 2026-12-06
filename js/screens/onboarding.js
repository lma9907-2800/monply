// 처음 실행: 통장/카드 → 카테고리 → 자동이체 → 이번 달 예산 짜기(→ 주간 배분)
import { store, suggestedCategories, readBackupFile } from '../store.js';
import { h, pushPage, notice, confirmDialog } from '../ui.js';
import * as C from '../calc.js';
import { renderAccounts, renderCategories, renderAutos } from './settings.js';
import { openWizard } from './wizard.js';

const STEPS = [
  { title: '통장·카드 등록', desc: '돈이 들어오고 나가는 통장과 카드를 모두 추가해요. 지금 잔고도 같이 적어요.', render: renderAccounts },
  { title: '카테고리', desc: '자주 쓰는 걸로 미리 넣어 뒀어요. 고치거나 지우고, ≡ 를 끌어 순서를 바꿔요.', render: renderCategories },
  { title: '자동이체', desc: '매달 정해진 날 나가는 돈을 적어요. 관리비·통신비·적금 같은 것들이요.', render: renderAutos },
  { title: '이번 달 예산 짜기', desc: '이제 월급으로 이번 달 계획을 세워요. 5단계 마지막에 주간 배분까지 해요.' },
];

export function startOnboarding(app) {
  const ui = { step: s().settings.onboardStep ?? -1 };
  function s() { return store.state; }
  const setStep = (n) => {
    ui.step = n;
    store.commit((st) => { st.settings.onboardStep = n; });
    page.body.scrollTop = 0;
  };
  const finish = () => {
    store.commit((st) => { st.settings.onboarded = true; });
    page.close();
    app.go('home');
  };
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', style: { display: 'none' },
    onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const data = await readBackupFile(f);
        data.settings.onboarded = true;
        store.replace(data);
        page.close();
        notice('백업에서 불러왔어요');
      } catch (err) { notice(err.message || '파일을 읽지 못했어요'); }
    },
  });

  const page = pushPage({
    title: '',
    cls: 'white',
    live: true,
    back: null,
    render: () => {
      if (ui.step < 0) {
        return [
          h('div.hello',
            h('img', { src: 'icons/logo.svg', alt: '' }),
            h('h1', 'monply.'),
            h('p', '돈에도 계획이 필요하니까.'),
            h('p', { style: { marginTop: '28px', fontSize: '15px' } }, '통장과 카테고리를 등록하고, 이번 달 예산을 같이 짜 볼게요. 5분쯤 걸려요.')),
          h('div.bottom-cta',
            h('button.btn.wide', { onclick: () => setStep(0) }, '시작하기'),
            h('button.text-btn.gray', { style: { display: 'block', margin: '10px auto 0' }, onclick: () => fileInput.click() }, '백업 파일로 불러오기'),
            fileInput),
        ];
      }
      const st = STEPS[ui.step];
      const nav = h('div', { style: { display: 'flex', alignItems: 'center', padding: '0 12px' } },
        h('button.page-back', { onclick: () => setStep(ui.step - 1) }, '‹'),
        h('div.steps', { style: { flex: 1, padding: '0 8px' } }, STEPS.map((_, i) => h('span' + (i <= ui.step ? '.on' : '')))),
        h('span.sub', { style: { width: '40px', textAlign: 'right' } }, `${ui.step + 1}/${STEPS.length}`));
      const head = h('div', { style: { padding: '8px 24px 0' } }, h('div.wiz-title', st.title), h('div.wiz-desc', { style: { marginBottom: '4px' } }, st.desc));
      if (ui.step === 3) {
        return [nav, head,
          h('div', { style: { flex: 1 } }),
          h('div.bottom-cta',
            h('button.btn.wide', { onclick: () => openWizard({ onFinish: finish }) }, '예산 짜기 시작'),
            h('button.text-btn.gray', { style: { display: 'block', margin: '10px auto 0' }, onclick: finish }, '나중에 할게요'))];
      }
      return [nav, head,
        h('div', { style: { background: 'var(--c-bg)', flex: 1, paddingBottom: '12px' } }, st.render()),
        h('div.bottom-cta', { style: { background: 'var(--c-bg)' } }, h('button.btn.wide', {
          onclick: async () => {
            if (ui.step === 0 && !C.accs(s(), 'bank').length) return notice('입출금 통장을 하나 이상 추가해 주세요');
            if (ui.step === 1 && !C.cats(s()).length) return notice('카테고리를 하나 이상 만들어 주세요');
            if (ui.step === 0 && !s().categories.length) {
              store.commit((x) => { x.categories = suggestedCategories(x); });
            }
            if (ui.step === 2 && !s().autos.length) {
              const ok = await confirmDialog({ title: '자동이체 없이 넘어갈까요?', body: '나중에 설정에서 추가할 수 있어요.', ok: '넘어가기' });
              if (!ok) return;
            }
            setStep(ui.step + 1);
          },
        }, '다음')),
      ];
    },
  });
}
