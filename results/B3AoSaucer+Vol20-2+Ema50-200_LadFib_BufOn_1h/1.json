/**
 * @filename B3AoSaucer+Vol20-2+Ema50-200_LadFib_BufOn.js
 * @description خرید روی بشقاب صعودی AO (Awesome Oscillator = SMA5 − SMA34 قیمت میانی): AO بالای صفر، دو میله‌ی پیاپی نزولی و سپس میله‌ی صعودی، کندل صعودی، حجم ≥ ۲ برابر SMA20 حجم کندل قبل و EMA50 > EMA200. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 4h. استراتژی جدید از جزوه‌ی DTM (سنجش با AO). همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = 1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const VOL_MULT = 2;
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

function H(d, i) { return DIR > 0 ? d[i].high : -d[i].low; }
function L(d, i) { return DIR > 0 ? d[i].low : -d[i].high; }
function O(d, i) { return DIR * d[i].open; }
function C(d, i) { return DIR * d[i].close; }

function __newState(ref) { return { ref: ref, n: 0, ao: [], e50: [], e200: [] }; }
function __getState(data, index) {
  const key = '__strat_B3AoSaucer_Vol20_2_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// Awesome Oscillator = SMA5 − SMA34 از قیمت میانی (high+low)/2 در فضای آینه‌ای، و EMA50/200؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.e50[i] = c; st.e200[i] = c; st.ao[i] = NaN; continue; }
    st.e50[i] = st.e50[i - 1] + (2 / 51) * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    if (i >= 33) {
      let s5 = 0, s34 = 0;
      for (let j = i - 4; j <= i; j++) s5 += (H(data, j) + L(data, j)) / 2;
      for (let j = i - 33; j <= i; j++) s34 += (H(data, j) + L(data, j)) / 2;
      st.ao[i] = s5 / 5 - s34 / 34;
    } else st.ao[i] = NaN;
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// بشقاب AO: AO بالای صفر، دو میله‌ی پیاپی نزولی و میله‌ی سیگنال صعودی، کندل هم‌جهت، حجم، (و روند)
function __signal(data, st, p) {
  if (p < 40) return false;
  const a0 = st.ao[p], a1 = st.ao[p - 1], a2 = st.ao[p - 2];
  if (!(a0 > 0 && a1 > 0 && a0 > a1 && a2 > a1)) return false;
  if (!(C(data, p) > O(data, p))) return false;
  let v = 0;
  for (let j = p - 20; j <= p - 1; j++) v += data[j].volume;
  if (!(data[p].volume >= VOL_MULT * (v / 20))) return false;
  if (USE_TREND && !(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;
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
