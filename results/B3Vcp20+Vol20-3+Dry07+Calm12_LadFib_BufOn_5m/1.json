/**
 * @filename B3Vcp20+Vol20-3+Dry07+Calm12_LadFib_BufOn.js
 * @description خرید روی شکست پس از انقباض نوسان و خشک‌شدن حجم (الگوی VCP): میانگین دامنه‌ی ۱۰ کندل قبل ≤ ۱.۲ ATR14 (آن زمان)، میانگین حجم همان ۱۰ کندل ≤ ۷۰٪ میانگین ۵۰ کندل قبل‌تر، سپس کندل صعودی که سقف ۲۰ کندل را می‌شکند با حجم ≥ ۳ برابر SMA20 حجم کندل قبل. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 4h. استراتژی جدید (انقباض نوسان + خشک‌شدن حجم). همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = 1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const N = 20;                    // پنجره‌ی سقف شکست
const CALM = 1.2;                 // انقباض: میانگین دامنه ≤ CALM × ATR14
const DRY = 0.7;                  // خشک‌شدن حجم نسبت به میانگین ۵۰ کندل قبل‌تر
const VOL_MULT = 3.0;              // حجم کندل شکست ≥ VOL_MULT × SMA20 حجم کندل قبل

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
  const key = '__strat_B3Vcp20_Vol20_3_Dry07_Calm12_LadFib_BufOn_state';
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
  if (p < 62) return false;
  // ۱) انقباض: میانگین دامنه‌ی ۱۰ کندل قبل ≤ CALM × ATR14 (وایلدر) یازده کندل قبل
  const aRef = st.atr[p - 11];
  if (!(aRef > 0)) return false;
  let sr = 0;
  for (let j = p - 10; j <= p - 1; j++) sr += H(data, j) - L(data, j);
  if (!(sr / 10 <= CALM * aRef)) return false;
  // ۲) خشک‌شدن حجم: میانگین حجم ۱۰ کندل قبل ≤ DRY × میانگین حجم ۵۰ کندل قبل‌تر (p-60..p-11)
  let v10 = 0, v50 = 0;
  for (let j = p - 10; j <= p - 1; j++) v10 += data[j].volume;
  for (let j = p - 60; j <= p - 11; j++) v50 += data[j].volume;
  if (!(v10 / 10 <= DRY * (v50 / 50))) return false;
  // ۳) شکست: کلوز بالای سقف N کندل قبل با کندل صعودی و حجم ≥ VOL_MULT × SMA20 حجم کندل قبل
  let mx = -Infinity;
  for (let j = p - N; j <= p - 1; j++) { const hj = H(data, j); if (hj > mx) mx = hj; }
  if (!(C(data, p) > mx && C(data, p) > O(data, p))) return false;
  if (!(data[p].volume >= VOL_MULT * st.vsma[p - 1])) return false;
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
