/**
 * @filename B3VolMx100+Ema50-200+Cnd_LadFibX15_BufOn.js
 * @description خرید روی کندل صعودی (بسته‌شدن در ۲۰٪ بالا) با بیشترین حجم ۱۰۰ کندل اخیر و بدنه ≥ ۵۰٪ دامنه، وقتی EMA50 > EMA200. حد ضرر اولیه 3٪ + پلکان LadFib. (نسخه‌ی پلکان ۱.۵ برابر: همه‌ی movePercent و stopLossPercent پلکان LadFib در ۱.۵ ضرب شده تا برنده‌ها بیشتر ادامه بدهند.)
 *   تایم‌فریم پیشنهادی: 1h. ساختار فایل خودتان؛ فقط پنجره‌ی حجم از 50 به 100، آستانه‌ی بسته‌شدن از 0.7 به 0.8، فیلتر کندل و حد ضرر 3٪ تغییر کرده است.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = 1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)

// مجموعه‌ی پلکانی «فیبوناچی تعدیل‌شده» (LadFib) — طبق بخش ۶.۲.۰ راهنما
const LADFIB = [
  { movePercent: 0.6, stopLossPercent: 0.3 },
  { movePercent: 3.6, stopLossPercent: 2.85 },
  { movePercent: 6.3, stopLossPercent: 5.25 },
  { movePercent: 9.15, stopLossPercent: 7.5 },
  { movePercent: 12, stopLossPercent: 9.9 },
  { movePercent: 14.85, stopLossPercent: 12.3 },
  { movePercent: 17.7, stopLossPercent: 14.85 },
  { movePercent: 20.55, stopLossPercent: 17.4 },
  { movePercent: 23.4, stopLossPercent: 20.1 },
  { movePercent: 26.4, stopLossPercent: 22.95 },
  { movePercent: 29.4, stopLossPercent: 25.8 },
  { movePercent: 32.4, stopLossPercent: 28.65 },
  { movePercent: 35.55, stopLossPercent: 31.65 },
  { movePercent: 38.7, stopLossPercent: 34.65 },
  { movePercent: 41.85, stopLossPercent: 37.65 },
  { movePercent: 45, stopLossPercent: 40.8 },
  { movePercent: 48.3, stopLossPercent: 43.95 },
  { movePercent: 51.6, stopLossPercent: 47.1 },
  { movePercent: 54.9, stopLossPercent: 50.25 },
  { movePercent: 58.2, stopLossPercent: 53.4 },
  { movePercent: 61.5, stopLossPercent: 56.55 },
  { movePercent: 64.95, stopLossPercent: 59.7 },
  { movePercent: 68.4, stopLossPercent: 62.85 },
  { movePercent: 71.85, stopLossPercent: 66.15 },
  { movePercent: 75.3, stopLossPercent: 69.3 }
];

function H(d, i) { return DIR > 0 ? d[i].high : -d[i].low; }    // «سقف» در فضای آینه‌ای
function L(d, i) { return DIR > 0 ? d[i].low : -d[i].high; }    // «کف» در فضای آینه‌ای
function C(d, i) { return DIR * d[i].close; }
function O(d, i) { return DIR * d[i].open; }
function __ts(c) { const t = c.timestamp; return t instanceof Date ? t.getTime() : new Date(t).getTime(); }

function __newState(ref) {
  return { ref: ref, n: 0, e50: [], e200: [], atr: [], vsma: [], adx: [], tenk: [], kij: [], midB: [],
           sTR: 0, atrv: 0, sTRs: 0, sP: 0, sM: 0, dxSum: 0, adxv: NaN,
           e20: [], e12: [], e26: [], macd: [], sig: [], rsi: [], ag: 0, al: 0, pk: undefined, curMax: -Infinity, prevMax: undefined, broke: false, ev: -1 };
}
function __getState(data, index) {
  const key = '__strat_B3VolMx100_Ema50_200_Cnd_LadFibX15_BufOn_state';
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
    if (i === 0) { st.e50[i] = c; st.e200[i] = c; st.atr[i] = NaN; st.vsma[i] = NaN; st.adx[i] = NaN; st.tenk[i] = NaN; st.kij[i] = NaN; st.midB[i] = NaN; st.e20[i] = c; st.e12[i] = c; st.e26[i] = c; st.macd[i] = 0; st.sig[i] = 0; st.rsi[i] = NaN; continue; }
    st.e50[i]  = st.e50[i - 1]  + (2 / 51)  * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    if (i <= 14) { st.sTR += tr; if (i === 14) st.atrv = st.sTR / 14; }
    else st.atrv = (st.atrv * 13 + tr) / 14;
    st.atr[i] = i >= 14 ? st.atrv : NaN;
    if (i >= 19) { let v = 0; for (let j = i - 19; j <= i; j++) v += data[j].volume; st.vsma[i] = v / 20; }
    else st.vsma[i] = NaN;
    
    
    

    {   // اندیکاتورهای کمکی: EMA20، مکدی 12-26-9، RSI(2) وایلدر
      st.e20[i] = st.e20[i - 1] + (2 / 21) * (c - st.e20[i - 1]);
      st.e12[i] = st.e12[i - 1] + (2 / 13) * (c - st.e12[i - 1]);
      st.e26[i] = st.e26[i - 1] + (2 / 27) * (c - st.e26[i - 1]);
      st.macd[i] = st.e12[i] - st.e26[i];
      st.sig[i] = st.sig[i - 1] + (2 / 10) * (st.macd[i] - st.sig[i - 1]);
      const ch = c - pc, gain = ch > 0 ? ch : 0, loss = ch < 0 ? -ch : 0;
      st.ag = (st.ag * 1 + gain) / 2; st.al = (st.al * 1 + loss) / 2;
      st.rsi[i] = i >= 4 ? (st.al === 0 ? 100 : 100 - 100 / (1 + st.ag / st.al)) : NaN;
    }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

function __signal(data, st, p) {
  const d = data;
  if (p < 105) return false;
  const rg = H(d, p) - L(d, p);
  if (!(rg > 0 && C(d, p) > O(d, p) && (C(d, p) - L(d, p)) / rg >= 0.8)) return false;
  for (let j = p - 99; j <= p - 1; j++) if (data[j].volume >= data[p].volume) return false;   // حجم بیشترین در ۵۰ کندل اخیر
  if (!((C(d, p) - O(d, p)) >= 0.5 * rg)) return false;               // کندل تاییدی: بدنه ≥ ۵۰٪ دامنه (اضافه‌شده)
  if (!(DIR * (st.e50[p] - st.e200[p]) > 0)) return false;       // جهت روند: EMA50 نسبت به EMA200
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
