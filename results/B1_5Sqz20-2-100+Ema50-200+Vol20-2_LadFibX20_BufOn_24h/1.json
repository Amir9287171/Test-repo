/**
 * @filename B1_5Sqz20-2-100+Ema50-200+Vol20-2_LadFibX20_BufOn.js
 * @description خرید روی شکست باند بالایی بولینگر (۲۰،۲) پس از فشردگی: عرض باند در پایین‌ترین ۲۰٪ صد کندل اخیر بوده، EMA50 > EMA200 و حجم کندل شکست ≥ ۲ برابر میانگین. حد ضرر اولیه 1.5٪ + پلکان LadFib، بدون حد سود. (نسخه‌ی پلکان ۲ برابر: همه‌ی movePercent و stopLossPercent پلکان LadFib در ۲ ضرب شده تا برنده‌ها بیشتر ادامه بدهند.)
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود. تایم‌فریم پیشنهادی: 4h.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 1.5; // درصد حد ضرر ثابت اولیه
const DIR = 1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const BB_N = 20, BB_K = 2, RANK_N = 100;
const SQZ_MAX = 0.2;              // رتبه‌ی عرض باند در RANK_N کندل اخیر ≤ SQZ_MAX (فشردگی)
const VOL_MULT = 2.0;              // حجم کندل شکست ≥ VOL_MULT × SMA20 حجم

// مجموعه‌ی پلکانی «فیبوناچی تعدیل‌شده» (LadFib) — طبق بخش ۶.۲.۰ راهنما
const LADFIB = [
  { movePercent: 0.8, stopLossPercent: 0.4 },
  { movePercent: 4.8, stopLossPercent: 3.8 },
  { movePercent: 8.4, stopLossPercent: 7 },
  { movePercent: 12.2, stopLossPercent: 10 },
  { movePercent: 16, stopLossPercent: 13.2 },
  { movePercent: 19.8, stopLossPercent: 16.4 },
  { movePercent: 23.6, stopLossPercent: 19.8 },
  { movePercent: 27.4, stopLossPercent: 23.2 },
  { movePercent: 31.2, stopLossPercent: 26.8 },
  { movePercent: 35.2, stopLossPercent: 30.6 },
  { movePercent: 39.2, stopLossPercent: 34.4 },
  { movePercent: 43.2, stopLossPercent: 38.2 },
  { movePercent: 47.4, stopLossPercent: 42.2 },
  { movePercent: 51.6, stopLossPercent: 46.2 },
  { movePercent: 55.8, stopLossPercent: 50.2 },
  { movePercent: 60, stopLossPercent: 54.4 },
  { movePercent: 64.4, stopLossPercent: 58.6 },
  { movePercent: 68.8, stopLossPercent: 62.8 },
  { movePercent: 73.2, stopLossPercent: 67 },
  { movePercent: 77.6, stopLossPercent: 71.2 },
  { movePercent: 82, stopLossPercent: 75.4 },
  { movePercent: 86.6, stopLossPercent: 79.6 },
  { movePercent: 91.2, stopLossPercent: 83.8 },
  { movePercent: 95.8, stopLossPercent: 88.2 },
  { movePercent: 100.4, stopLossPercent: 92.4 }
];

function C(d, i) { return DIR * d[i].close; }

function __newState(ref) { return { ref: ref, n: 0, e50: [], e200: [], bbu: [], w: [], vsma: [] }; }
function __getState(data, index) {
  const key = '__strat_B1_5Sqz20_2_100_Ema50_200_Vol20_2_LadFibX20_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// EMA50/200 و باند بولینگر (20،2) روی قیمت آینه‌ای، عرض نسبی باند و SMA20 حجم؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.e50[i] = c; st.e200[i] = c; st.bbu[i] = NaN; st.w[i] = NaN; st.vsma[i] = NaN; continue; }
    st.e50[i]  = st.e50[i - 1]  + (2 / 51)  * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    if (i >= BB_N - 1) {
      let s = 0, v = 0;
      for (let j = i - BB_N + 1; j <= i; j++) { s += C(data, j); v += data[j].volume; }
      const m = s / BB_N;
      let q = 0;
      for (let j = i - BB_N + 1; j <= i; j++) { const dd = C(data, j) - m; q += dd * dd; }
      const sd = Math.sqrt(q / BB_N);
      st.bbu[i] = m + BB_K * sd; st.w[i] = (2 * BB_K * sd) / Math.abs(m); st.vsma[i] = v / BB_N;
    } else { st.bbu[i] = NaN; st.w[i] = NaN; st.vsma[i] = NaN; }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// شکست باند بالایی (آینه‌ای) پس از فشردگی، در جهت روند EMA50/200 و با حجم بالا
function __signal(data, st, p) {
  if (p < 125) return false;
  const wp = st.w[p - 1];
  if (!isFinite(wp)) return false;
  let rank = 0;
  for (let j = p - RANK_N; j <= p - 1; j++) { const wj = st.w[j]; if (isFinite(wj) && wj <= wp) rank++; }
  if (!(rank / RANK_N <= SQZ_MAX)) return false;
  if (!(C(data, p) > st.bbu[p] && C(data, p - 1) <= st.bbu[p - 1])) return false;
  if (!(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;
  if (!(data[p].volume >= VOL_MULT * st.vsma[p])) return false;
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
