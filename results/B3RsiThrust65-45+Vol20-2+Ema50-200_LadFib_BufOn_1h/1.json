/**
 * @filename B3RsiThrust65-45+Vol20-2+Ema50-200_LadFib_BufOn.js
 * @description خرید روی ضربه‌ی مومنتوم RSI: RSI14 (وایلدر) در ۶ کندل قبل حداقل یک‌بار ≤ ۴۵ بوده، در کندل سیگنال از زیر ۶۵ به ۶۵ یا بالاتر عبور می‌کند، کندل صعودی است و حجمش ≥ ۲ برابر SMA20 حجم کندل قبل و EMA50 > EMA200. حد ضرر اولیه 3.0٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 1h. استراتژی جدید (ضربه‌ی مومنتوم RSI، نه بازگشتی). همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const RSI_N = 14, RSI_T = 65, RSI_LOW = 45, LOOKBACK = 6;
const VOL_MULT = 2.0;
const USE_TREND = 1;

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

function __newState(ref) { return { ref: ref, n: 0, ru: [], rd: [], rsi: [], e50: [], e200: [] }; }
function __getState(data, index) {
  const key = '__strat_B3RsiThrust65_45_Vol20_2_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// RSI14 به روش وایلدر (آلفای 1/14، بذر ۰) و EMA50/200، افزایشی؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  const a = 1 / RSI_N;
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.ru[i] = 0; st.rd[i] = 0; st.rsi[i] = 100 - 100 / (1 + 0 / 1e-12); st.e50[i] = c; st.e200[i] = c; continue; }
    const d = c - data[i - 1].close, up = d > 0 ? d : 0, dn = d < 0 ? -d : 0;
    st.ru[i] = st.ru[i - 1] + a * (up - st.ru[i - 1]);
    st.rd[i] = st.rd[i - 1] + a * (dn - st.rd[i - 1]);
    st.rsi[i] = 100 - 100 / (1 + st.ru[i] / Math.max(st.rd[i], 1e-12));
    st.e50[i] = st.e50[i - 1] + (2 / 51) * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

function __signal(data, st, p) {
  if (p < 30) return false;
  if (!(st.rsi[p] >= RSI_T && st.rsi[p - 1] < RSI_T)) return false;       // عبور رو به بالا
  let mn = Infinity;
  for (let j = p - LOOKBACK; j <= p - 1; j++) if (st.rsi[j] < mn) mn = st.rsi[j];
  if (!(mn <= RSI_LOW)) return false;                                       // قبلاً ضعیف بوده
  if (!(data[p].close > data[p].open)) return false;
  let v = 0;
  for (let j = p - 20; j <= p - 1; j++) v += data[j].volume;
  if (!(data[p].volume >= VOL_MULT * (v / 20))) return false;               // حجم
  if (USE_TREND && !(st.e50[p] > st.e200[p])) return false;                 // روند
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
