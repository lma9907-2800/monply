# monply.

돈에도 계획이 필요하니까. (Money + Plan + My)

아이폰 홈 화면에 설치해서 쓰는 개인 생활비 관리 앱(PWA)이에요. 서버가 없고, 기록은 내 폰 안에만 저장돼요.

## 설치
1. 아이폰 Safari에서 GitHub Pages 주소를 열어요.
2. 공유 버튼 → "홈 화면에 추가"를 눌러요.

## 백업
설정 → 기간·백업 → 백업하기 → "파일에 저장" → iCloud Drive "가계부 백업" 폴더.
앱을 지우면 기록도 지워지니 2주에 한 번은 백업해 주세요.

## 구조
- `index.html`, `manifest.webmanifest`, `sw.js` — 앱 껍데기, 오프라인 저장
- `css/tokens.css` — 색·크기 (여기만 바꾸면 전체 색이 바뀜)
- `js/` — 저장(IndexedDB), 계산, 공통 UI, 화면별 코드(`js/screens/`)
- `js/util.js` — 공휴일 목록 (매년 갱신 필요, 지금은 2027년까지)
