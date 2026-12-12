/**
 * @filename B3Retest20+Vol20-3+Ema50-200_LadFib_BufOn.js
 * @description خرید روی ریتست شکست: ابتدا شکست سقف ۲۰ کندل با کندل صعودی که در ۲۰٪ بالا می‌بندد، حجم ≥ ۳ برابر SMA20 حجم کندل قبل و EMA50 > EMA200. سپس در ۳ کندل بعد، اولین کندل صعودی که کفش تا ۰.۲٪ بالای سطح شکسته‌شده پایین می‌آید ولی بالای سطح می‌بندد، ورود است. اگر کلوز زیر سطح منهای ۰.۱٪ رفت شکست ناموفق است. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 1h. استراتژی جدید (ورود روی ریتست). همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = 1;                  // +1 = BUY (فقط خرید)
const N = 20;                   // پنجره‌ی سقف شکست
const VOL_MULT = 3.0;
const CLOSE_POS = 0.8;          // بسته‌شدن کندل شکست در ۲۰٪ بالا
const WAIT = 3;                 // حداکثر کندل برای ریتست بعد از شکست
const TOL = 0.2;                // درصد نزدیکی کف به سطح شکسته‌شده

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

function __newState(ref) { return { ref: ref, n: 0, e50: [], e200: [], sig: [], pend: [] }; }
function __getState(data, index) {
  const key = '__strat_B3Retest20_Vol20_3_Ema50_200_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// پردازش کندل به کندل: EMA50/200، فهرست شکست‌های منتظر ریتست، و ثبت سیگنال هر کندل (فقط از کندل‌های ≤ i)
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.e50[i] = c; st.e200[i] = c; st.sig[i] = false; continue; }
    st.e50[i] = st.e50[i - 1] + (2 / 51) * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    // ۱) بررسی ریتست برای شکست‌های منتظر
    let hit = false; const keep = [];
    for (const pd of st.pend) {
      if (i - pd.p0 > WAIT) continue;                                    // منقضی
      if (L(data, i) <= pd.level * (1 + TOL / 100) && C(data, i) > pd.level && C(data, i) > O(data, i)) { hit = true; continue; }   // ریتست موفق
      if (C(data, i) < pd.level * (1 - 0.5 * TOL / 100)) continue;       // شکست ناموفق
      keep.push(pd);
    }
    st.pend = keep;
    st.sig[i] = hit;
    // ۲) شناسایی شکست جدید در همین کندل
    if (i >= N + 21) {
      const rg = H(data, i) - L(data, i);
      if (rg > 0 && C(data, i) > O(data, i) && (C(data, i) - L(data, i)) / rg >= CLOSE_POS && DIR * (st.e50[i] - st.e200[i]) > 0) {
        let mx = -Infinity;
        for (let j = i - N; j <= i - 1; j++) { const hj = H(data, j); if (hj > mx) mx = hj; }
        if (C(data, i) > mx) {
          let v = 0;
          for (let j = i - 20; j <= i - 1; j++) v += data[j].volume;
          if (data[i].volume >= VOL_MULT * (v / 20)) st.pend.push({ p0: i, level: mx });
        }
      }
    }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

function customStrategy(data, index, breakPointsParam, ichimokuParam, trendLinesParam, refineEntryPrice) {
  if (index < 260) return null;              // گرم‌شدن اندیکاتورها
  const st = __getState(data, index);
  const p = index - 1;                        // آخرین کندل کاملاً بسته‌شده
  __update(st, data, p);
  if (!st.sig[p]) return null;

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
