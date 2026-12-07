/**
 * @filename S1_5FL+Vol20-3_LadFib_BufOn.js
 * @description فروش با الگوی Flag Limit (RTM): حرکت نزولی قوی (≥ ۳ ATR در ۸ کندل، کندل آخر نزولی) و سپس اولین برگشت به ناحیه‌ی ۳۸ تا ۶۲٪ همان حرکت با کندل واکنشی (نزولی)، وقتی حجم کندل حرکت ≥ 3 برابر میانگین ۲۰ کندل بوده. حد ضرر اولیه 1.5٪.
 * فقط SELL — حد ضرر ثابت اولیه 1.5٪ + حد ضرر پلکانی فیبوناچی تعدیل‌شده (LadFib)، بدون حد سود.
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ پیوت‌ها ۵ کندل بعد از کندل پیوت تأیید می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 * هشدار: آزمایشی (مفهوم RTM). در شبیه‌ساز نتیجه‌ی مثبت داشت ولی بیشترِ سود از یک ارز بود، پس لبه‌ی پایدار تأیید نشده.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 1.5; // درصد حد ضرر ثابت اولیه
const DIR = -1;                // فقط SELL (منطق در فضای آینه‌ای)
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

function H(d, i) { return DIR > 0 ? d[i].high : -d[i].low; }    // «سقف» در فضای آینه‌ای
function L(d, i) { return DIR > 0 ? d[i].low : -d[i].high; }    // «کف» در فضای آینه‌ای
function C(d, i) { return DIR * d[i].close; }
function O(d, i) { return DIR * d[i].open; }
function __ts(c) { const t = c.timestamp; return t instanceof Date ? t.getTime() : new Date(t).getTime(); }

function __newState(ref) {
  return { ref: ref, n: 0, e50: [], e200: [], atr: [], vsma: [], adx: [], tenk: [], kij: [], midB: [],
           sTR: 0, atrv: 0, sTRs: 0, sP: 0, sM: 0, dxSum: 0, adxv: NaN,
           e20: [], pk: undefined, curMax: -Infinity, prevMax: undefined, broke: false, ev: -1 };
}
function __getState(data, index) {
  const key = '__strat_S1_5FL_Vol20_3_LadFib_BufOn_state';
  let st = globalThis[key];
  // ریست state فقط وقتی دیتاست عوض شده (فایل/نماد جدید) — طبق بخش ۳.۳ راهنما
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}
function __maxH(d, a, b) { let m = -Infinity; for (let j = a; j <= b; j++) { const h = H(d, j); if (h > m) m = h; } return m; }
function __mid(d, i, len) {
  let hi = -Infinity, lo = Infinity;
  for (let j = i - len + 1; j <= i; j++) { if (H(d, j) > hi) hi = H(d, j); if (L(d, j) < lo) lo = L(d, j); }
  return (hi + lo) / 2;
}

// اندیکاتورها را برای کندل‌های 0..upto (کاملاً بسته‌شده) افزایشی می‌سازد؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  const d = data;
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    if (i === 0) { st.e50[i] = c; st.e200[i] = c; st.atr[i] = NaN; st.vsma[i] = NaN; st.adx[i] = NaN; st.tenk[i] = NaN; st.kij[i] = NaN; st.midB[i] = NaN; st.e20[i] = c; continue; }
    st.e50[i]  = st.e50[i - 1]  + (2 / 51)  * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    st.atr[i] = (i === 1 || !isFinite(st.atr[i - 1])) ? tr : st.atr[i - 1] + (tr - st.atr[i - 1]) / 14;   // ATR14 (آلفای 1/14)
    if (i >= 19) { let v = 0; for (let j = i - 19; j <= i; j++) v += data[j].volume; st.vsma[i] = v / 20; }
    else st.vsma[i] = NaN;
    
    st.e20[i] = st.e20[i - 1] + (2 / 21) * (c - st.e20[i - 1]);
    
    
    {   // RTM Flag Limit: حرکت قوی (≥ ۳ ATR در ۸ کندل)، سپس اولین برگشت به ناحیه‌ی ۳۸ تا ۶۲٪ حرکت با کندل واکنشی (فضای آینه‌ای)
      const a = st.atr[i - 1];
      if (i >= 30 && a > 0) {
        if (st.imp) {
          const m = st.imp;
          if (i - m.e > 15 || L(d, i) < m.lo) st.imp = null;
          else {
            const zhi = m.T - 0.38 * m.R, zlo = m.T - 0.62 * m.R;
            if (L(d, i) <= zhi) {
              if (C(d, i) > zlo && C(d, i) > O(d, i) && (VOL_MULT <= 0 || m.vm >= VOL_MULT)) st.ev = i;
              st.imp = null;
            }
          }
        }
        if (!st.imp && C(d, i) - C(d, i - 8) >= 3 * st.atr[i - 1] && C(d, i) > O(d, i)) {
          let T = -Infinity, lo = Infinity;
          for (let j = i - 8; j <= i; j++) { if (H(d, j) > T) T = H(d, j); if (L(d, j) < lo) lo = L(d, j); }
          st.imp = { T: T, lo: lo, R: T - lo, e: i, vm: st.vsma[i] > 0 ? data[i].volume / st.vsma[i] : 0 };
        }
      }
    }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

function __signal(data, st, p) {
  const d = data;
  if (st.ev !== p) return false;                                          // واکنش در ناحیه‌ی ۳۸ تا ۶۲٪ بعد از حرکت قوی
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
