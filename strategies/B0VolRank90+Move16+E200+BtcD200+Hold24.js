/**
 * @filename B0VolRank90+Move16+E200+BtcD200+Hold24.js
 * @description نسخه‌ی کم‌ریسک: مثل Move19 ولی حرکت ≥ ۱٫۶ برابر ATR٪ و فقط وقتی قیمت بالای EMA200 است و BTC بالای EMA روزانه‌ی ۲۰۰ است. ۱ ساعته، ۲۴ کندل نگه‌داری.
 * فقط BUY — بدون حد ضرر (stopLoss: null)، بدون پلکان، خروج زمانی holdBars=24 با close کندل (طبق بخش ۱۹ راهنمای نسخه‌ی ۳۴).
 * همه‌ی شرط‌ها فقط از کندل‌های ≤ index-1 ساخته می‌شوند؛ از data[index] فقط open خوانده می‌شود.
 * فرضیه: وقتی درصدرتبه‌ی نوسان (ATR14/close روی ۷۲۰ کندل) برای اولین بار بالای ۰٫۹ می‌رود و حرکت ۶ کندل اخیر قوی است، آلت‌ها در ۲۴ ساعت بعد به‌طور میانگین بالا می‌روند (مطالعه‌ی رویداد روی ۱۵ ارز گروه B و C).
 * هشدار: ریسک دم سنگین (بدترین معامله حدود ۲۵٪-) و اثر درون‌نمونه است.
 */
const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.001,
  enableSmartContinuation: true,
  bufferCandles: 800,                   // پنجره‌ی ۷۲۰ کندلی + گرم‌کردن ATR (بخش ۱۹.۵)
  holdBars: 24,                         // خروج زمانی: close کندل i+24
  onePositionPerSymbol: true,           // تا وقتی موقعیت باز است سیگنال جدید همان ارز نادیده گرفته شود
  useStagedStopLoss: false,
  commissionRoundTripPercent: 0.1,
  referenceSymbols: ["BTCUSDT"],        // ارز مرجع: BTC روزانه (بخش ۱۹.۴)
  referenceTimeframes: ["24h"],
  referenceWarmupDays: 750,             // EMA200 روزانه به تاریخچه‌ی بلند نیاز دارد
};

const RANK_WINDOW = 720;                // درصدرتبه‌ی نوسان نسبت به ۷۲۰ کندل قبل
const RANK_TH = 0.9;
const MOVE_BARS = 6;
const MOVE_MIN = 1.6;                // |بازده ۶ کندل| ≥ MOVE_MIN × ATR٪

function __newState(ref) { return { ref: ref, n: 0, atr: NaN, atrp: [], rank: [], e200: [], btcN: -1, btcEma: NaN }; }
function __getState(data, index) {
  const key = '__strat_B0VolRank90_Move16_E200_BtcD200_Hold24_state';
  let st = globalThis[key];
  // ریست state فقط وقتی دیتاست عوض شده (فایل/نماد جدید) — طبق بخش ۳.۳ راهنما
  if (!st || st.ref !== data || st.n > index) { st = globalThis[key] = __newState(data); }
  return st;
}

// ATR14 (آلفای 1/14)، ATR٪ و درصدرتبه‌ی ATR٪ روی ۷۲۰ کندل (مقایسه با ۷۱۹ کندل قبل) — افزایشی؛ مقدار i فقط از کندل‌های ≤ i
function __update(st, data, upto) {
  for (let i = st.n; i <= upto; i++) {
    if (i === 0) { st.atrp[i] = NaN; st.rank[i] = NaN; st.e200[i] = data[i].close; continue; }
    const h = data[i].high, l = data[i].low, pc = data[i - 1].close;
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    st.atr = (i === 1 || !isFinite(st.atr)) ? tr : st.atr + (tr - st.atr) / 14;
    st.atrp[i] = st.atr / data[i].close * 100;
    st.e200[i] = st.e200[i - 1] + (2 / 201) * (data[i].close - st.e200[i - 1]);
    if (i >= RANK_WINDOW) {
      let less = 0; const cur = st.atrp[i];
      for (let j = i - RANK_WINDOW + 1; j <= i - 1; j++) if (st.atrp[j] < cur) less++;
      st.rank[i] = less / (RANK_WINDOW - 1);
    } else st.rank[i] = NaN;
  }
  if (upto + 1 > st.n) st.n = upto + 1;
}

// BTC بالای EMA200 روزانه؟ (getReferenceCandles فقط کندل‌های کاملاً بسته‌شده را برمی‌گرداند؛ EMA فقط وقتی طول آرایه عوض شد دوباره حساب می‌شود)
function __btcBull(st) {
  const d = getReferenceCandles('BTCUSDT', '24h');
  if (!d || d.length < 200) return false;
  if (st.btcN !== d.length) {
    const k = 2 / 201; let ema = d[0].close;
    for (let i = 1; i < d.length; i++) ema = d[i].close * k + ema * (1 - k);
    st.btcEma = ema; st.btcN = d.length;
  }
  return d[d.length - 1].close > st.btcEma;
}

function customStrategy(data, index) {
  if (index < 735) return null;               // گرم‌کردن: ۷۲۰ کندل رتبه + ATR (بخش ۱۹.۵)
  const st = __getState(data, index);
  const p = index - 1;                        // کندل سیگنال (کاملاً بسته‌شده)؛ data[index] فقط open
  __update(st, data, p);
  const r = st.rank[p], rp = st.rank[p - 1];
  if (!(r >= RANK_TH && rp < RANK_TH)) return null;                             // اولین کندلی که رتبه‌ی نوسان از آستانه عبور می‌کند
  const ret = (data[p].close / data[p - MOVE_BARS].close - 1) * 100;
  if (!(Math.abs(ret) >= MOVE_MIN * st.atrp[p])) return null;                  // حرکت ۶ کندل اخیر (هر جهت) قوی نسبت به نوسان معمول
  if (!(data[p].close > st.e200[p])) return null;                                   // قیمت بالای EMA200 همین تایم‌فریم
  if (!__btcBull(st)) return null;                                                  // BTC بالای EMA روزانه‌ی ۲۰۰ (کندل‌های روزانه‌ی کاملاً بسته‌شده)
  const price = data[index].open;             // ورود با open کندل بعد از سیگنال
  if (!(price > 0)) return null;
  return { signal: 'BUY', price: price, stopLoss: null, useStagedStopLoss: false };
}
