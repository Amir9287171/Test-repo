/**
 * @filename B2_5Don30+CVol2-4+Bk10+Ema50-200_LadFib_BufOn.js
 * @description خرید روی شکست دونچین 30 با «حجم تجمعی»: اولین کندل بسته‌شده‌ای که حداقل 1.0 برابر ATR14 بالاتر از سقف 30 کندل قبل می‌بندد، وقتی مجموع حجم همین کندل و کندل قبلش ≥ ۴ برابر میانگین ۲۰ کندل است (حجم انفجاری روی دو کندل، نه فقط یکی) و EMA50 > EMA200. حد ضرر اولیه 2.5٪.
 * فقط BUY — حد ضرر ثابت اولیه 2.5٪ + حد ضرر پلکانی فیبوناچی تعدیل‌شده (LadFib)، بدون حد سود.
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 * فرضیه: شکستی که حجمش روی چند کندل پیاپی انباشته می‌شود از شکست با یک کندل پرحجم پایدارتر است و معاملات بیشتری در ماه‌های بیشتری می‌دهد. استراتژی جدید (نه نسخه‌ی بهبودیافته‌ی قبلی).
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 2.5; // درصد حد ضرر ثابت اولیه
const DIR = 1;                 // فقط BUY
const DON_N = 30;
const BK = 1.0;               // حداقل فاصله‌ی بسته‌شدن از سقف قبلی بر حسب ATR14
const CV_K = 2;                // حجم تجمعی ۲ کندل ≥ CV_K × ۲ × SMA20 (یعنی ≥ ۴ برابر)

// مجموعه‌ی پلکانی «فیبوناچی تعدیل‌شده» (LadFib) — طبق بخش ۶.۲.۰ راهنما
const LADFIB = [
  { movePercent: 0.4, stopLossPercent: 0.2 },
  { movePercent: 2.4, stopLossPercent: 1.9 },
  { movePercent: 4.2, stopLossPercent: 3.5 },
  { movePercent: 6.1, stopLossPercent: 5.0 },
  { movePercent: 8.0, stopLossPercent: 6.6 },
  { movePercent: 9.9, stopLossPercent: 8.2 },
  { movePercent: 11.8, stopLossPercent: 9.9 },
  { movePercent: 13.7, stopLossPercent: 11.6 },
  { movePercent: 15.6, stopLossPercent: 13.4 },
  { movePercent: 17.6, stopLossPercent: 15.3 },
  { movePercent: 19.6, stopLossPercent: 17.2 },
  { movePercent: 21.6, stopLossPercent: 19.1 },
  { movePercent: 23.7, stopLossPercent: 21.1 },
  { movePercent: 25.8, stopLossPercent: 23.1 },
  { movePercent: 27.9, stopLossPercent: 25.1 },
  { movePercent: 30.0, stopLossPercent: 27.2 },
  { movePercent: 32.2, stopLossPercent: 29.3 },
  { movePercent: 34.4, stopLossPercent: 31.4 },
  { movePercent: 36.6, stopLossPercent: 33.5 },
  { movePercent: 38.8, stopLossPercent: 35.6 },
  { movePercent: 41.0, stopLossPercent: 37.7 },
  { movePercent: 43.3, stopLossPercent: 39.8 },
  { movePercent: 45.6, stopLossPercent: 41.9 },
  { movePercent: 47.9, stopLossPercent: 44.1 },
  { movePercent: 50.2, stopLossPercent: 46.2 }
];

function H(d, i) { return DIR > 0 ? d[i].high : -d[i].low; }    // «سقف» در فضای آینه‌ای
function L(d, i) { return DIR > 0 ? d[i].low : -d[i].high; }    // «کف» در فضای آینه‌ای
function C(d, i) { return DIR * d[i].close; }
function O(d, i) { return DIR * d[i].open; }
function __ts(c) { const t = c.timestamp; return t instanceof Date ? t.getTime() : new Date(t).getTime(); }

function __newState(ref) {
  return { ref: ref, n: 0, e50: [], e200: [], atr: [], vsma: [], adx: [], tenk: [], kij: [], midB: [],
           sTR: 0, atrv: 0, sTRs: 0, sP: 0, sM: 0, dxSum: 0, adxv: NaN,
           e20: [], pk: undefined, curMax: -Infinity, prevMax: undefined, broke: false, ev: -1 };
}
function __getState(data, index) {
  const key = '__strat_B2_5Don30_CVol2_4_Bk10_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  // ریست state فقط وقتی دیتاست عوض شده (فایل/نماد جدید) — طبق بخش ۳.۳ راهنما
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}
function __maxH(d, a, b) { let m = -Infinity; for (let j = a; j <= b; j++) { const h = H(d, j); if (h > m) m = h; } return m; }
function __mid(d, i, len) {
  let hi = -Infinity, lo = Infinity;
  for (let j = i - len + 1; j <= i; j++) { if (H(d, j) > hi) hi = H(d, j); if (L(d, j) < lo) lo = L(d, j); }
  return (hi + lo) / 2;
}

// اندیکاتورها را برای کندل‌های 0..upto (کاملاً بسته‌شده) افزایشی می‌سازد؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  const d = data;
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.e50[i] = c; st.e200[i] = c; st.atr[i] = NaN; st.vsma[i] = NaN; st.adx[i] = NaN; st.tenk[i] = NaN; st.kij[i] = NaN; st.midB[i] = NaN; st.e20[i] = c; continue; }
    st.e50[i]  = st.e50[i - 1]  + (2 / 51)  * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    st.atr[i] = (i === 1 || !isFinite(st.atr[i - 1])) ? tr : st.atr[i - 1] + (tr - st.atr[i - 1]) / 14;   // ATR14 (آلفای 1/14)
    if (i >= 19) { let v = 0; for (let j = i - 19; j <= i; j++) v += data[j].volume; st.vsma[i] = v / 20; }
    else st.vsma[i] = NaN;
    
    st.e20[i] = st.e20[i - 1] + (2 / 21) * (c - st.e20[i - 1]);
    
    
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

function __signal(data, st, p) {
  const d = data;
  if (p < DON_N + 3) return false;
  let hh = -Infinity, hhPrev = -Infinity;
  for (let j = p - DON_N; j <= p - 1; j++) if (data[j].high > hh) hh = data[j].high;
  for (let j = p - 1 - DON_N; j <= p - 2; j++) if (data[j].high > hhPrev) hhPrev = data[j].high;
  if (!(data[p].close > hh && data[p - 1].close <= hhPrev)) return false;                  // اولین کندل شکست سقف N کندل قبل
  if (!(data[p].close - hh >= BK * st.atr[p])) return false;                               // قدرت شکست ≥ BK برابر ATR14
  if (!(data[p].volume + data[p - 1].volume >= CV_K * 2 * st.vsma[p])) return false;       // حجم تجمعی ۲ کندل آخر ≥ CV_K×۲ برابر SMA20
  if (!(st.e50[p] > st.e200[p])) return false;                                             // جهت روند: EMA50 > EMA200
  return true;
}

function customStrategy(data, index, breakPointsParam, ichimokuParam, trendLinesParam, refineEntryPrice) {
  if (index < 260) return null;              // گرم‌شدن اندیکاتورها (EMA200)
  const st = __getState(data, index);
  const p = index - 1;                        // آخرین کندل کاملاً بسته‌شده
  __update(st, data, p);
  if (!__signal(data, st, p)) return null;

  const price = data[index].open;             // قیمت ورود فقط open کندل جاری
  if (!(price > 0)) return null;
  return {
    signal: 'BUY',
    price: price,
    stopLoss: price * (1 - STOP_LOSS_INITIAL / 100),
    useStagedStopLoss: true,
    stopLossStages: LADFIB
  };
}
