/**
 * @filename B3Don40+Hh40+Vol20+Ema50-200_LadFib_BufOn.js
 * @description خرید با دو سیگنال در یک فایل (یکی کافی است): (۱) شکست دونچین ۴۰ با حجم ≥ ۴ برابر و قدرت شکست ≥ ۱.۳ ATR، (۲) کندل صعودی بسته‌شده در ۲۰٪ بالا که سقف ۴۰ کندل را می‌شکند با حجم ≥ ۳ برابر. هر دو با EMA50 > EMA200. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 1h. ترکیب دو فایل B3Don40+Vol20-4+Bk13+Ema50-200 و B3Vol20-3+Hh40+Ema50-200+Cp08.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = 1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const DON_N = 40;
const VOL_MULT = 4.0;
const BK = 1.3;                    // حداقل فاصله‌ی بسته‌شدن از سقف قبلی بر حسب ATR14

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
function C(d, i) { return DIR * d[i].close; }
function L(d, i) { return DIR > 0 ? d[i].low : -d[i].high; }
function O(d, i) { return DIR * d[i].open; }

function __newState(ref) { return { ref: ref, n: 0, atr: [], vsma: [], e50: [], e200: [] }; }
function __getState(data, index) {
  const key = '__strat_B3Don40_Hh40_Vol20_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  // ریست state فقط وقتی دیتاست عوض شده (فایل/نماد جدید) — طبق بخش ۳.۳ راهنما
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}
function __maxH(d, a, b) { let m = -Infinity; for (let j = a; j <= b; j++) { const h = H(d, j); if (h > m) m = h; } return m; }

// ATR14 (میانگین نمایی با آلفای 1/14) و SMA20 حجم، افزایشی؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    if (i === 0) { st.atr[i] = NaN; st.vsma[i] = NaN; st.e50[i] = data[0].close; st.e200[i] = data[0].close; continue; }
    st.e50[i] = st.e50[i - 1] + (2 / 51) * (data[i].close - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (data[i].close - st.e200[i - 1]);
    const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    st.atr[i] = (i === 1 || !isFinite(st.atr[i - 1])) ? tr : st.atr[i - 1] + (tr - st.atr[i - 1]) / 14;
    if (i >= 19) { let v = 0; for (let j = i - 19; j <= i; j++) v += data[j].volume; st.vsma[i] = v / 20; }
    else st.vsma[i] = NaN;
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// شکست دونچین با قدرت شکست: اولین کندل بسته‌شده‌ی ≥ BK برابر ATR بالاتر از سقف N کندل قبل، با حجم ≥ VOL_MULT برابر SMA20
function __sigDon(data, st, p) {
  const d = data;
  if (p < DON_N + 3) return false;
  const hh = __maxH(d, p - DON_N, p - 1);
  const hhPrev = __maxH(d, p - 1 - DON_N, p - 2);
  if (!(C(d, p) > hh && C(d, p - 1) <= hhPrev)) return false;             // اولین کندل شکست
  if (!(data[p].volume >= VOL_MULT * st.vsma[p])) return false;           // حجم
  if (!(C(d, p) - hh >= BK * st.atr[p])) return false;                    // قدرت شکست (بر حسب ATR)
  if (!(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;                 // جهت روند: EMA50 نسبت به EMA200 (اضافه‌شده)
  return true;
}

// سیگنال دوم: کندل صعودی که در ۲۰٪ بالایش می‌بندد و سقف ۴۰ کندل قبل را می‌شکند، با حجم ≥ ۳ برابر SMA20 حجم کندل قبل و روند EMA50 > EMA200
function __sigHh(data, st, p) {
  const d = data;
  if (p < 43) return false;
  const rg = H(d, p) - L(d, p);
  if (!(rg > 0 && C(d, p) > O(d, p))) return false;
  if (!((C(d, p) - L(d, p)) / rg >= 0.8)) return false;
  if (!(C(d, p) > __maxH(d, p - 40, p - 1))) return false;
  if (!(data[p].volume >= 3 * st.vsma[p - 1])) return false;
  if (!(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;
  return true;
}

// ورود: هرکدام از دو سیگنال (فایل یک پوزیشن در لحظه باز می‌کند)
function __signal(data, st, p) { return __sigDon(data, st, p) || __sigHh(data, st, p); }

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
