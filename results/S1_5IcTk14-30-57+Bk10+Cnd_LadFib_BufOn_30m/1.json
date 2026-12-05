/**
 * @filename S1_5IcTk14-30-57+Bk10+Cnd_LadFib_BufOn.js
 * @description فروش: کراس رو به پایین تنکان14 زیر کیجون30 با کلوز زیر ابر ایچیموکو (14,30,57)، حداقل 1.0×ATR14 فاصله از ابر و کندل تاییدی هم‌جهت با بدنه ≥ 50٪. حد ضرر اولیه 1.5٪ + پلکان LadFib.
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود. ابر ایچیموکو با جابه‌جایی ۳۰ کندل (بدون آینده‌نگری).
 * تایم‌فریم پیشنهادی: 4h.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 1.5; // درصد حد ضرر ثابت اولیه
const DIR = -1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const TEN = 14, KIJ = 30, SEN_B = 57, DISP = 30;
const BK = 1.0;                    // حداقل فاصله‌ی کلوز از بالای ابر بر حسب ATR14 (0 = غیرفعال)
const BODY_MIN = 0.5;               // تایید کندل: بدنه ≥ 50٪ دامنه و هم‌جهت
const USE_FUT = 0;  // ابر آینده (spanA > spanB در همین کندل) هم‌جهت باشد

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

function H(d, i) { return DIR > 0 ? d[i].high : -d[i].low; }
function L(d, i) { return DIR > 0 ? d[i].low : -d[i].high; }
function O(d, i) { return DIR * d[i].open; }
function C(d, i) { return DIR * d[i].close; }

function __newState(ref) { return { ref: ref, n: 0, atr: [], ten: [], kij: [], m57: [] }; }
function __getState(data, index) {
  const key = '__strat_S1_5IcTk14_30_57_Bk10_Cnd_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}
function __mid(d, a, b) { let hi = -Infinity, lo = Infinity; for (let j = a; j <= b; j++) { const h = H(d, j), l = L(d, j); if (h > hi) hi = h; if (l < lo) lo = l; } return (hi + lo) / 2; }

// ATR14 (آلفای 1/14) و خطوط ایچیموکو، افزایشی؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    if (i === 0) { st.atr[i] = NaN; } else {
      const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
      const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      st.atr[i] = (i === 1 || !isFinite(st.atr[i - 1])) ? tr : st.atr[i - 1] + (tr - st.atr[i - 1]) / 14;
    }
    st.ten[i] = i >= TEN - 1 ? __mid(data, i - TEN + 1, i) : NaN;
    st.kij[i] = i >= KIJ - 1 ? __mid(data, i - KIJ + 1, i) : NaN;
    st.m57[i] = i >= SEN_B - 1 ? __mid(data, i - SEN_B + 1, i) : NaN;
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}
function __spanA(st, i) { return (st.ten[i] + st.kij[i]) / 2; }
function __cloudTop(st, p) { const j = p - DISP; if (j < 0) return NaN; return Math.max(__spanA(st, j), st.m57[j]); }

// کراس تنکان/کیجون رو به بالا (در فضای آینه‌ای) با کلوز بالای ابر، کندل تاییدی قوی و (اختیاری) ابر آینده‌ی هم‌جهت
function __signal(data, st, p) {
  if (p < 90) return false;
  const top = __cloudTop(st, p);
  if (!isFinite(top) || !isFinite(st.ten[p]) || !isFinite(st.kij[p]) || !isFinite(st.ten[p - 1]) || !isFinite(st.kij[p - 1])) return false;
  if (!(st.ten[p] > st.kij[p] && st.ten[p - 1] <= st.kij[p - 1])) return false;
  if (!(C(data, p) > top)) return false;
  if (BK > 0 && !(C(data, p) - top >= BK * st.atr[p])) return false;
  const rng = H(data, p) - L(data, p);
  if (!(rng > 0) || !(C(data, p) > O(data, p)) || !((C(data, p) - O(data, p)) >= BODY_MIN * rng)) return false;
  if (USE_FUT && !(__spanA(st, p) > st.m57[p])) return false;
  return true;
}

function customStrategy(data, index, breakPointsParam, ichimokuParam, trendLinesParam, refineEntryPrice) {
  if (index < 260) return null;              // گرم‌شدن اندیکاتورها
  const st = __getState(data, index);
  const p = index - 1;                        // آخرین کندل کاملاً بسته‌شده
  __update(st, data, p);
  if (!__signal(data, st, p)) return null;

  const price = data[index].open;             // قیمت ورود فقط open کندل جاری
  if (!(price > 0)) return null;
  return {
    signal: 'SELL',
    price: price,
    stopLoss: price * (1 + STOP_LOSS_INITIAL / 100),
    useStagedStopLoss: true,
    stopLossStages: LADFIB
  };
}
