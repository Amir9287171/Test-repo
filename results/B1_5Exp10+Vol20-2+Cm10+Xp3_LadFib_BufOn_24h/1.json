/**
 * @filename B1_5Exp10+Vol20-2+Cm10+Xp3_LadFib_BufOn.js
 * @description خرید روی انفجار نوسان: ۱۰ کندل آرام (میانگین دامنه ≤ 1.0 ATR14) و سپس کندل مثبت با دامنه ≥ 3 ATR14 که در 20٪ بالایی خودش می‌بندد و حجمش ≥ 2 برابر میانگین ۲۰ کندل است. حد ضرر اولیه 1.5٪ + پلکان LadFib، بدون حد سود.
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود. تایم‌فریم پیشنهادی: 4h.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 1.5; // درصد حد ضرر ثابت اولیه
const DIR = 1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const CALM_N = 10;                 // تعداد کندل‌های آرام
const CALM = 1.0;                 // میانگین دامنه‌ی کندل‌های آرام ≤ CALM × ATR14
const EXP = 3.0;                  // دامنه‌ی کندل انفجاری ≥ EXP × ATR14
const CLOSE_POS = 0.8;             // بسته‌شدن در 20٪ بالایی دامنه
const VOL_MULT = 2;                 // حجم ≥ VOL_MULT × SMA20 حجم (0 = غیرفعال)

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

function __newState(ref) { return { ref: ref, n: 0, atr: [], vsma: [], sTR: 0, atrv: 0 }; }
function __getState(data, index) {
  const key = '__strat_B1_5Exp10_Vol20_2_Cm10_Xp3_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// ATR14 به روش وایلدر (بذر = میانگین ۱۴ TR اول) و SMA20 حجم، افزایشی؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    st.atr[i] = NaN; st.vsma[i] = NaN;
    if (i >= 1) {
      const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
      const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      if (i <= 14) { st.sTR += tr; if (i === 14) st.atrv = st.sTR / 14; }
      else st.atrv = (st.atrv * 13 + tr) / 14;
      if (i >= 14) st.atr[i] = st.atrv;
    }
    if (i >= 19) { let v = 0; for (let j = i - 19; j <= i; j++) v += data[j].volume; st.vsma[i] = v / 20; }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// انفجار نوسان: CALM_N کندل آرام و سپس کندل مثبت با دامنه‌ی بزرگ که نزدیک سقف خودش بسته می‌شود
function __signal(data, st, p) {
  if (p < CALM_N + 4) return false;
  const aRef = st.atr[p - CALM_N - 1], aPrev = st.atr[p - 1];
  if (!(aRef > 0) || !(aPrev > 0)) return false;
  let s = 0;
  for (let j = p - CALM_N; j <= p - 1; j++) s += H(data, j) - L(data, j);
  if (!(s / CALM_N <= CALM * aRef)) return false;
  const rg = H(data, p) - L(data, p);
  if (!(rg >= EXP * aPrev)) return false;
  if (!(C(data, p) >= L(data, p) + CLOSE_POS * rg && C(data, p) > O(data, p))) return false;
  if (VOL_MULT > 0 && !(data[p].volume >= VOL_MULT * st.vsma[p])) return false;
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
    signal: 'BUY',
    price: price,
    stopLoss: price * (1 - STOP_LOSS_INITIAL / 100),
    useStagedStopLoss: true,
    stopLossStages: LADFIB
  };
}
