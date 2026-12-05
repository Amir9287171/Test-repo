/**
 * @filename S1_5Sqz20-2-100Q10+Ema50-200+Vol20-2_LadFib_BufOn.js
 * @description فروش روی شکست باند پایینی بولینگر (۲۰،۲) پس از فشردگی: عرض باند در پایین‌ترین ۱۰٪ صد کندل اخیر بوده، EMA50 < EMA200 و حجم کندل شکست ≥ ۲ برابر میانگین. حد ضرر اولیه 1.5٪ + پلکان LadFib، بدون حد سود.
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود. تایم‌فریم پیشنهادی: 2h.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 1.5; // درصد حد ضرر ثابت اولیه
const DIR = -1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const BB_N = 20, BB_K = 2, RANK_N = 100;
const SQZ_MAX = 0.1;              // رتبه‌ی عرض باند در RANK_N کندل اخیر ≤ SQZ_MAX (فشردگی)
const VOL_MULT = 2.0;              // حجم کندل شکست ≥ VOL_MULT × SMA20 حجم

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

function C(d, i) { return DIR * d[i].close; }

function __newState(ref) { return { ref: ref, n: 0, e50: [], e200: [], bbu: [], w: [], vsma: [] }; }
function __getState(data, index) {
  const key = '__strat_S1_5Sqz20_2_100Q10_Ema50_200_Vol20_2_LadFib_BufOn_state';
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
    signal: 'SELL',
    price: price,
    stopLoss: price * (1 + STOP_LOSS_INITIAL / 100),
    useStagedStopLoss: true,
    stopLossStages: LADFIB
  };
}
