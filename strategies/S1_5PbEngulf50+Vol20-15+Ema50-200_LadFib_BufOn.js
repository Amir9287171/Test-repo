/**
 * @filename S1_5PbEngulf50+Vol20-15+Ema50-200_LadFib_BufOn.js
 * @description فروش روی انگالفینگ نزولی در پولبک روند: EMA50 < EMA200، کندل الگو به EMA50 برخورد می‌کند و زیر آن می‌بندد، بدنه‌اش بدنه‌ی کندل صعودی قبل را کامل می‌پوشاند و حجمش ≥ ۱.۵ برابر میانگین ۲۰ کندل قبل است. حد ضرر اولیه 1.5٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 4h. استراتژی جدید پرایس‌اکشن.
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 1.5; // درصد حد ضرر ثابت اولیه
const DIR = -1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)
const VOL_MULT = 1.5;             // حجم کندل الگو ≥ VOL_MULT × میانگین ۲۰ کندل قبل از آن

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

function __newState(ref) { return { ref: ref, n: 0, e20: [], e50: [], e200: [] }; }
function __getState(data, index) {
  const key = '__strat_S1_5PbEngulf50_Vol20_15_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// EMA20/50/200 (بذر = اولین کلوز)، افزایشی؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.e20[i] = c; st.e50[i] = c; st.e200[i] = c; continue; }
    st.e20[i] = st.e20[i - 1] + (2 / 21) * (c - st.e20[i - 1]);
    st.e50[i] = st.e50[i - 1] + (2 / 51) * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// انگالفینگ در پولبک روند: روند EMA50/EMA200 هم‌جهت، کندل الگو به E50 برخورد می‌کند و بالاتر از آن (در جهت معامله) بسته می‌شود،
// بدنه‌اش بدنه‌ی کندل قبل را کامل می‌پوشاند (کندل قبل خلاف جهت)، و حجمش از VOL_MULT برابر میانگین ۲۰ کندل قبل بیشتر است
function __signal(data, st, p) {
  if (p < 25) return false;
  const d = data;
  if (!(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;
  const ref = DIR * st.e50[p];
  if (!(L(d, p) <= ref && C(d, p) > ref)) return false;
  const body = C(d, p) - O(d, p), prevBody = C(d, p - 1) - O(d, p - 1);
  if (!(body > 0 && prevBody < 0)) return false;
  if (!(C(d, p) >= O(d, p - 1) && O(d, p) <= C(d, p - 1) && body >= Math.abs(prevBody))) return false;
  let v = 0;
  for (let j = p - 20; j <= p - 1; j++) v += data[j].volume;
  if (!(data[p].volume >= VOL_MULT * (v / 20))) return false;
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
