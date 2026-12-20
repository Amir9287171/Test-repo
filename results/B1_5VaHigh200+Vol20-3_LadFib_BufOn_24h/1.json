/**
 * @filename B1_5VaHigh200+Vol20-3_LadFib_BufOn.js
 * @description خرید روی شکست بالای ناحیه‌ی ارزش حجم (Value Area High): پروفایل حجم ۲۰۰ کندل قبل (۴۰ بازه‌ی قیمتی؛ حجم هر کندل روی قیمت نمونه‌ی (high+low+close)/3)، POC و ناحیه‌ی ۷۰٪ حجم که از POC به سمت طرف پرحجم‌تر گسترش می‌یابد؛ VAH بالای آن ناحیه است. ورود: اولین بسته‌شدن کندل صعودی بالای VAH با حجم ≥ ۳ برابر SMA20 حجم کندل قبل. حد ضرر اولیه 1.5٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 4h. استراتژی جدید (حجم‌محور). همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 1.5; // درصد حد ضرر ثابت اولیه
const N = 200;                  // پنجره‌ی پروفایل حجم
const BINS = 40;                // تعداد بازه‌های قیمتی
const VA_FRAC = 0.7;            // سهم حجم ناحیه‌ی ارزش
const VOL_MULT = 3.0;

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

function __newState(ref) { return { ref: ref }; }
function __getState(data, index) {
  const key = '__strat_B1_5VaHigh200_Vol20_3_LadFib_BufOn_state';
  let st = globalThis[key];
  if (!st || st.ref !== data) { st = globalThis[key] = __newState(data); }
  return st;
}

// VAH از پروفایل حجم کندل‌های p-N .. p-1 (بدون p)
function __vah(data, p) {
  let lo = Infinity, hi = -Infinity;
  for (let j = p - N; j < p; j++) { if (data[j].low < lo) lo = data[j].low; if (data[j].high > hi) hi = data[j].high; }
  if (!(hi > lo)) return NaN;
  const hist = new Array(BINS).fill(0); let tot = 0;
  for (let j = p - N; j < p; j++) {
    const tp = (data[j].high + data[j].low + data[j].close) / 3;
    let b = Math.floor((tp - lo) / (hi - lo) * BINS); if (b >= BINS) b = BINS - 1; if (b < 0) b = 0;
    hist[b] += data[j].volume; tot += data[j].volume;
  }
  if (!(tot > 0)) return NaN;
  let poc = 0; for (let b = 1; b < BINS; b++) if (hist[b] > hist[poc]) poc = b;
  let a = poc, bb = poc, acc = hist[poc];
  while (acc < VA_FRAC * tot && (a > 0 || bb < BINS - 1)) {
    const up = bb < BINS - 1 ? hist[bb + 1] : -1, dn = a > 0 ? hist[a - 1] : -1;
    if (up >= dn) { bb += 1; acc += up; } else { a -= 1; acc += dn; }
  }
  return lo + (hi - lo) * (bb + 1) / BINS;
}

function __signal(data, p) {
  if (p < N + 22) return false;
  const c = data[p], pc = data[p - 1];
  if (!(c.close > c.open)) return false;
  const vah = __vah(data, p);
  if (!isFinite(vah)) return false;
  if (!(c.close > vah && pc.close <= vah)) return false;                   // اولین بسته‌شدن بالای VAH
  let v = 0;
  for (let j = p - 20; j <= p - 1; j++) v += data[j].volume;
  if (!(c.volume >= VOL_MULT * (v / 20))) return false;                    // حجم
  return true;
}

function customStrategy(data, index, breakPointsParam, ichimokuParam, trendLinesParam, refineEntryPrice) {
  if (index < 260) return null;              // گرم‌شدن
  const p = index - 1;                        // آخرین کندل کاملاً بسته‌شده
  if (!__signal(data, p)) return null;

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
