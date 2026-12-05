/**
 * @filename S3Ic14-30-57+Ema50-200+Cnd_TLpP5-mT3-pR001_LadFib_BufOn.js
 * @description فروش با تایید ایچیموکو (14,30,57) و خط روند (pivotPeriod=5، minTouchPoints=3، precision=0.001)، به‌علاوه‌ی کندل تاییدی هم‌جهت با بدنه ≥ ۵۰٪ و EMA50 < EMA200. حد ضرر اولیه 3٪ + پلکان LadFib.
 *   تایم‌فریم پیشنهادی: 4h. منطق خط روند و ایچیموکو دقیقاً همان فایل خودتان است؛ فقط حد ضرر از 0.4 به 3٪ و فیلتر کندل و روند اضافه شده.
 */

const stopLossInitial = 0.4;

const ANALYSIS_CONFIG = {
  entryType: "nextCandle",
  breakTolerance: 0.02,
  trendLines: {
    pivotPeriod: 5,
    minTouchPoints: 3,
    minCandleDistance: 3,
    precision: 0.001
  },
  ichimoku: {
    enabled: true,
    tenkanPeriod: 14,
    kijunPeriod: 30,
    senkouBPeriod: 57,
    useCloudFilter: true,
    useTKCross: true,
    useChikou: false
  },
  enableSmartContinuation: true
};

const stopLossStages = [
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
  { movePercent: 50.2, stopLossPercent: 46.2 },
];

// ── فیلتر تاییدی اضافه‌شده (فقط روی کندل بسته‌شده‌ی index-1؛ ورود همچنان data[index].open) ──
//   کندل سیگنال هم‌جهت با معامله و بدنه‌اش ≥ ۵۰٪ دامنه + جهت روند EMA50/EMA200
const __EX_DIR = -1;          // +1 = BUY، -1 = SELL
const __EX_BODY = 0.5;
const __EX_USE_TREND = 1;
function __passExtra(data, p) {
  const c = data[p];
  const range = c.high - c.low;
  if (!(range > 0)) return false;
  const body = (c.close - c.open) * __EX_DIR;
  if (!(body > 0) || body < __EX_BODY * range) return false;
  if (__EX_USE_TREND) {
    let st = globalThis.__extraEma_S3Ic14_30_57_Ema50_200_Cnd_TLpP5_mT3_pR001_LadFib_BufOn;
    if (!st || st.ref !== data || st.n > p + 1) { st = globalThis.__extraEma_S3Ic14_30_57_Ema50_200_Cnd_TLpP5_mT3_pR001_LadFib_BufOn = { ref: data, n: 0, e50: 0, e200: 0 }; }
    for (let i = st.n; i <= p; i++) {
      const cl = data[i].close;
      if (i === 0) { st.e50 = cl; st.e200 = cl; } else { st.e50 += (2 / 51) * (cl - st.e50); st.e200 += (2 / 201) * (cl - st.e200); }
    }
    st.n = Math.max(st.n, p + 1);
    if (!(__EX_DIR * (st.e50 - st.e200) > 0)) return false;
  }
  return true;
}

function customStrategy(data, index, breakPointsParam, ichimokuParam, trendLinesParam, refineEntryPrice) {
  if (index < 61) return null;

  if (!globalThis.__state_S3Ic14_30_57_Ema50_200_Cnd_TLpP5_mT3_pR001_LadFib_BufOn || globalThis.__state_S3Ic14_30_57_Ema50_200_Cnd_TLpP5_mT3_pR001_LadFib_BufOn.dataRef !== data) {
    globalThis.__state_S3Ic14_30_57_Ema50_200_Cnd_TLpP5_mT3_pR001_LadFib_BufOn = { dataRef: data, brokenLines: new Set() };
  }

  // موتور از نسخه‌ی src_fixed_v2 ایچیموکو را خودش با آخرین کندل بسته‌شده (index-1) می‌دهد؛ اسنپ‌شات دستی لازم نیست (وگرنه ۲ کندل تأخیر می‌شد).
  const __prevIchimoku = ichimokuParam;
  const brokenLines = globalThis.__state_S3Ic14_30_57_Ema50_200_Cnd_TLpP5_mT3_pR001_LadFib_BufOn.brokenLines;

  const activeLines = trendLinesParam || getTrendLines();
  if (activeLines.length === 0) return null;

  if (!__prevIchimoku || __prevIchimoku.kumoTop === null || __prevIchimoku.kumoTop === undefined) return null;
  if (!__prevIchimoku.tenkan || !__prevIchimoku.kijun) return null;
  if (!__prevIchimoku.isPriceBelowCloud || __prevIchimoku.isTenkanAboveKijun) return null;

  const upLines = activeLines.filter(line => {
    const isUp = line.type === 'primaryUp' || line.type === 'manualUp';
    const slope = line.slope || ((line.endPrice - line.startPrice) / (line.endIndex - line.startIndex));
    return isUp && slope > 0;
  });
  if (upLines.length === 0) return null;

  const breaks = getBreakPointsAtCandle(index);
  if (!breaks || breaks.length === 0) return null;

  const downBreaks = breaks.filter(b => b.direction === 'down');
  if (downBreaks.length === 0) return null;

  // برای فروش، نزدیک‌ترین شکست به 0.12% (همان هدف)
  const TARGET = 0.12;
  let selectedLine = null;
  let bestDiff = Infinity;

  for (const breakInfo of downBreaks) {
    const line = upLines.find(l => l.id === breakInfo.lineId);
    if (!line) continue;
    if (brokenLines.has(line.id)) continue;

    const breakPrice = breakInfo.breakPrice;
    const lineValue = breakInfo.lineValueAtBreak;
    const diffPercent = ((lineValue - breakPrice) / lineValue) * 100; // برای فروش، درصد شکست رو به پایین

    if (Math.abs(diffPercent - TARGET) < Math.abs(bestDiff - TARGET)) {
      bestDiff = diffPercent;
      selectedLine = line;
    }
  }

  if (!selectedLine) return null;
  brokenLines.add(selectedLine.id);

  if (!__passExtra(data, index - 1)) return null;

  const entryPrice = data[index].open;
  const stopLoss = entryPrice * (1 + 3.0 / 100);

  return {
    signal: 'SELL',
    price: entryPrice,
    stopLoss: stopLoss,
    useStagedStopLoss: true,
    stopLossStages: stopLossStages
  };
}