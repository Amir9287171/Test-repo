/**
 * @filename B3Elliott3W8+Vol20-2+Ema50-200_LadFib_BufOn.js
 * @description خرید روی ابتدای موج ۳ الیوت: زیگ‌زاگ پیوت‌های ۸ کندلی؛ کف۰ (شروع موج ۱)، سقف۱، کف۲ بالاتر از کف۰ (موج ۲ بین ۲۳.۶٪ تا ۶۱.۸٪ موج ۱ را برمی‌گرداند)، اندازه‌ی موج ۱ ≥ ۳ ATR14، حداکثر ۵۰ کندل بعد از کف۲، و اولین بسته‌شدن بالای سقف۱. شرط‌ها: حجم کندل شکست ≥ ۲ برابر SMA20 حجم کندل قبل و EMA50 > EMA200. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 1h. استراتژی جدید (امواج الیوت). همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = 1;                  // +1 = BUY (فقط خرید)
const PW = 8;                   // نیم‌پهنای پیوت
const W1_MIN_ATR = 3.0;         // حداقل اندازه‌ی موج ۱ بر حسب ATR14
const RETR_MIN = 0.236, RETR_MAX = 0.618;   // بازگشت موج ۲ نسبت به موج ۱
const MAX_AGE = 50;             // حداکثر فاصله‌ی سیگنال از کف۲ (کندل)
const VOL_MULT = 2.0;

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
function C(d, i) { return DIR * d[i].close; }

function __newState(ref) { return { ref: ref, n: 0, atr: [], e50: [], e200: [], zz: [] }; }
function __getState(data, index) {
  const key = '__strat_B3Elliott3W8_Vol20_2_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// زیگ‌زاگ: پیوت جدید همنوع آخرین پیوت، فقط اگر شدیدتر باشد جایگزین می‌شود؛ پیوت غیرهمنوع اضافه می‌شود
function __pushPivot(st, k, v, t) {
  const zz = st.zz;
  if (zz.length && zz[zz.length - 1].t === t) {
    const last = zz[zz.length - 1];
    if ((t === 'H' && v > last.v) || (t === 'L' && v < last.v)) zz[zz.length - 1] = { k: k, v: v, t: t };
  } else zz.push({ k: k, v: v, t: t });
}

// ATR14 (آلفای 1/14)، EMA50/200 و پیوت‌ها؛ پیوت k با گذشت PW کندل بعد از آن تایید می‌شود (همه ≤ i)
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.atr[i] = NaN; st.e50[i] = c; st.e200[i] = c; continue; }
    const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    st.atr[i] = (i === 1) ? tr : st.atr[i - 1] + (tr - st.atr[i - 1]) / 14;
    st.e50[i] = st.e50[i - 1] + (2 / 51) * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    const k = i - PW;
    if (k >= PW) {
      let lmax = -Infinity, lmin = Infinity, rmax = -Infinity, rmin = Infinity;
      for (let j = k - PW; j <= k - 1; j++) { const hj = H(data, j), lj = L(data, j); if (hj > lmax) lmax = hj; if (lj < lmin) lmin = lj; }
      for (let j = k + 1; j <= k + PW; j++) { const hj = H(data, j), lj = L(data, j); if (hj > rmax) rmax = hj; if (lj < rmin) rmin = lj; }
      if (H(data, k) > lmax && H(data, k) >= rmax) __pushPivot(st, k, H(data, k), 'H');
      if (L(data, k) < lmin && L(data, k) <= rmin) __pushPivot(st, k, L(data, k), 'L');
    }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// ابتدای موج ۳: آخرین سه پیوت زیگ‌زاگ = کف۰، سقف۱، کف۲؛ قاعده‌ی الیوت: کف۲ بالاتر از کف۰
function __signal(data, st, p) {
  const zz = st.zz, m = zz.length;
  if (m < 3) return false;
  const at = st.atr[p - 1];
  if (!(at > 0)) return false;
  const l2 = zz[m - 1], h1 = zz[m - 2], l0 = zz[m - 3];
  if (!(l2.t === 'L' && h1.t === 'H' && l0.t === 'L')) return false;
  const w1 = h1.v - l0.v;
  if (!(l2.v > l0.v && w1 >= W1_MIN_ATR * at)) return false;
  const retr = (h1.v - l2.v) / w1;
  if (!(retr >= RETR_MIN && retr <= RETR_MAX && p - l2.k <= MAX_AGE)) return false;
  if (!(C(data, p) > h1.v && C(data, p - 1) <= h1.v)) return false;          // اولین بسته‌شدن بالای سقف۱
  let v = 0;
  for (let j = p - 20; j <= p - 1; j++) v += data[j].volume;
  if (!(data[p].volume >= VOL_MULT * (v / 20))) return false;               // حجم
  if (!(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;                  // روند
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
