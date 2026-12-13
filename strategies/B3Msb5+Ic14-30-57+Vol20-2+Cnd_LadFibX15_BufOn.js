/**
 * @filename B3Msb5+Ic14-30-57+Vol20-2+Cnd_LadFibX15_BufOn.js
 * @description خرید روی شکست ساختار: کف بالاتر (پیوت ۵ کندلی) و اولین بسته‌شدن بالای سقف پیوتی بین دو کف؛ با فیلتر ایچیموکو (بالای ابر و Tenkan > Kijun)، حجم کندل شکست ≥ ۲ برابر میانگین و کندل تاییدی هم‌جهت با بدنه ≥ ۵۰٪. حد ضرر اولیه 3٪ + پلکان LadFib. (نسخه‌ی پلکان ۱.۵ برابر: همه‌ی movePercent و stopLossPercent پلکان LadFib در ۱.۵ ضرب شده تا برنده‌ها بیشتر ادامه بدهند.)
 *   تایم‌فریم پیشنهادی: 4h. ساختار فایل خودتان؛ فقط حد ضرر از 0.4 به 3٪ و فیلترهای حجم و کندل اضافه شده.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true
};

const STOP_LOSS_INITIAL = 3.0; // درصد حد ضرر ثابت اولیه
const PW = 5;            // نیم‌پهنای پیوت (کندل‌های چپ/راست)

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

function __ts(c) { const t = c.timestamp; return t instanceof Date ? t.getTime() : new Date(t).getTime(); }

function __newState(ref) {
  return {
    ref: ref, n: 0,
    e50: [], e200: [], rsi: [], atr: [], vsma: [], tenk: [], kij: [], midB: [],
    sTR: 0, gSum: 0, lSum: 0, ag: 0, al: 0, atrv: 0,
    ph: [], pl: []
  };
}

function __getState(data, index) {
  const key = '__strat_B3Msb5_Ic14_30_57_Vol20_2_Cnd_LadFibX15_BufOn_state';
  let st = globalThis[key];
  // ریست state فقط وقتی دیتاست عوض شده (فایل/نماد جدید) — طبق بخش ۳.۳ راهنما
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

function __mid(data, i, len) {
  let hi = -Infinity, lo = Infinity;
  for (let j = i - len + 1; j <= i; j++) { if (data[j].high > hi) hi = data[j].high; if (data[j].low < lo) lo = data[j].low; }
  return (hi + lo) / 2;
}

// اندیکاتورها را برای کندل‌های 0..upto (کاملاً بسته‌شده) افزایشی می‌سازد؛ مقدار i فقط از کندل‌های ≤ i است
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    const c = data[i].close;
    st.tenk[i] = i >= 13 ? __mid(data, i, 14) : NaN;
    st.kij[i] = i >= 29 ? __mid(data, i, 30) : NaN;
    st.midB[i] = i >= 56 ? __mid(data, i, 57) : NaN;
    if (i === 0) {
      st.e50[i] = c; st.e200[i] = c; st.rsi[i] = NaN; st.atr[i] = NaN; st.vsma[i] = NaN;
      continue;
    }
    st.e50[i]  = st.e50[i - 1]  + (2 / 51)  * (c - st.e50[i - 1]);
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (c - st.e200[i - 1]);
    const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    const ch = c - pc, gain = ch > 0 ? ch : 0, loss = ch < 0 ? -ch : 0;
    if (i <= 14) {
      st.sTR += tr; st.gSum += gain; st.lSum += loss;
      if (i === 14) { st.ag = st.gSum / 14; st.al = st.lSum / 14; st.atrv = st.sTR / 14; }
    } else {
      st.ag = (st.ag * 13 + gain) / 14;
      st.al = (st.al * 13 + loss) / 14;
      st.atrv = (st.atrv * 13 + tr) / 14;
    }
    st.rsi[i] = i >= 14 ? (st.al === 0 ? 100 : 100 - 100 / (1 + st.ag / st.al)) : NaN;
    st.atr[i] = i >= 14 ? st.atrv : NaN;
    if (i >= 19) { let v = 0; for (let j = i - 19; j <= i; j++) v += data[j].volume; st.vsma[i] = v / 20; }
    else st.vsma[i] = NaN;
    // پیوت‌ها: کندل k = i - PW فقط وقتی تأیید می‌شود که PW کندل بعد از آن بسته شده باشد (همه ≤ i)
    const k = i - PW;
    if (k >= PW) {
      let isH = true, isL = true;
      for (let j = k - PW; j <= k + PW; j++) {
        if (j === k) continue;
        if (j < k) { if (!(data[j].high < data[k].high)) isH = false; if (!(data[j].low > data[k].low)) isL = false; }
        else { if (!(data[j].high <= data[k].high)) isH = false; if (!(data[j].low >= data[k].low)) isL = false; }
      }
      if (isH) { st.ph.push({ i: k, v: data[k].high }); if (st.ph.length > 30) st.ph.shift(); }
      if (isL) { st.pl.push({ i: k, v: data[k].low });  if (st.pl.length > 30) st.pl.shift(); }
    }
  }
  if (upto + 1 > st.n) st.n = upto + 1;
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

// ابر ایچیموکو (14-30-57، جابه‌جایی ۳۰) در کندل p: فقط از مقادیر کندل p-30 و قبل‌تر
function __cloud(st, p) {
  const q = p - 30;
  if (q < 0) return null;
  const a = (st.tenk[q] + st.kij[q]) / 2, b = st.midB[q];
  if (!isFinite(a) || !isFinite(b)) return null;
  return { top: Math.max(a, b), bot: Math.min(a, b) };
}

function __signal(data, st, p) {
  const pl = st.pl, ph = st.ph;
  if (pl.length < 2 || ph.length < 1) return false;
  const L2 = pl[pl.length - 1], L1 = pl[pl.length - 2];
  if (!(L2.v > L1.v) || p - L2.i > 60) return false;
  let H = null;
  for (let k = ph.length - 1; k >= 0; k--) { if (ph[k].i > L1.i && ph[k].i < L2.i) { H = ph[k]; break; } }
  if (!H) return false;
  if (!(data[p].close > H.v && data[p - 1].close <= H.v)) return false;     // اولین کندل شکست
  const cl = __cloud(st, p);
  if (!cl) return false;
  // ── فیلترهای اضافه‌شده (فقط روی کندل بسته‌شده‌ی p): حجم ≥ ۲ برابر SMA20 حجم، و کندل هم‌جهت با بدنه ≥ ۵۰٪ دامنه ──
  if (!(data[p].volume >= 2.0 * st.vsma[p - 1])) return false;
  {
    const __rg = data[p].high - data[p].low;
    const __bd = (data[p].close - data[p].open) * (1);
    if (!(__rg > 0) || !(__bd >= 0.5 * __rg)) return false;
  }
  return data[p].close > cl.top && st.tenk[p] > st.kij[p];
}
