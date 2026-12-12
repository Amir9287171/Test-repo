/**
 * @filename S3TriDesc5+Ema50-200_LadFib_BufOn.js
 * @description فروش روی شکست پایین مثلث نزولی: دو کف تقریباً هم‌سطح (اختلاف ≤ ۰.۵ ATR14)، دو سقف پیاپی پایین‌تر، فاصله‌ی دو کف ≥ ۴ کندل، اولین بسته‌شدن زیر کف، در جهت روند نزولی EMA50 < EMA200. پیوت‌ها ۵ کندلی. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 4h. استراتژی جدید الگوی شکلی (مثلث نزولی). همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = -1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ مثلث نزولی = مثلث صعودیِ آینه‌ای)
const PW = 5;                   // نیم‌پهنای پیوت
const TOL_ATR = 0.5;            // تلورانس هم‌سطح‌بودن سقف‌ها (در فضای آینه‌ای) بر حسب ATR14
const MAX_RECENT = 40, MAX_SPAN = 120;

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

function __newState(ref) { return { ref: ref, n: 0, atr: [], e50: [], e200: [], ph: [], pl: [] }; }
function __getState(data, index) {
  const key = '__strat_S3TriDesc5_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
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
      if (H(data, k) > lmax && H(data, k) >= rmax) st.ph.push(k);
      if (L(data, k) < lmin && L(data, k) <= rmin) st.pl.push(k);
    }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// مثلث صعودی در فضای آینه‌ای: دو سقف هم‌سطح، دو کف بالاتر، اولین بسته‌شدن بالای سقف، و روند هم‌جهت
function __signal(data, st, p) {
  if (st.ph.length < 3 || st.pl.length < 3) return false;
  const at = st.atr[p - 1];
  if (!(at > 0)) return false;
  const a2 = st.ph[st.ph.length - 1], a1 = st.ph[st.ph.length - 2];
  const b2 = st.pl[st.pl.length - 1], b1 = st.pl[st.pl.length - 2];
  const va2 = H(data, a2), va1 = H(data, a1), vb2 = L(data, b2), vb1 = L(data, b1);
  if (!((p - Math.max(a2, b2) <= MAX_RECENT) && (p - Math.min(a1, b1) <= MAX_SPAN))) return false;
  if (!(Math.abs(va2 - va1) <= TOL_ATR * at && vb2 > vb1 + 0.2 * at && a2 - a1 >= 4)) return false;
  const level = Math.max(va1, va2);
  if (!(C(data, p) > level && C(data, p - 1) <= level)) return false;
  if (!(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;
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
