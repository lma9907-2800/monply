// 날짜·금액·공휴일 등 공통 도구

export const uid = () =>
  Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

export const won = (n) => (Math.round(n) || 0).toLocaleString('ko-KR');
export const wonK = (n) => {
  const v = Math.round((n || 0) / 1000);
  return v.toLocaleString('ko-KR');
};
// 만 원 단위: 220,000 → 22만, 245,000 → 24.5만, 0 → 0
export const wonMan = (n) => {
  const v = Math.round((n || 0) / 1000) / 10;
  if (!v) return '0';
  const t = Math.abs(v).toLocaleString('ko-KR', { maximumFractionDigits: 1 });
  return (v < 0 ? '−' : '') + t + '만';
};
export const signWon = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + won(Math.abs(n));

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- 날짜 (문자열 'YYYY-MM-DD'로 다룸) ----------
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => iso(new Date());
export const addDays = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const addMonths = (s, n) => {
  const d = parse(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return iso(d);
};
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const dow = (s) => parse(s).getDay();
export const ym = (s) => s.slice(0, 7);
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const md = (s) => {
  const d = parse(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};
export const mdw = (s) => `${md(s)} (${DOW[dow(s)]})`;
export const short = (s) => {
  const d = parse(s);
  return `${d.getMonth() + 1}.${d.getDate()}`;
};
export const monthLabel = (key) => `${Number(key.slice(5, 7))}월`;
export const dayOf = (y, m, day) => {
  // m: 1~12, 그 달에 없는 날이면 말일로
  const last = new Date(y, m, 0).getDate();
  return `${y}-${pad(m)}-${pad(Math.min(day, last))}`;
};
export const inRange = (s, a, b) => s >= a && s <= b;

// ---------- 공휴일 (매년 갱신 필요) ----------
// 2027년은 우주항공청 2027년 월력요항(2026-06-29) 기준
export const HOLIDAYS = new Set([
  // 2026
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-02',
  '2026-05-05', '2026-05-25', '2026-06-03', '2026-08-17', '2026-09-24',
  '2026-09-25', '2026-09-28', '2026-10-05', '2026-10-09', '2026-12-25',
  // 2027
  '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-03',
  '2027-05-05', '2027-05-13', '2027-07-19', '2027-08-16', '2027-09-14',
  '2027-09-15', '2027-09-16', '2027-10-04', '2027-10-11', '2027-12-27',
]);
export const HOLIDAY_LAST_YEAR = 2027;
export const isOff = (s) => {
  const w = dow(s);
  return w === 0 || w === 6 || HOLIDAYS.has(s);
};
// 주말·공휴일이면 다음 평일로
export const nextBizDay = (s) => {
  let d = s;
  for (let i = 0; i < 10 && isOff(d); i++) d = addDays(d, 1);
  return d;
};

// ---------- 주 (월요일 시작, 기간 경계에서 잘림) ----------
export const weekStartOf = (s) => {
  const w = dow(s);
  return addDays(s, w === 0 ? -6 : 1 - w);
};
export const weeksOf = (start, end) => {
  const out = [];
  let s = start;
  while (s <= end) {
    const sunday = addDays(weekStartOf(s), 6);
    const e = sunday < end ? sunday : end;
    out.push({ start: s, end: e, days: diffDays(s, e) + 1 });
    s = addDays(e, 1);
  }
  return out;
};
export const datesOf = (start, end) => {
  const out = [];
  for (let s = start; s <= end; s = addDays(s, 1)) out.push(s);
  return out;
};

// ---------- 색 ----------
export const darken = (hex, amt = 0.45) => {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.round(r * (1 - amt)); g = Math.round(g * (1 - amt)); b = Math.round(b * (1 - amt));
  return `rgb(${r},${g},${b})`;
};
export const tint = (hex, a = 0.25) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export const PALETTE = [
  '#E9C5A5', '#E3BFD1', '#C4BEE4', '#E6BCC7', '#BBD5AE',
  '#A7D2CB', '#AECBE0', '#E7D49D', '#A1B6CE', '#A9D1B9',
  '#D9C2AE', '#C9CFD6',
];
export const ICONS = ['🍚', '☕', '🛍️', '💞', '📚', '🚌', '🏠', '📱', '🧾', '💰', '📈', '🎁', '💊', '✂️', '🐾', '🎮', '✈️', '🧴', '🍺', '🎬'];

export const clone = (o) => JSON.parse(JSON.stringify(o));
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
