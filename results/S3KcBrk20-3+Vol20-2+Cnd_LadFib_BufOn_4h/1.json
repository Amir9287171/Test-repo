/**
 * @filename S3KcBrk20-3+Vol20-2+Cnd_LadFib_BufOn.js
 * @description فروش روی اولین بسته‌شدن زیر باند پایینی کلتنر (EMA20 - ۳ ATR14) با حجم ≥ ۲ برابر SMA20 حجم و کندل تاییدی نزولی با بدنه ≥ ۵۰٪. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 4h. ساختار فایل خودتان؛ ضریب باند از 2 به 3، شرط EMA50<EMA200 با فیلتر حجم و کندل جایگزین و حد ضرر از 0.4 به 3٪ تغییر کرده است.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const DIR = -1;                 // +1 = BUY، -1 = SELL (منطق در فضای آینه‌ای؛ SELL قرینه‌ی BUY است)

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
           e20: [], e12: [], e26: [], macd: [], sig: [], rsi: [], ag: 0, al: 0, pk: undefined, curMax: -Infinity, prevMax: undefined, broke: false, ev: -1 };
}
function __getState(data, index) {
  const key = '__strat_S3KcBrk20_3_Vol20_2_Cnd_LadFib_BufOn_state';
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
  if (!(isFinite(st.atr[p]) && isFinite(st.atr[p - 1]))) return false;
  const up = DIR * st.e20[p] + 3 * st.atr[p], upP = DIR * st.e20[p - 1] + 3 * st.atr[p - 1];
  if (!(C(d, p) > up && C(d, p - 1) <= upP)) return false;                     // اولین بسته‌شدن بالای باند EMA20 + ۲ ATR
  if (!(data[p].volume >= 2.0 * st.vsma[p - 1])) return false;                   // حجم کندل سیگنال ≥ ۲ برابر SMA20 حجم (جایگزین فیلتر روند)
  {
    const __rg = H(d, p) - L(d, p);
    if (!(__rg > 0 && C(d, p) > O(d, p) && (C(d, p) - O(d, p)) >= 0.5 * __rg)) return false;   // کندل تاییدی: بدنه ≥ ۵۰٪ دامنه
  }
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
