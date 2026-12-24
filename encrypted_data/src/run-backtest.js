console.log('✅ نسخه نهایی – با پشتیبانی از ادامه‌دهی بین فایل‌ها');

// ==================== حالت batch خطوط روند ====================
// این مسیر قبلاً با VERIFY_BATCH_EQUIVALENCE=true روی داده‌ی واقعی تایید شده
// (خروجی batch و incremental دقیقاً یکسان بود)، پس از این به بعد همیشه batch
// روشن است و verify (که هر دو روش را موازی اجرا می‌کند و کند است) خاموش.
process.env.USE_BATCH_TRENDLINES = 'true';
process.env.VERIFY_BATCH_EQUIVALENCE = 'false';

const fs = require('fs');

const path = require('path');

const crypto = require('crypto');

const Papa = require('papaparse');



// ====================== تنظیمات لاگ ======================

const LOG_DIR = path.join(process.cwd(), 'logs');

if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const LOG_FILE = path.join(LOG_DIR, 'backtest.log');



function log(msg, level = 'INFO') {

    const timestamp = new Date().toISOString();

    const line = `[${timestamp}] [${level}] ${msg}`;

    console.log(line);

    try {

        fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');

    } catch (e) {

        console.error('❌ نمی‌توان در فایل لاگ نوشت:', e.message);

    }

}



// ====================== آرگومان‌های ورودی ======================

const argv = process.argv.slice(2);

const getArg = (name) => {

    const i = argv.indexOf(name);

    return i !== -1 ? argv[i + 1] : null;

};



const strategyFile = getArg('--strategy-file');

const startIndex = parseInt(getArg('--start-index') || '0');

const chunkSize  = parseInt(getArg('--chunk-size') || '50');

const dataDir    = getArg('--data-dir') || path.join(process.cwd(), 'data');

// پوشه‌ی داده‌ی ارز مرجع (مثلاً BTCUSDT)؛ اگر داده نشود همان --data-dir
const refDataDir = getArg('--ref-data-dir') || dataDir;

const maxContinuationFiles = parseInt(getArg('--max-continuation') || '3');

const aggregatedRepoDir = getArg('--aggregated-repo-dir') || process.env.AGGREGATED_REPO_DIR || process.cwd();

// اضافه شد: پارامتردهی به واگرایی از طریق CLI — دقیقاً برای همان نیازی که خطوط روند
// از طریق ANALYSIS_CONFIG.trendLines در فایل استراتژی دارند، اما چون هدف اینجا اسکن
// خودکارِ صدها ترکیب پارامتر روی چند نماد/ماه است، اجازه دادن به override از طریق
// آرگومان‌های خط فرمان (بدون نیاز به ساختن/ویرایش فایل استراتژی برای هر ترکیب) لازم بود.
// --divergence-config یک رشته JSON با هر کلیدی از DIVERGENCE_CONFIG (مثلاً PIVOT_PERIOD،
// RSI_PERIOD، LOOKBACK_PIVOTS، ...) می‌پذیرد. --divergence-config-file مسیر یک فایل JSON
// معادل است (برای config های طولانی که در CLI جا نمی‌شوند). اگر هیچ‌کدام داده نشوند،
// رفتار دقیقاً مثل قبل است (پیش‌فرض‌های DIVERGENCE_CONFIG داخل divergence-detector.js).
const divergenceConfigCliRaw = getArg('--divergence-config');
const divergenceConfigCliFile = getArg('--divergence-config-file');
const divergenceIndicatorsCli = getArg('--divergence-indicators'); // مثلاً "RSI" یا "RSI,MACD"

// اضافه شد: امکان اجرای فقط زیرمجموعه‌ای از تایم‌فریم‌ها (مثلاً فقط "4h,24h") — برای گام
// استثنایی بکتست‌گیری از تایم‌فریم‌های تازه‌اضافه‌شده روی استراتژی‌هایی که تایم‌فریم‌های
// قدیمی‌شان از قبل کامل شده. اگر داده نشود، رفتار قبلی (همه‌ی تایم‌فریم‌ها) حفظ می‌شود.
const timeframesOnlyCli = getArg('--timeframes-only');
const timeframesOnlyFilter = timeframesOnlyCli
    ? timeframesOnlyCli.split(',').map(s => s.trim()).filter(Boolean)
    : null;

let divergenceConfigCli = null;
if (divergenceConfigCliFile) {
    try {
        divergenceConfigCli = JSON.parse(fs.readFileSync(divergenceConfigCliFile, 'utf8'));
    } catch (err) {
        log(`❌ خواندن/پارس --divergence-config-file شکست خورد: ${err.message}`, 'ERROR');
        process.exit(1);
    }
} else if (divergenceConfigCliRaw) {
    try {
        divergenceConfigCli = JSON.parse(divergenceConfigCliRaw);
    } catch (err) {
        log(`❌ پارس JSON مقدار --divergence-config شکست خورد: ${err.message}`, 'ERROR');
        process.exit(1);
    }
}



log(`شروع run-backtest.js با آرگومان‌ها: strategyFile=${strategyFile}, startIndex=${startIndex}, chunkSize=${chunkSize}, dataDir=${dataDir}, maxContinuation=${maxContinuationFiles}, aggregatedRepoDir=${aggregatedRepoDir}, timeframesOnly=${timeframesOnlyFilter ? timeframesOnlyFilter.join(',') : 'همه'}`);



if (!strategyFile || !fs.existsSync(strategyFile)) {

    log('فایل استراتژی وجود ندارد.', 'ERROR');

    process.exit(0);

}



// ====================== حالت REPLAY (بازپخش ورودی‌های ثابت) ======================
// با --replay-manifest <فایل> --replay-variant <نام واریانت>: فایل استراتژی (--strategy-file) همان استراتژی پایه است
// و پارامترهای واریانت (پلکان جدید / آفست ورود / حداکثر انتظار) از manifest خوانده می‌شود.
// نتایج با «نام واریانت» ذخیره می‌شوند (results/<variant>_<tf>/...)، نه نام استراتژی پایه.
const replayManifestPath = getArg('--replay-manifest');
const replayVariantKey = getArg('--replay-variant');
const isReplay = !!(replayManifestPath && replayVariantKey);
let replayVariant = null;
if (isReplay) {
    try {
        const man = JSON.parse(fs.readFileSync(replayManifestPath, 'utf8'));
        replayVariant = man && man.variants ? man.variants[replayVariantKey] : null;
    } catch (err) {
        log(`❌ خواندن replay manifest ناموفق بود (${replayManifestPath}): ${err.message}`, 'CRITICAL');
        process.exit(1);
    }
    if (!replayVariant) {
        log(`❌ واریانت ${replayVariantKey} در ${replayManifestPath} نیست.`, 'CRITICAL');
        process.exit(1);
    }
}
const strategyName = isReplay ? replayVariant.key : path.basename(strategyFile, '.js');

const strategyCode = fs.readFileSync(strategyFile, 'utf8');

log(`استراتژی ${strategyName} با طول ${strategyCode.length} کاراکتر خوانده شد.`);



// ====================== تشخیص استراتژی معکوس (_INVERSE) ======================

// اگر نام فایل استراتژی با _INVERSE تمام شود، به‌جای بکتست معمولی روی کل داده‌ها،

// باید یک بکتست معکوس هدفمند (فقط روی زمان‌های ورود معاملات نسخه‌ی اصلی) اجرا شود.

const isInverseStrategy = !isReplay && /_INVERSE$/.test(strategyName);

const baseStrategyName = isInverseStrategy ? strategyName.replace(/_INVERSE$/, '') : (isReplay ? replayVariant.baseKey : null);

if (isInverseStrategy) {

    log(`🔁 استراتژی معکوس شناسایی شد: ${strategyName} (نسخه‌ی اصلی: ${baseStrategyName})`);

}

// ====================== تایم‌فریم‌های بدون معامله در نسخه‌ی اصلی (حالت معکوس) ======================
// اگر نسخه‌ی اصلی در یک تایم‌فریم هیچ معامله‌ای نداشته باشد (مثلاً NYFib روی 4h و 24h چون
// MAX_INTERVAL_MIN=60)، مرحله‌ی یکپارچه‌سازی برای آن فایل _trades.enc نمی‌سازد و اسمش را
// (به شکل <strategy>_<tf>) در no_trades.flag ریشه‌ی aggregated-repo-dir می‌نویسد.
// در این حالت معکوس هم هیچ معامله‌ای نخواهد داشت؛ پس آن تایم‌فریم کاملاً رد می‌شود
// (نه اجرا و نه در manifest) و این «فایل گم‌شده» حساب نمی‌شود.
// اگر فایل _trades.enc نباشد و در no_trades.flag هم ثبت نشده باشد، همان خطای CRITICAL قبلی می‌ماند.
const baseNoTradesTfs = new Set();
function isBaseTfWithoutTrades(tfLabel) {
    return (isInverseStrategy || isReplay) && baseNoTradesTfs.has(tfLabel);
}
if (isInverseStrategy) {
    const noTradesFlagPath = path.join(aggregatedRepoDir, 'no_trades.flag');
    try {
        if (fs.existsSync(noTradesFlagPath)) {
            const prefix = `${baseStrategyName}_`;
            for (const rawLine of fs.readFileSync(noTradesFlagPath, 'utf8').split(/\r?\n/)) {
                const name = rawLine.trim();
                if (!name.startsWith(prefix)) continue;
                const tf = name.slice(prefix.length);
                if (/^(1m|5m|15m|30m|1h|4h|24h)$/.test(tf)) baseNoTradesTfs.add(tf);
            }
            log(`📄 no_trades.flag خوانده شد. تایم‌فریم‌های بدون معاملهٔ نسخه‌ی اصلی (${baseStrategyName}): ${baseNoTradesTfs.size ? [...baseNoTradesTfs].join(', ') : 'هیچ'}`);
        } else {
            log(`⚠️ فایل no_trades.flag در ${aggregatedRepoDir} یافت نشد؛ هیچ تایم‌فریمی رد نمی‌شود.`, 'WARN');
        }
    } catch (err) {
        log(`⚠️ خواندن no_trades.flag ناموفق بود (${err.message}); هیچ تایم‌فریمی رد نمی‌شود.`, 'WARN');
    }
}



if (isReplay) {
    // replay: ورودی‌ها از فایل یکپارچه‌ی استراتژی پایه (aggregated/<base>_<tf>/<base>_<tf>_trades.enc) می‌آیند.
    // تایم‌فریمی که این فایل را ندارد یعنی پایه در آن معامله‌ای نداشته؛ کاملاً رد می‌شود (نه اجرا، نه manifest).
    const __allTfs = ['1m', '5m', '15m', '30m', '1h', '4h', '24h'];
    for (const tfl of __allTfs) {
        const d = `${baseStrategyName}_${tfl}`;
        if (!fs.existsSync(path.join(aggregatedRepoDir, 'aggregated', d, `${d}_trades.enc`))) baseNoTradesTfs.add(tfl);
    }
    const __wanted = ['5m', '15m', '30m', '1h', '4h', '24h'].filter(t => !timeframesOnlyFilter || timeframesOnlyFilter.includes(t));
    const __usable = __wanted.filter(t => !baseNoTradesTfs.has(t));
    log(`🔁 REPLAY: واریانت=${strategyName} | پایه=${baseStrategyName} | پلکان=${replayVariant.ladder ? replayVariant.ladder.name : 'خود استراتژی'} | آفست ورود=${replayVariant.offsetPercent}% | انتظار=${replayVariant.maxWaitMinutes} کندل ۱ دقیقه‌ای`);
    log(`📄 replay: تایم‌فریم‌های بدون فایل یکپارچه‌ی ورودی (رد می‌شوند): ${[...baseNoTradesTfs].filter(t => __wanted.includes(t)).join(', ') || 'هیچ'}`);
    if (__usable.length === 0) {
        log(`❌ برای استراتژی پایه ${baseStrategyName} در هیچ‌کدام از تایم‌فریم‌های درخواستی فایل یکپارچه‌ی ورودی‌ها در ${path.join(aggregatedRepoDir, 'aggregated')} نیست؛ ابتدا بکتست عادی آن باید کامل و یکپارچه شود.`, 'CRITICAL');
        process.exit(1);
    }
}
// ====================== بارگذاری ماژول‌های اصلی ======================

const corePath = path.join(__dirname, 'backtest-core.js');

const divPath = path.join(__dirname, 'divergence-detector.js');

if (!fs.existsSync(corePath)) {

    log('backtest-core.js پیدا نشد.', 'ERROR');

    process.exit(1);

}

const backtestCore = require(corePath);

let divergenceDetector = null;

if (fs.existsSync(divPath)) divergenceDetector = require(divPath);

else log('divergence-detector.js یافت نشد.', 'WARN');



// ====================== استخراج ANALYSIS_CONFIG ======================

log('در حال استخراج ANALYSIS_CONFIG از استراتژی...');

function extractAnalysisConfig(code) {

    try {

        const fn = new Function(`

            ${code}

            if (typeof ANALYSIS_CONFIG === 'undefined') {

                throw new Error('ANALYSIS_CONFIG not found');

            }

            return ANALYSIS_CONFIG;

        `);

        const config = fn();

        if (!config || typeof config !== 'object') {

            throw new Error('ANALYSIS_CONFIG is not an object');

        }

        return config;

    } catch (err) {

        log('❌ خطا در استخراج ANALYSIS_CONFIG: ' + err.message, 'ERROR');

        throw err;

    }

}



let analysisConfig;

try {

    analysisConfig = extractAnalysisConfig(strategyCode);

    log('✅ ANALYSIS_CONFIG با موفقیت بارگذاری شد:\n' + JSON.stringify(analysisConfig, null, 2));

} catch (err) {

    log('❌ استخراج ANALYSIS_CONFIG ناموفق بود. برنامه متوقف می‌شود.', 'CRITICAL');

    process.exit(1);

}



// ====================== تشخیص نیازمندی‌ها ======================

// اصلاح باگ: تشخیص نیازمندی‌ها قبلاً روی کل متن فایل انجام می‌شد؛ پس صرفِ وجود نام «ichimokuParam» در
// امضای تابع customStrategy (یا در کامنت) باعث می‌شد استراتژی‌هایی که اصلاً از ایچیموکو استفاده نمی‌کنند
// با «نیاز به ایچیموکو» و exit(1) متوقف شوند و چانک‌هایشان برای همیشه ناقص بماند.
// حالا کامنت‌ها و لیست پارامترهای customStrategy قبل از تشخیص حذف می‌شوند.
const strategyCodeForDetection = strategyCode
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\/\/[^\n'"`]*$/gm, '')
    .replace(/function\s+customStrategy\s*\([^)]*\)/, 'function customStrategy()');
const needsTrendLines = /getTrendLines/.test(strategyCodeForDetection);

const needsIchimoku = /ichimokuParam/.test(strategyCodeForDetection);

const needsDivergence = /getDivergenceSignals/.test(strategyCodeForDetection);

log(`نیازمندی‌ها: trendLines=${needsTrendLines}, ichimoku=${needsIchimoku}, divergence=${needsDivergence}`);



if (needsTrendLines && !analysisConfig.trendLines) {

    log('❌ استراتژی به خطوط روند نیاز دارد اما ANALYSIS_CONFIG.trendLines تنظیم نشده است.', 'ERROR');

    process.exit(1);

}

if (needsIchimoku && !analysisConfig.ichimoku) {

    log('❌ استراتژی به ایچیموکو نیاز دارد اما ANALYSIS_CONFIG.ichimoku تنظیم نشده است.', 'ERROR');

    process.exit(1);

}

if (needsDivergence && !divergenceDetector) {

    log('❌ استراتژی از getDivergenceSignals() استفاده می‌کند اما divergence-detector.js یافت نشد.', 'ERROR');

    process.exit(1);

}



// ====================== اعتبارسنجی پارامترهای اجباری حالت ورود ======================

// entryType و breakTolerance اجباری‌اند و هیچ مقدار پیش‌فرضی برای آن‌ها در نظر گرفته نمی‌شود.

const VALID_ENTRY_TYPES = ['nextCandle', 'openBreak'];

const entryType = analysisConfig.entryType;

const breakTolerance = analysisConfig.breakTolerance;



if (!VALID_ENTRY_TYPES.includes(entryType)) {

    log(`❌ ANALYSIS_CONFIG.entryType نامعتبر یا تعریف‌نشده است: ${JSON.stringify(entryType)}. مقادیر مجاز: ${VALID_ENTRY_TYPES.join(' یا ')}.`, 'ERROR');

    process.exit(1);

}



if (typeof breakTolerance !== 'number' || !isFinite(breakTolerance) || breakTolerance <= 0) {

    log(`❌ ANALYSIS_CONFIG.breakTolerance نامعتبر یا تعریف‌نشده است: ${JSON.stringify(breakTolerance)}. باید یک عدد اعشاری مثبت باشد (مثلاً 0.001).`, 'ERROR');

    process.exit(1);

}



log(`✅ حالت ورود: entryType=${entryType}, breakTolerance=${breakTolerance}`);

// ====================== خروج زمانی / یک موقعیت برای هر ارز / حد ضرر اختیاری / ارز مرجع ======================
// همه‌ی این کلیدها در ANALYSIS_CONFIG اختیاری‌اند؛ اگر نباشند رفتار موتور مثل قبل است.
//   holdBars                     : خروج زمانی با close کندلِ «ورود + holdBars - 1» (عدد صحیح >= 2)
//   onePositionPerSymbol         : true → تا وقتی موقعیت یک ارز باز است سیگنال جدید همان ارز نادیده گرفته شود
//   commissionRoundTripPercent   : کارمزد کل هر معامله (ورود + خروج، ٪). پیش‌فرض 0.1 (یعنی 0.05٪ برای هر طرف)
//   defaultPositionPercent       : سایز (٪ سرمایه‌ی اولیه) برای سیگنال بدون stopLoss و بدون riskBasisPercent (پیش‌فرض 10)
//   useStagedStopLoss            : false → پلکان به‌طور کلی خاموش (پیش‌فرض true مثل قبل)
//   bufferCandles                : تعداد کندل بافر بین فایل‌ها (پیش‌فرض 720). نیازمند enableSmartContinuation: true
//   referenceSymbols             : مثلاً ['BTCUSDT'] → در استراتژی getReferenceCandles('BTCUSDT', tf)
//   referenceTimeframes          : تایم‌فریم‌های اضافه‌ی مرجع (مثلاً ['24h'])؛ تایم‌فریم جاری همیشه هست
//   referenceWarmupDays          : چند روز قبل از شروع هر فایل برای ارز مرجع بارگذاری شود (پیش‌فرض 750)
const holdBarsConfig = (analysisConfig.holdBars === undefined || analysisConfig.holdBars === null) ? null : analysisConfig.holdBars;
if (holdBarsConfig !== null && (!Number.isInteger(holdBarsConfig) || holdBarsConfig < 2)) {
    log(`❌ ANALYSIS_CONFIG.holdBars نامعتبر است: ${JSON.stringify(holdBarsConfig)}. باید عدد صحیح >= 2 باشد.`, 'ERROR');
    process.exit(1);
}
const onePositionPerSymbolConfig = analysisConfig.onePositionPerSymbol === true;
const commissionRoundTripConfig = (typeof analysisConfig.commissionRoundTripPercent === 'number' && analysisConfig.commissionRoundTripPercent >= 0)
    ? analysisConfig.commissionRoundTripPercent
    : 0.1;
const commissionPerSideConfig = commissionRoundTripConfig / 2; // موتور کارمزد را «برای هر طرف» می‌گیرد
const defaultPositionPercentConfig = (typeof analysisConfig.defaultPositionPercent === 'number' && analysisConfig.defaultPositionPercent > 0)
    ? analysisConfig.defaultPositionPercent
    : 10;
const bufferCandlesConfig = (Number.isInteger(analysisConfig.bufferCandles) && analysisConfig.bufferCandles >= 20)
    ? analysisConfig.bufferCandles
    : 720;
const referenceSymbolsConfig = Array.isArray(analysisConfig.referenceSymbols) ? analysisConfig.referenceSymbols.map(String) : [];
const referenceTimeframesConfig = Array.isArray(analysisConfig.referenceTimeframes) ? analysisConfig.referenceTimeframes.map(String) : [];
const referenceWarmupDaysConfig = (typeof analysisConfig.referenceWarmupDays === 'number' && analysisConfig.referenceWarmupDays > 0)
    ? analysisConfig.referenceWarmupDays
    : 750;
log(`✅ خروج زمانی: holdBars=${holdBarsConfig} | یک موقعیت برای هر ارز: ${onePositionPerSymbolConfig} | کارمزد کل هر معامله: ${commissionRoundTripConfig}% | بافر: ${bufferCandlesConfig} کندل | ارز مرجع: ${referenceSymbolsConfig.join(',') || 'ندارد'}`);
if (analysisConfig.bufferCandles !== undefined && analysisConfig.enableSmartContinuation !== true) {
    log('⚠️ ANALYSIS_CONFIG.bufferCandles داده شده اما enableSmartContinuation: true نیست؛ بافر الحاق نمی‌شود.', 'WARN');
}



// ====================== بافر خودکار ادامه‌دهی بین فایل‌ها ======================

// اگر true باشد، بین پردازش فایل‌های متوالی (برای هر تایم‌فریم)، ۲۵٪ انتهای فایل قبلی

// به‌صورت خودکار (بدون نیاز به پارامتر جدید در استراتژی) به ابتدای فایل بعدی الحاق

// می‌شود تا اندیکاتورهای دوره‌بلند در ابتدای فایل جدید دچار نقص نشوند.

const enableSmartContinuation = analysisConfig.enableSmartContinuation === true;

log(`✅ بافر خودکار ادامه‌دهی (enableSmartContinuation): ${enableSmartContinuation}`);



// ====================== انتخاب فایل‌ها بر اساس رنج ======================

function getFileNamesByRange(dataDir, startIndex, count) {

    // ⚠️ رفع باگ: قبلاً این تابع مستقلاً fs.readdirSync + مرتب‌سازی فقط-تاریخ را
    // دوباره پیاده می‌کرد (کد تکراری با getPreviousFileNames/sortedDatedFiles
    // بالاتر). حالا همان تابع مشترک sortedDatedFiles با ترتیب قطعی (تاریخ، سپس
    // نام فایل) استفاده می‌شود تا «چانک N» همیشه دقیقاً همان ۱۰۰ فایل را نشان
    // بدهد — چه در این اجرای run-backtest.js، چه در getPreviousFileNames.
    const dated = sortedDatedFiles(dataDir);

    if (startIndex >= dated.length) {

        log(`ایندکس ${startIndex} خارج از محدوده است. تعداد فایل‌ها: ${dated.length}`);

        return [];

    }

    return dated.slice(startIndex, startIndex + count).map(x => x.file);

}



const fileNames = getFileNamesByRange(dataDir, startIndex, chunkSize);

if (fileNames.length === 0) {

    log('هیچ فایلی برای پردازش یافت نشد. خروج.');

    process.exit(0);

}

log(`این چانک شامل ${fileNames.length} فایل است: ${fileNames.join(', ')}`);



// ====================== بافر اولیه (look-back) برای اولین فایل چانک ======================
// وقتی startIndex > 0 است یعنی این چانک ادامه‌ی چانک‌های قبلی‌ست و فایل‌های قبل از آن
// در دیتاست وجود دارند. previousTfDataMap فقط بین فایل‌های داخل همین چانک بافر ۷۲۰
// کندلی رد و بدل می‌کند، پس بدون این بخش، اولین فایل هر چانک (به‌جز چانک صفر) با
// بافر خالی شروع می‌شود و اندیکاتورهای دوره‌بلند (SMA200 و مشابه) در ابتدای آن فایل
// غلط محاسبه می‌شوند. اینجا ۷۵ فایل خام قبل از این چانک (بر اساس ترتیب تاریخ، همان
// ترتیبی که getFileNamesByRange استفاده می‌کند) بارگذاری و برای هر ۶ تایم‌فریم
// ریسمپل می‌شوند و آخرین ۷۲۰ کندل هر تایم‌فریم نگه داشته می‌شود. این کار فقط یک‌بار
// در ابتدای چانک انجام می‌شود، نه به ازای هر فایل.

const PRELOAD_LOOKBACK_FILES = 75;
const FIXED_BUFFER_CANDLES_PRELOAD = bufferCandlesConfig;
// ۱ دقیقه فقط وقتی فعال می‌شود که یا خود استراتژی در ANALYSIS_CONFIG بنویسد
// includeTimeframe1m: true، یا صراحتاً در timeframes_filter آمده باشد.
// در غیر این صورت رفتار قبلی (5m به بالا) بدون هیچ تغییری باقی می‌ماند.
const INCLUDE_1M = !!(
    (timeframesOnlyFilter && timeframesOnlyFilter.includes('1m')) ||
    (analysisConfig && analysisConfig.includeTimeframe1m === true)
);
if (INCLUDE_1M) log('⏱️ تایم‌فریم 1m فعال است (از ANALYSIS_CONFIG.includeTimeframe1m یا timeframes_filter).');
const PRELOAD_TF_CONFIG = [
    ...(INCLUDE_1M ? [{ label: '1m', minutes: 1 }] : []),
    { label: '5m', minutes: 5 },
    { label: '15m', minutes: 15 },
    { label: '30m', minutes: 30 },
    { label: '1h', minutes: 60 },
    { label: '4h', minutes: 240 },
    { label: '24h', minutes: 1440 },
];

// ⚠️ رفع باگ (چند نماد در یک چانک): استخراج نماد از نام فایل، دقیقاً هم‌فرمت با
// symbolKey که پایین‌تر برای هر فایل در حلقه‌ی اصلی محاسبه می‌شود (مثلاً
// "BTCUSDT-1m" از "BTCUSDT-1m-2018-01-01_2018-01-10.csv").
// ⚠️ رفع باگ (سکوت در برابر خطای فایل‌به‌فایل): قبلاً وقتی یک فایل خالی بود یا
// پردازشش استثنا می‌داد، فقط یک لاگ WARN/ERROR در کنسول چاپ می‌شد و ادامه
// می‌داد — بدون این‌که results.enc آن فایل/تایم‌فریم هرگز نوشته شود. چون این
// جاب با موفقیت (exit code صفر) تمام می‌شود، استپ «۶. ذخیره لاگ خطا» در
// backtest.yml که فقط با if: failure() اجرا می‌شود هرگز فعال نمی‌شد؛ یعنی
// این خطا هیچ‌جا به‌جز لاگ خام همان جاب دیده نمی‌شد و آن فایل/چانک برای همیشه،
// در هر تلاش مجدد، دوباره «ناقص» می‌ماند بدون این‌که کسی متوجه دلیلش شود.
// این تابع یک مارکر ساده در errors/ می‌نویسد تا در همان مسیر معمولیِ
// جمع‌آوری/آپلود خطاها قابل مشاهده باشد.
function recordFileError(strategyNameArg, startIndexArg, fileName, tfLabel, reason) {
    try {
        const errorsDir = path.join(process.cwd(), 'errors');
        fs.mkdirSync(errorsDir, { recursive: true });
        const safeFile = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const safeTf = tfLabel ? `_${tfLabel}` : '';
        const marker = path.join(errorsDir, `SKIP_${strategyNameArg}_${startIndexArg}_${safeFile}${safeTf}.json`);
        fs.writeFileSync(marker, JSON.stringify({
            strategy: strategyNameArg,
            startIndex: startIndexArg,
            fileName,
            tfLabel: tfLabel || null,
            reason,
            at: new Date().toISOString()
        }, null, 2), 'utf8');
    } catch (e) {
        log(`⚠️ نوشتن مارکر خطا برای ${fileName} ممکن نشد: ${e.message}`, 'WARN');
    }
}

function symbolOfFile(fileName) {
    return path.basename(fileName, path.extname(fileName)).split('-').slice(0, 2).join('-');
}

// ⚠️ رفع باگ (ترتیب غیرقطعی): قبلاً مرتب‌سازی فقط بر اساس تاریخ بود
// (a.date.localeCompare(b.date))؛ برای فایل‌های هم‌تاریخ از نمادهای مختلف
// (که در این دیتاست همیشه پیش می‌آید، چون هر نماد برای همان بازه‌ی تاریخی یک
// فایل دارد)، ترتیب نهایی به ترتیب fs.readdirSync (که در سطح سیستم‌عامل
// تضمین‌شده نیست) وابسته می‌ماند. یعنی "چانک N" حتی بین دو اجرای متوالی روی
// همان چک‌اوت هم می‌توانست تئوریاً عوض شود. حالا با افزودن نام فایل به‌عنوان
// معیار دوم، ترتیب کاملاً قطعی و تکرارپذیر است.
function sortedDatedFiles(dataDir) {
    const allFiles = fs.readdirSync(dataDir).filter(f => f.endsWith('.csv'));
    const dated = allFiles.map(f => {
        const m = f.match(/(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})\.csv$/);
        return { file: f, date: m ? m[1] : null };
    }).filter(x => x.date !== null);
    dated.sort((a, b) => a.date.localeCompare(b.date) || a.file.localeCompare(b.file));
    return dated;
}

function getPreviousFileNames(dataDir, startIndex, lookbackCount) {
    const dated = sortedDatedFiles(dataDir);
    const fromIdx = Math.max(0, startIndex - lookbackCount);
    return dated.slice(fromIdx, startIndex).map(x => x.file);
}

// ⚠️ رفع باگ (اختلاط بافر بین نمادها): بافر ۷۲۰-کندلی previousTfDataMap فقط
// بر اساس تایم‌فریم نگه‌داری می‌شد، نه نماد. چون فایل‌های چانک بر اساس تاریخ
// (نه نماد) مرتب‌اند، وقتی چانک شامل چند نماد باشد (مثلاً BTCUSDT سپس ETHUSDT
// با تاریخ یکسان)، کندل‌های انتهای BTCUSDT به اشتباه به‌عنوان «بافر قبلی»
// وارد محاسبه‌ی اندیکاتورهای ETHUSDT می‌شد. این نسخه، بافر اولیه (preload) را
// هم به‌ازای همان نماد و فقط از فایل‌های قبلیِ همان نماد می‌سازد.
function getPreviousFileNamesForSymbol(dataDir, startIndex, lookbackCount, symbolKey) {
    const dated = sortedDatedFiles(dataDir);
    const sameSymbolBeforeStart = dated
        .filter((x, idx) => idx < startIndex && symbolOfFile(x.file) === symbolKey)
        .map(x => x.file);
    return sameSymbolBeforeStart.slice(-lookbackCount);
}

// ⚠️ رفع باگ (اختلاط بافر بین نمادها، ادامه): این تابع قبلاً یک‌بار، برای کل
// چانک (بدون توجه به نماد)، از N فایلِ «قبلیِ» چانک (بر ترتیب کلیِ تاریخ، روی
// همه‌ی نمادها) بافر اولیه می‌ساخت. چون فایل‌های همان چانک هم به ترتیب تاریخ
// (نه نماد) پردازش می‌شوند، این یعنی بافر اولیه‌ی مثلاً ETHUSDT می‌توانست از
// کندل‌های BTCUSDT ساخته شده باشد. حالا این تابع per-symbol است: برای نمادِ
// داده‌شده، فقط از فایل‌های قبلیِ همان نماد (نه هر نمادی) بافر می‌سازد، و فقط
// در اولین باری که آن نماد در این چانک دیده می‌شود صدا زده می‌شود (نگاه کنید
// به getBufferMapForSymbol پایین‌تر).
function loadInitialTfBufferMapForSymbol(dataDir, startIndex, lookbackCount, bufferSize, symbolKey) {
    const initialMap = {};
    for (const tf of PRELOAD_TF_CONFIG) initialMap[tf.label] = [];

    if (startIndex <= 0) {
        log(`startIndex برابر ۰ است، بافر اولیه برای نماد ${symbolKey} لازم نیست (شروع دیتاست).`);
        return initialMap;
    }

    const prevFileNames = getPreviousFileNamesForSymbol(dataDir, startIndex, lookbackCount, symbolKey);
    if (prevFileNames.length === 0) {
        log(`⚠️ هیچ فایل قبلیِ نماد ${symbolKey} برای بافر اولیه یافت نشد.`, 'WARN');
        return initialMap;
    }

    log(`بارگذاری بافر اولیه‌ی نماد ${symbolKey} از ${prevFileNames.length} فایل قبل از این چانک: ${prevFileNames.join(', ')}`);

    for (const prevFileName of prevFileNames) {
        let prevMarketData;
        try {
            prevMarketData = loadSingleFile(dataDir, prevFileName);
        } catch (e) {
            log(`⚠️ خطا در بارگذاری فایل قبلی ${prevFileName} برای بافر اولیه: ${e.message}`, 'WARN');
            continue;
        }
        if (!prevMarketData || prevMarketData.length === 0) continue;

        for (const tf of PRELOAD_TF_CONFIG) {
            const tfData = resampleOHLC(prevMarketData, tf.minutes);
            initialMap[tf.label] = [...initialMap[tf.label], ...tfData].slice(-bufferSize);
        }
    }

    for (const tf of PRELOAD_TF_CONFIG) {
        log(`بافر اولیه‌ی نماد ${symbolKey}، تایم‌فریم ${tf.label}: ${initialMap[tf.label].length} کندل بارگذاری شد.`);
    }

    return initialMap;
}

// previousTfDataMapBySymbol: { [symbolKey]: { [tfLabel]: candle[] } }
// جایگزین initialTfBufferMap/previousTfDataMap قبلی که فقط بر اساس تایم‌فریم
// بود. هر نماد بافر مستقل خودش را دارد؛ بافر هر نماد فقط در اولین برخورد با
// آن نماد در همین چانک (lazy) ساخته می‌شود.
const previousTfDataMapBySymbol = {};

function getBufferMapForSymbol(symbolKey) {
    if (!previousTfDataMapBySymbol[symbolKey]) {
        previousTfDataMapBySymbol[symbolKey] = loadInitialTfBufferMapForSymbol(
            dataDir, startIndex, PRELOAD_LOOKBACK_FILES, FIXED_BUFFER_CANDLES_PRELOAD, symbolKey
        );
    }
    return previousTfDataMapBySymbol[symbolKey];
}

// ====================== manifest.json چانک ======================
// این فایل تنها منبع معتبر برای تعیین تعداد خروجی‌های مورد انتظار این چانک است
// (fileNames.length × تعداد تایم‌فریم‌ها). استپ ۷ در backtest.yml قبل از commit کردن
// progress.json این manifest را می‌خواند و برای هر ترکیب fileName × tfLabel وجود
// results/${strategyName}_${tfLabel}/${fileName}/results.enc را روی origin/main
// بررسی می‌کند.
function writeChunkManifest(strategyName, startIndex, fileNamesList, tfLabelsList) {
    const resultsDir = path.join(process.cwd(), 'results');
    fs.mkdirSync(resultsDir, { recursive: true });
    const manifestPath = path.join(resultsDir, `.manifest_${strategyName}_${startIndex}.json`);
    const manifest = { fileNames: fileNamesList, tfLabels: tfLabelsList };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    log(`manifest نوشته شد: ${manifestPath} (${fileNamesList.length} فایل × ${tfLabelsList.length} تایم‌فریم = ${fileNamesList.length * tfLabelsList.length} خروجی مورد انتظار)`);
}

// اگر --timeframes-only داده شده باشد، فقط همان تایم‌فریم‌ها واقعاً پردازش و روی دیسک
// نوشته می‌شوند (نگاه کنید به فیلتر «timeframes» پایین‌تر). اگر manifest بدون این فیلتر
// همیشه هر ۶ تایم‌فریم PRELOAD_TF_CONFIG را لیست کند، استپ ۷ در backtest.yml خروجی‌های
// فیلتر‌شده (که اصلاً قرار نبوده تولید شوند) را «غایب» تشخیص می‌دهد و به‌اشتباه کل چانک
// را fail می‌کند. برای سازگاری با استپ راستی‌آزمایی، manifest باید همان زیرمجموعه‌ای را
// منعکس کند که واقعاً روی دیسک نوشته خواهد شد.
// تایم‌فریم‌هایی که نسخه‌ی اصلی در آن‌ها معامله ندارد (no_trades.flag) هم از manifest حذف می‌شوند،
// چون برای معکوس هرگز خروجی تولید نمی‌شود.
const manifestTfLabels = (timeframesOnlyFilter
    ? PRELOAD_TF_CONFIG.map(tf => tf.label).filter(label => timeframesOnlyFilter.includes(label))
    : PRELOAD_TF_CONFIG.map(tf => tf.label)
).filter(label => !isBaseTfWithoutTrades(label));
writeChunkManifest(strategyName, startIndex, fileNames, manifestTfLabels);



// ====================== خواندن فایل CSV ======================

function loadSingleFile(dataDir, fileName) {

    const filePath = path.join(dataDir, fileName);

    if (!fs.existsSync(filePath)) {

        log(`❌ فایل ${fileName} یافت نشد.`, 'ERROR');

        process.exit(1);

    }

    const content = fs.readFileSync(filePath, 'utf8');

    const parsed = Papa.parse(content, { header: true, dynamicTyping: true, skipEmptyLines: true });

    const allData = [];

    for (const row of parsed.data) {

        if (row.timestamp && row.open && row.high && row.low && row.close) {

            allData.push({

                timestamp: new Date(row.timestamp),

                open: +row.open, high: +row.high, low: +row.low, close: +row.close,

                volume: row.volume ? +row.volume : 0

            });

        }

    }

    log(`فایل ${fileName} با ${allData.length} کندل بارگذاری شد.`);

    // اعتبارسنجی پیوستگی داده‌ی خام: اندیکاتورهای دوره‌بلند (SMA200، سنکو ۵۲) به تعداد
    // کندل حساسند نه به بازه‌ی زمانی. اگر داخل داده‌ی ۱ دقیقه‌ای gap بزرگ (مثلاً قطعی
    // صرافی) وجود داشته باشد، بعد از resample به تایم‌فریم‌های بالاتر این gap به‌صورت یک
    // کندل غایب دیده می‌شود و باعث محاسبه‌ی اشتباه اندیکاتور روی بازه‌ی زمانی غلط می‌شود.
    // این فقط هشدار می‌دهد، داده را تغییر نمی‌دهد.
    if (allData.length >= 3) {
        const t1 = allData[0].timestamp.getTime();
        const t2 = allData[1].timestamp.getTime();
        const expectedIntervalMs = t2 > t1 ? t2 - t1 : 60 * 1000;
        const gapToleranceMs = expectedIntervalMs * 1.5;
        let gapCount = 0;
        const gapSamples = [];
        for (let i = 1; i < allData.length; i++) {
            const gap = allData[i].timestamp.getTime() - allData[i - 1].timestamp.getTime();
            if (gap > gapToleranceMs) {
                gapCount++;
                if (gapSamples.length < 5) {
                    gapSamples.push(`${allData[i - 1].timestamp.toISOString()} → ${allData[i].timestamp.toISOString()} (${Math.round(gap / 60000)} دقیقه)`);
                }
            }
        }
        if (gapCount > 0) {
            log(`⚠️ فایل ${fileName}: ${gapCount} gap در داده‌ی خام شناسایی شد (فاصله‌ی موردانتظار ~${Math.round(expectedIntervalMs / 60000)} دقیقه). نمونه: ${gapSamples.join(' | ')}`, 'WARN');
        }
    }

    return allData;

}



// ====================== تابع رمزنگاری نتایج ======================

function encryptResults(outputDir, password) {

    const tarPath = outputDir + '.tar.gz';

    const encPath = path.join(outputDir, 'results.enc');

    const { execSync } = require('child_process');

    execSync(`tar -czf "${tarPath}" -C "${path.dirname(outputDir)}" "${path.basename(outputDir)}"`);

    const key = crypto.scryptSync(password, 'salt', 32);

    const iv = crypto.randomBytes(16);

    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);

    const input = fs.readFileSync(tarPath);

    const encrypted = Buffer.concat([cipher.update(input), cipher.final()]);

    fs.writeFileSync(encPath, Buffer.concat([iv, encrypted]));

    fs.unlinkSync(tarPath);

    const files = fs.readdirSync(outputDir);

    for (const file of files) {

        if (file !== 'results.enc') {

            const fp = path.join(outputDir, file);

            fs.statSync(fp).isDirectory() ? fs.rmSync(fp, { recursive: true, force: true }) : fs.unlinkSync(fp);

        }

    }

}



// ====================== توابع بکتست معکوس (_INVERSE) ======================

// رمزگشایی AES-256-CBC مطابق دقیقاً همان روشی که در backtest.yml/سایر فایل‌های .enc

// این پروژه استفاده می‌شود: کلید = scrypt(password, 'salt', 32)، ۱۶ بایت اول = IV.

function decryptAes256Cbc(encPath, password) {

    const data = fs.readFileSync(encPath);

    const key = crypto.scryptSync(password, 'salt', 32);

    const iv = data.slice(0, 16);

    const enc = data.slice(16);

    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);

    return Buffer.concat([decipher.update(enc), decipher.final()]);

}



// از یک فایل معاملات یکپارچه‌ی رمزگشایی‌شده (که می‌تواند خودش tar.gz یک یا چند فایل

// JSON باشد، یا مستقیماً یک JSON خام)، آرایه‌ی کامل تمام رکوردهای ترید (شامل فیلد symbol

// که در مرحله‌ی aggregate-results روی هر ترید نوشته می‌شود) را استخراج می‌کند. فیلتر نماد

// این‌جا انجام نمی‌شود؛ چون فایل per-تایم‌فریم شامل معاملات همه‌ی نمادهاست و فیلتر باید

// بعداً و به‌ازای هر نماد جداگانه روی همین آرایه‌ی خام انجام شود (نه این‌که entryTimeها

// بدون توجه به symbol در یک Set مشترک قاطی شوند).

function extractAllTradesFromTradesEnc(encPath, password) {

    const decrypted = decryptAes256Cbc(encPath, password);

    const trades = [];



    function collectFromValue(val) {

        if (!val) return;

        if (Array.isArray(val)) {

            for (const item of val) collectFromValue(item);

            return;

        }

        if (typeof val === 'object') {

            if (val.entryTime !== undefined && val.entryTime !== null) {

                trades.push(val);

            }

            if (Array.isArray(val.trades)) collectFromValue(val.trades);

        }

    }



    const os = require('os');

    const { execSync } = require('child_process');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-trades-'));

    const tarPath = path.join(tmpDir, 'trades.tar.gz');

    let usedArchive = false;

    try {

        fs.writeFileSync(tarPath, decrypted);

        // اعتبارسنجی این که فایل رمزگشایی‌شده واقعاً tar.gz است (مشابه results.enc)

        execSync(`tar -tzf "${tarPath}"`, { stdio: 'ignore' });

        const extractDir = path.join(tmpDir, 'extracted');

        fs.mkdirSync(extractDir, { recursive: true });

        execSync(`tar -xzf "${tarPath}" -C "${extractDir}"`);

        usedArchive = true;



        function walk(dir) {

            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {

                const fp = path.join(dir, entry.name);

                if (entry.isDirectory()) { walk(fp); continue; }

                if (!entry.name.endsWith('.json')) continue;

                try {

                    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));

                    collectFromValue(parsed);

                } catch (e) {

                    log(`⚠️ خطا در خواندن ${fp} از آرشیو معاملات پایه: ${e.message}`, 'WARN');

                }

            }

        }

        walk(extractDir);

    } catch (e) {

        // فایل رمزگشایی‌شده tar.gz نبود؛ تلاش دوم: مستقیماً به‌عنوان JSON خام پارس شود.

    } finally {

        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { /* بی‌اهمیت */ }

    }



    if (!usedArchive) {

        try {

            const parsed = JSON.parse(decrypted.toString('utf8'));

            collectFromValue(parsed);

        } catch (e) {

            log(`❌ فایل ${encPath} نه یک tar.gz معتبر بود و نه JSON قابل‌پارس (بعد از رمزگشایی): ${e.message}`, 'ERROR');

        }

    }



    return trades;

}



// ====================== تابع ریسمپل OHLC ======================

function resampleOHLC(candles, targetMinutes, boundaryData) {

    if (!candles || candles.length === 0) return candles;

    // اصلاح باگ مهاجرت ۵→۱ دقیقه: قبلاً اینجا فرض می‌شد "targetMinutes===5 یعنی داده‌ی خام،
    // پس نیازی به ریسمپل نیست". با داده‌ی منبع ۱ دقیقه‌ای این فرض دیگر درست نیست: ورودی الان
    // همیشه ۱ دقیقه‌ای است و ۵ دقیقه هم باید مثل ۱۵/۳۰/۶۰ واقعاً ریسمپل شود. شورت‌کات حذف شد.



    const bucketMs = targetMinutes * 60 * 1000;

    // اصلاح باگ مرز فایل‌ها: قبلاً هر فایل کاملاً مستقل ریسمپل می‌شد. اگر مرز بین دو فایل
    // ۱ دقیقه‌ای دقیقاً روی مرز targetMinutes نمی‌افتاد، آخرین باکت این فایل ناقص می‌ماند و
    // به‌جای یک کندل کامل، دو کندل ناقص ساخته می‌شد. اگر boundaryData (چند کندل خام از
    // ابتدای فایل بعدی) داده شده باشد، فقط برای تکمیل همین یک باکت مرزی استفاده می‌شود؛
    // هیچ باکت کامل متعلق به فایل بعدی از boundaryData ساخته نمی‌شود.
    const lastOwnTs = candles[candles.length - 1].timestamp instanceof Date
        ? candles[candles.length - 1].timestamp.getTime()
        : candles[candles.length - 1].timestamp;
    const lastOwnBucketStart = Math.floor(lastOwnTs / bucketMs) * bucketMs;

    const combined = (boundaryData && boundaryData.length > 0)
        ? candles.concat(boundaryData)
        : candles;

    const buckets = new Map();



    for (const c of combined) {

        const ts = c.timestamp instanceof Date ? c.timestamp.getTime() : c.timestamp;

        const bucketKey = Math.floor(ts / bucketMs) * bucketMs;

        // از باکت مرزی آخر (متعلق به این فایل) که گذشتیم، یعنی boundaryData فقط برای
        // تکمیل همان باکت لازم بود؛ باکت‌های بعدی کاملاً متعلق به فایل بعدی‌اند.
        if (bucketKey > lastOwnBucketStart) break;



        if (!buckets.has(bucketKey)) {

            buckets.set(bucketKey, {

                timestamp: new Date(bucketKey),

                open: c.open,

                high: c.high,

                low: c.low,

                close: c.close,

                // اصلاح باگ حذف بی‌سروصدای volume: قبلاً این فیلد اصلاً کپی نمی‌شد و
                // volume تمام تایم‌فریم‌های بالاتر همیشه صفر/undefined بود.
                volume: c.volume || 0

            });

        } else {

            const b = buckets.get(bucketKey);

            b.high = Math.max(b.high, c.high);

            b.low = Math.min(b.low, c.low);

            b.close = c.close;

            b.volume += (c.volume || 0);

        }

    }



    return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);

}



// ==================== آماده‌سازی فایل‌های بعدی برای ادامه‌دهی (همه تایم‌فریم‌ها) ====================
// فایل‌های بعدی (خام ۱ دقیقه‌ای) را به همان تایم‌فریمِ فایل جاری ریسمپل می‌کند تا
// findNextFileByDate / buildCombinedData / continueOpenTradesWithNextFile در هسته با
// گرانولاریتی یکسان کار کنند. دو نکته‌ی مرزی:
//  ۱) آخرین باکتِ هر فایل با چند کندل ابتدای فایل بعدی (boundaryData) تکمیل می‌شود.
//  ۲) اگر مرز فایل‌ها روی مرز تایم‌فریم نیفتد، اولین باکتِ فایل بعدی همان باکتی است که
//     در فایل قبلی کامل شده؛ برای جلوگیری از کندل تکراری و شکستن شرط «فایل بعدی دقیقاً
//     یک کندل بعد از آخرین کندل شروع شود» در findNextFileByDate، آن باکت‌ها حذف می‌شوند.
function resampleNextFilesForContinuation(nextFiles, tfMinutes, lastOwnTimestamp) {
    const toMs = (t) => (t instanceof Date ? t.getTime() : new Date(t).getTime());
    const names = Object.keys(nextFiles);
    const out = {};
    let prevLast = lastOwnTimestamp !== undefined && lastOwnTimestamp !== null ? toMs(lastOwnTimestamp) : -Infinity;
    names.forEach((name, k) => {
        const info = nextFiles[name];
        const following = k + 1 < names.length ? nextFiles[names[k + 1]].data : [];
        const boundaryData = following.slice(0, tfMinutes * 2);
        let data = resampleOHLC(info.data, tfMinutes, boundaryData);
        let skip = 0;
        while (skip < data.length && toMs(data[skip].timestamp) <= prevLast) skip++;
        if (skip > 0) data = data.slice(skip);
        if (data.length === 0) return;
        out[name] = { fileName: info.fileName, data, baseData: info.data }; // baseData: داده‌ی خام ۱ دقیقه‌ای برای دقت خروج در ادامه‌ی معامله
        prevLast = toMs(data[data.length - 1].timestamp);
    });
    return out;
}

// ====================== داده‌ی ارز مرجع (مثلاً BTCUSDT برای شرط روند) ======================
// getReferenceCandles('BTCUSDT', tf) در استراتژی از همین‌جا تغذیه می‌شود. برای هر فایلِ یک ارز، فایل‌های
// ارز مرجع که با بازه‌ی [شروع - referenceWarmupDays ، پایان] هم‌پوشانی دارند بارگذاری و ریسمپل می‌شوند.
// فقط خروجی ریسمپل‌شده‌ی هر فایل در حافظه کش می‌شود (نه داده‌ی خام ۱ دقیقه‌ای)، پس هزینه یک‌بار است.
// هم‌ترازی زمانی و نبود آینده‌نگری را هسته تضمین می‌کند: کندل مرجع فقط وقتی دیده می‌شود که کاملاً بسته شده باشد.
const __TF_MINUTES = { '1m': 1, '5m': 5, '15m': 15, '30m': 30, '1h': 60, '4h': 240, '24h': 1440 };
const __refChunkCache = new Map(); // `${file}|${tfLabel}` → کندل‌های ریسمپل‌شده‌ی همان فایل
function fileDateRange(fileName) {
    const m = fileName.match(/(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})\.csv$/);
    return m ? { start: m[1], end: m[2] } : null;
}
function shiftDateStr(dateStr, days) {
    const d = new Date(dateStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}
function mergeSeriesChunks(parts) {
    const all = [].concat(...parts).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    const out = [];
    for (const c of all) {
        const prev = out[out.length - 1];
        if (prev && new Date(prev.timestamp).getTime() === new Date(c.timestamp).getTime()) {
            // یک باکت که مرز دو فایل آن را نصف کرده: ادغام
            prev.high = Math.max(prev.high, c.high);
            prev.low = Math.min(prev.low, c.low);
            prev.close = c.close;
            prev.volume = (prev.volume || 0) + (c.volume || 0);
        } else {
            out.push(Object.assign({}, c));
        }
    }
    return out;
}
function loadReferenceData(refSymbols, tfLabels, curSymbolKey, curFileName, warmupDays) {
    const out = {};
    const cur = fileDateRange(curFileName);
    if (!cur) {
        log(`⚠️ تاریخ فایل ${curFileName} قابل تشخیص نیست؛ داده‌ی مرجع بارگذاری نشد.`, 'WARN');
        return out;
    }
    const tfPart = curSymbolKey.split('-')[1] || '1m';
    const minStart = shiftDateStr(cur.start, -warmupDays);
    const dated = sortedDatedFiles(refDataDir);
    for (const sym of refSymbols) {
        const refKey = `${sym}-${tfPart}`;
        const files = dated
            .filter(x => symbolOfFile(x.file) === refKey)
            .map(x => x.file)
            .filter(f => { const r = fileDateRange(f); return r && r.end >= minStart && r.start <= cur.end; });
        if (files.length === 0) {
            log(`⚠️ برای ارز مرجع ${sym} فایلی در بازه‌ی ${minStart} تا ${cur.end} پیدا نشد (فایل جاری: ${curFileName}).`, 'WARN');
            continue;
        }
        for (const f of files) {
            const missing = tfLabels.filter(tfl => __TF_MINUTES[tfl] && !__refChunkCache.has(`${f}|${tfl}`));
            if (missing.length === 0) continue;
            const raw = loadSingleFile(refDataDir, f);
            for (const tfl of missing) {
                __refChunkCache.set(`${f}|${tfl}`, resampleOHLC(raw, __TF_MINUTES[tfl]));
            }
        }
        out[sym] = {};
        for (const tfl of tfLabels) {
            if (!__TF_MINUTES[tfl]) {
                log(`⚠️ تایم‌فریم مرجع نامعتبر: ${tfl}`, 'WARN');
                continue;
            }
            out[sym][tfl] = mergeSeriesChunks(files.map(f => __refChunkCache.get(`${f}|${tfl}`) || []));
        }
        log(`ارز مرجع ${sym}: ${files.length} فایل، ` + tfLabels.map(tfl => `${tfl}=${(out[sym][tfl] || []).length} کندل`).join('، '));
    }
    return out;
}
// اجرای runBacktest با carry: ورودِ جدید تا پایان موقعیتی که از فایل قبلیِ همین (نماد+تایم‌فریم) ادامه یافته ممنوع است.
async function __runWithCarry(carryKey, carryMap, tfData, opts) {
    const v = carryMap[carryKey];
    opts.blockEntriesUntilMs = (typeof v === 'number' && isFinite(v)) ? v : undefined;
    const r = await backtestCore.runBacktest(tfData, opts);
    carryMap[carryKey] = (typeof r.carryBlockUntilMs === 'number') ? r.carryBlockUntilMs : null;
    return r;
}
const safeToFixed = (v, d=2) => {

    try { const n = Number(v); return isNaN(n)||!isFinite(n) ? '0'.padStart(d+1,'0') : n.toFixed(d); }

    catch { return '0'.padStart(d+1,'0'); }

};

const safeParse = (v, def=0) => {

    try { const n = parseFloat(v); return isNaN(n) ? def : n; } catch { return def; }

};



// ====================== اجرای اصلی ======================

(async () => {

    // رمز نتایج فقط از متغیر محیطی خوانده می‌شود (در GitHub Actions: secrets.RESULTS_PASSWORD).
    // هیچ مقدار پیش‌فرضی در کد نیست؛ بدون آن اجرا متوقف می‌شود تا رمز اشتباه/لو‌رفته‌ای استفاده نشود.
    const resultsPassword = process.env.RESULTS_PASSWORD;
    if (!resultsPassword) {
        log('❌ متغیر محیطی RESULTS_PASSWORD تنظیم نشده است. اجرا متوقف شد.', 'CRITICAL');
        process.exit(1);
    }

    log('شروع فاز تحلیل و بک‌تست...');



    // ====================== بارگذاری زمان‌های ورود برای بکتست معکوس (_INVERSE) ======================

    // مسیر فایل یکپارچه‌ی معاملات per-تایم‌فریم است (مطابق ساختار واقعی aggregated/):
    //   aggregated/{BASE_STRAT}_{TF}/{BASE_STRAT}_{TF}_trades.enc
    // یعنی برای هر یک از ۴ تایم‌فریم (5m/15m/30m/1h) یک فایل جداگانه وجود دارد. این‌جا فقط
    // تابع/کش تعریف می‌شود؛ بارگذاری واقعی هر تایم‌فریم فقط یک‌بار و در همان لحظه‌ی نیاز
    // (اولین باری که آن تایم‌فریم پردازش می‌شود) انجام می‌گیرد.

    // آرایه‌ی خام تریدها (شامل symbol) فقط یک‌بار به‌ازای هر تایم‌فریم بارگذاری/رمزگشایی
    // می‌شود؛ Set زمان‌های ورود اما به‌ازای هر ترکیب (تایم‌فریم + نماد) جداگانه ساخته و
    // کش می‌شود، چون فایل یکپارچه شامل معاملات همه‌ی نمادها با هم است.
    const rawTradesByTf = {};
    const inverseEntryTimesByTfSymbol = {};

    function getRawTradesForTf(tfLabel) {

        if (rawTradesByTf[tfLabel]) return rawTradesByTf[tfLabel];

        const aggDirName = `${baseStrategyName}_${tfLabel}`;

        const aggTradesPath = path.join(aggregatedRepoDir, 'aggregated', aggDirName, `${aggDirName}_trades.enc`);

        log(`📥 بارگذاری معاملات نسخه‌ی اصلی (تایم‌فریم ${tfLabel}) از: ${aggTradesPath}`);

        if (!fs.existsSync(aggTradesPath)) {

            log(`❌ فایل یکپارچه‌ی معاملات نسخه‌ی اصلی برای تایم‌فریم ${tfLabel} یافت نشد: ${aggTradesPath}`, 'CRITICAL');

            process.exit(1);

        }

        let trades;

        try {

            trades = extractAllTradesFromTradesEnc(aggTradesPath, resultsPassword);

        } catch (err) {

            log(`❌ خطا در رمزگشایی/استخراج ${aggTradesPath}: ${err.message}`, 'CRITICAL');

            process.exit(1);

        }

        if (!trades || trades.length === 0) {

            log(`❌ هیچ تریدی از ${aggTradesPath} استخراج نشد.`, 'CRITICAL');

            process.exit(1);

        }

        const missingSymbolCount = trades.filter(t => t.symbol === undefined).length;

        if (missingSymbolCount > 0) {

            log(`⚠️ ${missingSymbolCount} ترید بدون فیلد symbol در ${aggDirName} یافت شد (احتمالاً داده‌ی قدیمی).`, 'WARN');

        }

        log(`✅ ${trades.length} ترید (همه‌ی نمادها) برای تایم‌فریم ${tfLabel} از ${aggDirName} بارگذاری شد.`);

        rawTradesByTf[tfLabel] = trades;

        return trades;

    }

    function getInverseEntryTimesForTf(tfLabel, symbol) {

        const cacheKey = `${tfLabel}__${symbol}`;

        if (inverseEntryTimesByTfSymbol[cacheKey]) return inverseEntryTimesByTfSymbol[cacheKey];

        const allTrades = getRawTradesForTf(tfLabel);

        const filtered = allTrades.filter(t => t.symbol === symbol || (isReplay && t.symbol === String(symbol).split('-')[0]));

        const set = new Set();

        for (const t of filtered) {

            const time = new Date(t.entryTime).getTime();

            if (!isNaN(time)) set.add(time);

        }

        if (set.size === 0 && isReplay) {
            log(`⚠️ replay: برای نماد "${symbol}" در تایم‌فریم ${tfLabel} ورودی پایه‌ای نیست؛ نتیجه‌ی این فایل بدون معامله خواهد بود.`, 'WARN');
            inverseEntryTimesByTfSymbol[cacheKey] = set;
            return set;
        }
        if (set.size === 0) {

            const availableSymbols = [...new Set(allTrades.map(t => t.symbol))].join(', ');

            log(`❌ هیچ entryTime معتبری برای نماد "${symbol}" در تایم‌فریم ${tfLabel} یافت نشد. نمادهای موجود در فایل: ${availableSymbols}`, 'CRITICAL');

            process.exit(1);

        }

        log(`✅ ${set.size} زمان ورود منحصربه‌فرد برای نماد "${symbol}" (تایم‌فریم ${tfLabel}) بارگذاری شد.`);

        inverseEntryTimesByTfSymbol[cacheKey] = set;

        return set;

    }



    // ذخیره strategyCode در 1.json برای هر تایم‌فریم

    // اضافه شد: تایم‌فریم‌های 4h (240 دقیقه) و 24h (1440 دقیقه)
    const tfLabels = [...(INCLUDE_1M ? ['1m'] : []), '5m', '15m', '30m', '1h', '4h', '24h'];

    for (const tfLabel of tfLabels) {

        if (isBaseTfWithoutTrades(tfLabel)) continue;

        const stratDir = path.join(process.cwd(), 'results', `${strategyName}_${tfLabel}`);

        fs.mkdirSync(stratDir, { recursive: true });

        fs.writeFileSync(path.join(stratDir, '1.json'), strategyCode, 'utf8');

    }



    // نگهداری بافر ثابت (rolling) به ازای هر تایم‌فریم: به‌جای نگه‌داشتن چند فایل کامل قبلی،

    // اینجا فقط یک آرایه‌ی صاف از حداکثر FIXED_BUFFER_CANDLES (۷۲۰) کندل آخرِ همان تایم‌فریم

    // نگه‌داری می‌شود. این روش مستقل از تعداد فایل‌های قبلی و اندازه‌ی هر فایل کار می‌کند —

    // برای تایم‌فریم‌های ریز (مثلاً 5m) معمولاً از همان یک فایل قبلی پر می‌شود و برای

    // تایم‌فریم‌های خیلی درشت (مثلاً 24h) به‌مرور از چندین فایل قبلی جمع می‌شود.

    const FIXED_BUFFER_CANDLES = bufferCandlesConfig;
    // carry: برای هر (نماد + تایم‌فریم) زمانی که تا آن ورود جدید ممنوع است (موقعیتِ ادامه‌یافته از فایل قبلی)
    const __carryBlockUntil = {};

    // ⚠️ رفع باگ (اختلاط بافر بین نمادها): قبلاً اینجا یک previousTfDataMap
    // واحد برای کل چانک ساخته می‌شد (initialTfBufferMap ثابت، محاسبه‌شده قبل
    // از این حلقه). چون فایل‌های چانک به ترتیب تاریخ (نه نماد) هستند، آن یک
    // بافر مشترک بین نمادهای مختلف رد و بدل می‌شد. حالا previousTfDataMap
    // داخل حلقه، به‌ازای هر فایل، از getBufferMapForSymbol(symbolKey) گرفته
    // می‌شود — یعنی هر نماد بافر ۷۲۰-کندلی مستقل خودش را دارد.



    for (let fileIdx = 0; fileIdx < fileNames.length; fileIdx++) {

        const fileName = fileNames[fileIdx];

        // نماد این فایل، دقیقاً هم‌فرمت با COIN_NAME که در loop_analysis.yml ساخته می‌شود:
        // COIN_NAME=$(basename "$FOLDER" | cut -d'-' -f1-2)  →  مثلاً "PAXGUSDT-1m"
        // اگر basename فایل خام با basename پوشه‌ی results فرق دارد، این خط باید مطابق‌سازی شود.
        const symbolKey = path.basename(fileName, path.extname(fileName)).split('-').slice(0, 2).join('-');

        // بافر ۷۲۰-کندلیِ مخصوص همین نماد (نه کل چانک) — نگاه کنید به توضیح بالا.
        const previousTfDataMap = getBufferMapForSymbol(symbolKey);

        log(`شروع پردازش فایل ${fileIdx + 1} از ${fileNames.length}: ${fileName}`);



        try {

            const marketData = loadSingleFile(dataDir, fileName);

            if (marketData.length === 0) {

                log(`⚠️ فایل ${fileName} خالی است. رد شد.`, 'WARN');

                recordFileError(strategyName, startIndex, fileName, null, 'empty_market_data');

                continue;

            }



            // ---- بارگذاری فایل‌های بعدی برای سیستم ادامه‌دهی ----

            const nextFiles = {};

            // اصلاح باگ: فایل‌های بعدی برای ادامه‌دهی فقط از همان نماد انتخاب می‌شوند (نه نماد بعدی در لیست چانک)
            const nextFileNames = fileNames.slice(fileIdx + 1).filter(n => symbolOfFile(n) === symbolKey).slice(0, maxContinuationFiles);

            for (const nextName of nextFileNames) {

                log(`📂 بارگذاری فایل بعدی برای ادامه: ${nextName}`);

                const nextData = loadSingleFile(dataDir, nextName);

                if (nextData.length > 0) {

                    nextFiles[nextName] = {

                        fileName: nextName,

                        data: nextData

                    };

                }

            }

            log(`✅ ${Object.keys(nextFiles).length} فایل بعدی برای ادامه‌دهی آماده شد.`);



            // ---- خطوط روند ----

            // اصلاح باگ: قبلاً اینجا یک‌بار با marketData خام (۵ دقیقه‌ای) محاسبه می‌شد

            // و همان نتیجه (با startIndex/endIndex بر اساس کندل‌های ۵ دقیقه‌ای) برای تمام

            // تایم‌فریم‌های ۱۵m/۳۰m/۱h هم استفاده می‌شد. چون tfData ریسمپل‌شده اندیس‌های کاملاً

            // متفاوتی دارد، این باعث می‌شد خطوط روند روی تایم‌فریم‌های بالاتر به کندل‌های

            // نامرتبط اشاره کنند. الان محاسبه به داخل حلقه‌ی تایم‌فریم منتقل شده و برای هر

            // tfData به‌صورت مجزا انجام می‌شود.

            if (!needsTrendLines) {

                log('خطوط روند مورد نیاز نیست.');

            }



            // ---- واگرایی ----

            // اصلاح باگ آینده‌نگری + عدم تطابق تایم‌فریم: قبلاً اینجا یک‌بار روی کل

            // marketData خام ۵ دقیقه‌ای (بدون maxIndex) محاسبه می‌شد و همان نتیجه‌ی ثابت

            // برای تمام تایم‌فریم‌ها استفاده می‌شد (دقیقاً همان دو باگی که برای خطوط روند

            // داشتیم). الان فقط ماژول را (در صورت وجود) به backtest-core.js می‌دهیم تا

            // خودش داخل حلقه، برای هر tfData به‌صورت جداگانه و کندل‌به‌کندل (با maxIndex

            // برابر همان کندل جاری) محاسبه کند.

            //

            // اصلاح باگ دوم (تشخیص نیاز): قبلاً divergenceSettings هر بار که ماژول

            // divergence-detector.js پیدا می‌شد ساخته می‌شد — حتی اگر استراتژی اصلاً

            // getDivergenceSignals() را صدا نمی‌زد. برخلاف trendLines/ichimoku که با

            // needsTrendLines/needsIchimoku فقط در صورت نیاز واقعی فعال می‌شدند، واگرایی

            // برای همه‌ی استراتژی‌ها بی‌قید و شرط محاسبه می‌شد (هزینه‌ی محاسباتی اضافه در

            // هر کندل، بدون این‌که خروجی‌اش جایی استفاده شود). الان مثل آن دو، از

            // needsDivergence استفاده می‌کنیم.

            if (!needsDivergence) {

                log('واگرایی مورد نیاز نیست (getDivergenceSignals در کد استراتژی صدا زده نشده).');

            } else if (!divergenceDetector) {

                log('ماژول تشخیص واگرایی یافت نشد؛ واگرایی محاسبه نمی‌شود.');

            }

            // اصلاح: قبلاً همیشه { indicators: ['RSI','MACD'] } ثابت بود، بدون هیچ راهی
            // برای تنظیم اندیکاتورها یا پارامترهای داخلی واگرایی — برخلاف trendLines/
            // ichimoku که از ANALYSIS_CONFIG استراتژی خوانده می‌شوند. الان دقیقاً همان
            // الگو برای واگرایی هم پیاده شده: ANALYSIS_CONFIG.divergence در فایل استراتژی
            // (اختیاری) پایه است، و --divergence-config/--divergence-indicators در CLI
            // (اگر داده شوند) رویش override می‌کنند — برای اسکن پارامتری روی چند فایل/نماد
            // بدون دست‌زدن به فایل استراتژی.
            const strategyDivergenceSettings = (analysisConfig && analysisConfig.divergence && typeof analysisConfig.divergence === 'object')
                ? analysisConfig.divergence
                : {};
            const divergenceIndicatorsFinal = divergenceIndicatorsCli
                ? divergenceIndicatorsCli.split(',').map(s => s.trim()).filter(Boolean)
                : (Array.isArray(strategyDivergenceSettings.indicators) ? strategyDivergenceSettings.indicators : ['RSI', 'MACD']);
            const divergenceConfigFinal = Object.assign(
                {},
                (strategyDivergenceSettings.config && typeof strategyDivergenceSettings.config === 'object') ? strategyDivergenceSettings.config : {},
                divergenceConfigCli || {}
            );
            const divergenceSettings = (needsDivergence && divergenceDetector)
                ? {
                    indicators: divergenceIndicatorsFinal,
                    recomputeInterval: strategyDivergenceSettings.recomputeInterval,
                    config: Object.keys(divergenceConfigFinal).length > 0 ? divergenceConfigFinal : undefined
                }
                : null;
            if (divergenceSettings) {
                log(`تنظیمات واگرایی نهایی: ${JSON.stringify(divergenceSettings)}`);
            }



            // ---- تنظیمات ایچیموکو ----

            const ichimokuSettings = needsIchimoku ? analysisConfig.ichimoku : null;

            log(`تنظیمات ایچیموکو: ${JSON.stringify(ichimokuSettings)}`);



            // ---- حلقه روی تایم‌فریم‌ها ----

            // اضافه شد: 4h (240 دقیقه) و 24h (1440 دقیقه)
            const allTimeframes = [

                ...(INCLUDE_1M ? [{ label: '1m', minutes: 1 }] : []),

                { label: '5m',  minutes: 5    },

                { label: '15m', minutes: 15   },

                { label: '30m', minutes: 30   },

                { label: '1h',  minutes: 60   },

                { label: '4h',  minutes: 240  },

                { label: '24h', minutes: 1440 }

            ];

            const timeframes = timeframesOnlyFilter
                ? allTimeframes.filter(tf => timeframesOnlyFilter.includes(tf.label))
                : allTimeframes;



            for (const tf of timeframes) {

                const tfLabel = tf.label;

                if (isBaseTfWithoutTrades(tfLabel)) continue;

                const outputDir = path.join(process.cwd(), 'results', `${strategyName}_${tfLabel}`, fileName);



                // تفکیک از خط قبل: tfData باید همیشه محاسبه شود (حتی اگر این فایل قبلاً پردازش

                // شده) تا زنجیره‌ی previousTfDataMap برای بافر خودکار فایل بعدی قطع نشود.

                // اصلاح باگ مهاجرت ۵→۱ دقیقه: قبلاً فقط 15m/30m/1h واقعاً ریسمپل می‌شدند و 5m
                // همان داده‌ی خام (۵ دقیقه‌ای قدیمی) بود. چون منبع الان ۱ دقیقه‌ای است، 5m هم
                // باید مثل بقیه واقعاً از resampleOHLC عبور کند، وگرنه «5m» در واقع ۱ دقیقه
                // خام می‌ماند. boundaryData (چند کندل خام ابتدای فایل بعدی) برای تکمیل درست
                // آخرین باکت این فایل، در صورت عدم انطباق مرز فایل با مرز تایم‌فریم، پاس داده
                // می‌شود (نگاه کنید به resampleOHLC).
                const firstNextFileData = nextFileNames.length > 0 && nextFiles[nextFileNames[0]]
                    ? nextFiles[nextFileNames[0]].data
                    : [];
                const boundaryData = firstNextFileData.slice(0, tf.minutes * 2);
                const tfData = resampleOHLC(marketData, tf.minutes, boundaryData);

                // بافر ثابت (rolling) این تایم‌فریم: آرایه‌ی صافِ حداکثر ۷۲۰ کندل آخر، مستقل از

                // تعداد فایل‌های قبلی.

                const previousTfDataListForBuffer = previousTfDataMap[tfLabel] || [];



                // کمکی برای به‌روزرسانی بافر ثابت بعد از پردازش این فایل (چه از قبل انجام شده

                // باشد چه الان اجرا شود): آخرین FIXED_BUFFER_CANDLES کندل را نگه می‌داریم.

                const updateRollingBuffer = () => {

                    previousTfDataMap[tfLabel] = [...previousTfDataListForBuffer, ...tfData].slice(-FIXED_BUFFER_CANDLES);

                };



                if (fs.existsSync(path.join(outputDir, 'results.enc'))) {

                    log(`⏩ فایل ${fileName} برای تایم‌فریم ${tfLabel} قبلاً انجام شده است.`);
                    delete __carryBlockUntil[`${symbolKey}|${tfLabel}`];

                    updateRollingBuffer();

                    continue;

                }



                log(`🚀 فراخوانی runBacktest برای تایم‌فریم ${tfLabel} (${tfData.length} کندل)...`);

                if (enableSmartContinuation && previousTfDataListForBuffer.length > 0) {

                    log(`🧩 بافر ثابت (${previousTfDataListForBuffer.length} از حداکثر ${FIXED_BUFFER_CANDLES} کندل، تایم‌فریم ${tfLabel}) به ابتدای این فایل الحاق خواهد شد.`);

                }



                // ---- تشخیص خطوط روند مخصوص همین تایم‌فریم ----

                // اصلاح باگ آینده‌نگری: قبلاً اینجا detectTrendLinesAdvanced یک‌بار روی کل

                // tfData صدا زده می‌شد و لیست خطوط ثابت به تمام کندل‌های بک‌تست داده می‌شد؛

                // یعنی در کندل ۸۶ می‌شد خطی دید که تاییدش (touch point) مال کندل ۲۵۰۰ بود.

                // الان فقط تنظیمات pivot را می‌دهیم و backtest-core.js خودش داخل حلقه،

                // کندل‌به‌کندل و فقط با داده‌ی تا همان کندل، خطوط را محاسبه می‌کند.

                const trendLineSettings = needsTrendLines ? analysisConfig.trendLines : null;

                if (needsTrendLines) {

                    log(`🟡 خطوط روند به‌صورت افزایشی (بدون آینده‌نگری) برای تایم‌فریم ${tfLabel} محاسبه خواهند شد.`);

                }



                // داده‌ی ارز مرجع (در صورت تعریف در ANALYSIS_CONFIG.referenceSymbols)
                let __refData = null;
                if (referenceSymbolsConfig.length > 0) {
                    const __refTfs = Array.from(new Set([tfLabel, ...referenceTimeframesConfig]));
                    __refData = loadReferenceData(referenceSymbolsConfig, __refTfs, symbolKey, fileName, referenceWarmupDaysConfig);
                }
                const result = await __runWithCarry(`${symbolKey}|${tfLabel}`, __carryBlockUntil, tfData, {

                    code: strategyCode,

                    initialCapital: 10000,

                    riskPerTrade: 2,

                    maxDailyLoss: 5,

                    commission: commissionPerSideConfig,

                    ichimoku: ichimokuSettings,

                    trendLineSettings,

                    entryType,

                    breakTolerance,

                    breakPoints: {},

                    divergenceDetector,

                    divergenceSettings,

                    // اصلاح باگ مهاجرت ۵→۱ دقیقه: nextFiles با loadSingleFile خام ۱ دقیقه‌ای
                    // بارگذاری شده و برای «همه‌ی» تایم‌فریم‌ها (۱m/۵m/۱۵m/۳۰m/۱h) به‌عنوان
                    // uploadedFiles پاس داده می‌شود و enableContinuation برای همه روشن است.
                    // چون tfData ریسمپل‌شده است، nextFiles هم باید قبل از پاس دادن به همان
                    // تایم‌فریم ریسمپل شود (resampleNextFilesForContinuation)؛ وگرنه دو
                    // گرانولاریتی متفاوت در findNextFileByDate، buildCombinedData و
                    // continueOpenTradesWithNextFile با هم قاطی می‌شوند.
                    uploadedFiles: resampleNextFilesForContinuation(
                        nextFiles,
                        tf.minutes,
                        tfData.length > 0 ? tfData[tfData.length - 1].timestamp : null
                    ),

                    combinedFiles: {},

                    fileName: fileName,

                    enableContinuation: true, // برای همه‌ی تایم‌فریم‌ها (قبلاً فقط tf.minutes <= 5)

                    maxContinuationFiles: maxContinuationFiles,

                    handleGaps: true,

                    useStagedStopLoss: analysisConfig.useStagedStopLoss !== false,

                    timezoneOffset: 0,

                    // اصلاح باگ مهاجرت ۵→۱ دقیقه: قبلاً فقط برای تایم‌فریم‌های >۵ دقیقه
                    // داده‌ی ریزتر پاس داده می‌شد (چون 5m خودش «خام» بود). الان که پایه‌ی
                    // واقعی ۱ دقیقه است، هر چهار تایم‌فریم (از جمله 5m) باید همان marketData
                    // خام ۱ دقیقه‌ای را به‌عنوان لایه‌ی دقت ریزتر دریافت کنند. نام گزینه برای
                    // سازگاری با backtest-core.js فعلاً fiveMinData باقی می‌ماند، اما محتوایش
                    // همیشه داده‌ی پایه (۱ دقیقه‌ای) است.
                    fiveMinData: marketData,

                    // سوییچ روشن/خاموش برای دقت درون‌کندلی (TP/SL، گپ). با false می‌توان رفتار
                    // قدیمی (بدون لایه‌ی ۱ دقیقه‌ای) را برای دیباگ رگرسیون بازتولید کرد.
                    enableIntrabarPrecision: true,

                    enableSmartContinuation: enableSmartContinuation,

                    timeframeLabel: tfLabel,

                    previousFullDataList: previousTfDataListForBuffer,
                    holdBars: holdBarsConfig,
                    onePositionPerSymbol: onePositionPerSymbolConfig,
                    defaultPositionPercent: defaultPositionPercentConfig,
                    bufferCandles: bufferCandlesConfig,
                    referenceData: __refData,



                    // ---- حالت بکتست معکوس (_INVERSE) ----

                    // در صورت شناسایی استراتژی معکوس: باز کردن پوزیشن فقط در زمان‌های ورود

                    // معاملات نسخه‌ی اصلی مجاز است و محدودیت ۰.۵٪ (canOpenNewPosition)

                    // در backtest-core.js غیرفعال می‌شود.

                    inverseMode: isInverseStrategy || isReplay,

                    inverseEntryTimes: (isInverseStrategy || isReplay)
                        ? (() => { const a = Array.from(getInverseEntryTimesForTf(tfLabel, symbolKey)); return (isReplay && a.length === 0) ? [0] : a; })()
                        : undefined,
                    replay: isReplay ? {
                        variantKey: replayVariant.key,
                        baseKey: replayVariant.baseKey,
                        ladder: replayVariant.ladder || null,
                        offsetPercent: replayVariant.offsetPercent || 0,
                        maxWaitMinutes: replayVariant.maxWaitMinutes || 60
                    } : undefined,

                    // اگر ANALYSIS_CONFIG.stopLossStages در فایل استراتژی (از جمله _INVERSE.js)

                    // تعریف شده باشد، به‌جای مقدار پیش‌فرض هاردکد به‌عنوان fallback استفاده می‌شود.

                    stopLossStages: Array.isArray(analysisConfig.stopLossStages) ? analysisConfig.stopLossStages : undefined

                });



                updateRollingBuffer();



                log(`بک‌تست ${tfLabel} پایان یافت. تعداد معاملات: ${result.trades ? result.trades.length : 0}`);

                log(`سرمایه نهایی: ${safeToFixed(result.finalCapital, 2)}`);





                // ---- ذخیره نتایج ----

                fs.mkdirSync(outputDir, { recursive: true });



                const trades = result.trades || [];

                const finalCapital = safeParse(result.finalCapital, 0);

                const initialCapital = 10000;

                const totalReturn = ((finalCapital - initialCapital) / initialCapital) * 100;

                const profitable = trades.filter(t => t.profit > 0);

                const losing = trades.filter(t => t.profit < 0);

                const winRate = trades.length ? (profitable.length / trades.length) * 100 : 0;

                let best = null, worst = null;

                if (trades.length) {

                    const sorted = [...trades].sort((a,b) => (b.profitPercent||0) - (a.profitPercent||0));

                    best = sorted[0]; worst = sorted[sorted.length-1];

                }

                const avgProfitLoss = trades.length ? trades.reduce((s,t) => s + safeParse(t.profitPercent), 0) / trades.length : 0;

                const distMap = {};

                trades.forEach(t => { const p = safeParse(t.profitPercent); const k = p>=0 ? `+${p.toFixed(4)}%` : `${p.toFixed(4)}%`; distMap[k] = (distMap[k]||0)+1; });

                const distribution = Object.entries(distMap).map(([k,v]) => ({ "درصد_دقیق": k, "تعداد_معاملات": v })).sort((a,b) => b.تعداد_معاملات - a.تعداد_معاملات);

                const tpTrades = trades.filter(t => t.exitReason?.includes('Take Profit'));

                const trailTrades = trades.filter(t => t.exitReason?.includes('Trailing') || t.isTrailingStop);

                const slTrades = trades.filter(t => t.exitReason?.includes('Stop Loss') && !t.isTrailingStop);

                const eobTrades = trades.filter(t => t.exitReason?.includes('End of backtest'));

                const avgTP = tpTrades.length ? tpTrades.reduce((s,t) => s + safeParse(t.profitPercent), 0) / tpTrades.length : 0;

                const totalTP = tpTrades.reduce((s,t) => s + safeParse(t.profitPercent), 0);

                const profTrail = trailTrades.filter(t => t.profit > 0);

                const avgTrail = profTrail.length ? profTrail.reduce((s,t) => s + safeParse(t.profitPercent), 0) / profTrail.length : 0;

                const totalTrail = trailTrades.reduce((s,t) => s + safeParse(t.profitPercent), 0);

                const losingSl = slTrades.filter(t => t.profit < 0);

                const avgSl = losingSl.length ? losingSl.reduce((s,t) => s + Math.abs(safeParse(t.profitPercent)), 0) / losingSl.length : 0;

                const totalSl = slTrades.reduce((s,t) => s + safeParse(t.profitPercent), 0);

                let maxDrawdown = 0;

                if (result.equityData?.length) {

                    let peak = result.equityData[0].equity;

                    for (const d of result.equityData) {

                        if (d.equity > peak) peak = d.equity;

                        const dd = ((peak - d.equity) / peak) * 100;

                        if (dd > maxDrawdown) maxDrawdown = dd;

                    }

                }

                let maxConsec=0, cur=0;

                trades.forEach(t => { if (t.profit < 0) { cur++; if (cur>maxConsec) maxConsec=cur; } else cur=0; });

                const totalProfit = profitable.reduce((s,t) => s + t.profit, 0);

                const totalLoss = Math.abs(losing.reduce((s,t) => s + t.profit, 0));

                const profitFactor = totalLoss ? totalProfit / totalLoss : 0;

                const avgWin = profitable.length ? profitable.reduce((s,t) => s + Math.abs(safeParse(t.profitPercent)), 0) / profitable.length : 0;

                const avgLoss = losing.length ? losing.reduce((s,t) => s + Math.abs(safeParse(t.profitPercent)), 0) / losing.length : 0;

                const riskReward = avgLoss ? avgWin / avgLoss : 0;

                const returnsArr = trades.map(t => safeParse(t.profitPercent));

                const mean = returnsArr.reduce((a,b)=>a+b,0)/returnsArr.length;

                const variance = returnsArr.reduce((a,b)=>a+Math.pow(b-mean,2),0)/returnsArr.length;

                const stdDev = Math.sqrt(variance);

                const sharpe = stdDev ? mean / stdDev : 0;

                const fibTrades = trades.filter(t => t.useFibonacci);

                const regTrades = trades.filter(t => !t.useFibonacci);

                const fibWins = fibTrades.filter(t => t.profit > 0);

                const fibLoss = fibTrades.filter(t => t.profit < 0);

                const fibWinRate = fibTrades.length ? (fibWins.length / fibTrades.length) * 100 : 0;

                const fibAvgProfit = fibWins.length ? fibWins.reduce((s,t) => s + safeParse(t.profitPercent), 0) / fibWins.length : 0;

                const fibTotal = fibTrades.reduce((s,t) => s + safeParse(t.profitPercent), 0);

                const regWins = regTrades.filter(t => t.profit > 0);

                const regLoss = regTrades.filter(t => t.profit < 0);

                const regWinRate = regTrades.length ? (regWins.length / regTrades.length) * 100 : 0;

                const regAvgProfit = regWins.length ? regWins.reduce((s,t) => s + safeParse(t.profitPercent), 0) / regWins.length : 0;

                const regTotal = regTrades.reduce((s,t) => s + safeParse(t.profitPercent), 0);



                const detailed = {

                    ...(isReplay ? { "بازپخش_replay": {
                        "واریانت": replayVariant.key,
                        "استراتژی_پایه": replayVariant.baseKey,
                        "پلکان": replayVariant.ladder || "خود استراتژی",
                        "آفست_ورود_درصد": replayVariant.offsetPercent || 0,
                        "حداکثر_انتظار_کندل_۱دقیقه": replayVariant.maxWaitMinutes || 60,
                        "آمار_ورود": result.replayStats || null
                    } } : {}),
                    "اطلاعات_فایل": {

                        "نام_فایل": fileName,

                        "نماد": "BTCUSDT",

                        "تایم_فریم": tfLabel,

                        "تاریخ_پردازش": new Date().toLocaleString('fa-IR'),

                        "تعداد_کندل": tfData.length,

                        "سرمایه_اولیه": initialCapital,

                        "سرمایه_نهایی": finalCapital,

                        "بازدهی_کل": safeToFixed(totalReturn, 2) + "%"

                    },

                    "آمار_کلی_معاملات": {

                        "تعداد_کل_معاملات": trades.length,

                        "معاملات_سودده": profitable.length,

                        "معاملات_زیانده": losing.length,

                        "نرخ_برد": safeToFixed(winRate, 2) + "%",

                        "بیشترین_سود": best ? safeToFixed(best.profitPercent, 4) + "%" : "0%",

                        "بیشترین_ضرر": worst ? safeToFixed(worst.profitPercent, 4) + "%" : "0%",

                        "میانگین_سود_ضرر": safeToFixed(avgProfitLoss, 4) + "%"

                    },

                    "توزیع_دقیق_سود_ضرر": distribution,

                    "توزیع_نوع_خروج": {

                        "حد_سود": { "تعداد": tpTrades.length, "درصد": trades.length ? safeToFixed((tpTrades.length/trades.length)*100,2)+"%" : "0%", "میانگین_سود": safeToFixed(avgTP,4)+"%", "مجموع_سود": safeToFixed(totalTP,4)+"%" },

                        "تریلینگ_استاپ": { "تعداد": trailTrades.length, "درصد": trades.length ? safeToFixed((trailTrades.length/trades.length)*100,2)+"%" : "0%", "سودده": profTrail.length, "ضررده": trailTrades.length - profTrail.length, "میانگین_سود": safeToFixed(avgTrail,4)+"%", "مجموع_سود": safeToFixed(totalTrail,4)+"%" },

                        "استاپ_لاس": { "تعداد": slTrades.length, "درصد": trades.length ? safeToFixed((slTrades.length/trades.length)*100,2)+"%" : "0%", "میانگین_ضرر": safeToFixed(avgSl,4)+"%", "مجموع_ضرر": safeToFixed(totalSl,4)+"%" },

                        "پایان_بکتست": { "تعداد": eobTrades.length, "درصد": trades.length ? safeToFixed((eobTrades.length/trades.length)*100,2)+"%" : "0%" },
                        ...(holdBarsConfig !== null ? { "خروج_زمانی": (() => { const tt = trades.filter(t => t.exitReason && t.exitReason.startsWith('Time Exit')); return { "تعداد": tt.length, "درصد": trades.length ? safeToFixed((tt.length/trades.length)*100,2)+"%" : "0%", "میانگین_سود": safeToFixed(tt.length ? tt.reduce((s,t) => s + safeParse(t.profitPercent), 0) / tt.length : 0, 4)+"%" }; })() } : {})

                    },

                    "آنالیز_ریسک": {

                        "حداکثر_افت_سرمایه": safeToFixed(maxDrawdown,2)+"%",

                        "بیشترین_ضرر_متوالی": maxConsec,

                        "ریسک_به_بازده": safeToFixed(riskReward,2),

                        "نسبت_سود_به_ضرر": safeToFixed(profitFactor,2),

                        "نسبت_شارپ": safeToFixed(sharpe,2)

                    },

                    "مقایسه_استراتژی‌ها": {

                        "معاملات_فیبوناچی": { "تعداد": fibTrades.length, "سودده": fibWins.length, "ضررده": fibLoss.length, "نرخ_برد": safeToFixed(fibWinRate,2)+"%", "میانگین_سود": safeToFixed(fibAvgProfit,4)+"%", "مجموع_سود": safeToFixed(fibTotal,4)+"%" },

                        "معاملات_معمولی": { "تعداد": regTrades.length, "سودده": regWins.length, "ضررده": regLoss.length, "نرخ_برد": safeToFixed(regWinRate,2)+"%", "میانگین_سود": safeToFixed(regAvgProfit,4)+"%", "مجموع_سود": safeToFixed(regTotal,4)+"%" },

                        "تفاوت_عملکرد": { "اختلاف_نرخ_برد": safeToFixed(fibWinRate - regWinRate,2)+"%", "اختلاف_میانگین_سود": safeToFixed(fibAvgProfit - regAvgProfit,4)+"%" }

                    },

                    "خلاصه": [

                        `تعداد ${trades.length} معامله با نرخ برد ${safeToFixed(winRate,2)}%`,

                        `بازدهی کل: ${totalReturn >= 0 ? '+' : ''}${safeToFixed(totalReturn,2)}%`,

                        `سود خالص: ${trades.reduce((s,t) => s + t.profit, 0).toFixed(2)}`

                    ]

                };



                fs.writeFileSync(path.join(outputDir, 'detailed_results.json'), JSON.stringify(detailed, null, 2));

                log(`گزارش detailed_results.json برای ${tfLabel} ذخیره شد.`);



                const summary = {

                    fileInfo: { name: fileName, symbol: "BTCUSDT", timeframe: tfLabel, processedAt: new Date().toISOString() },

                    ...(isReplay ? { replay: { variant: replayVariant.key, base: replayVariant.baseKey, offsetPercent: replayVariant.offsetPercent || 0, ladder: replayVariant.ladder ? replayVariant.ladder.name : null, stats: result.replayStats || null } } : {}),
                    trades: trades.map(t => isReplay
                        ? { type: t.type, entryTime: t.entryTime, exitTime: t.exitTime, profitPercent: t.profitPercent, entryPrice: t.entryPrice, exitPrice: t.exitPrice, exitReason: t.exitReason, profit: t.profit }
                        : { type: t.type, entryTime: t.entryTime, exitTime: t.exitTime, profitPercent: t.profitPercent })

                };

                fs.writeFileSync(path.join(outputDir, 'trades_summary.json'), JSON.stringify(summary, null, 2));

                log(`گزارش trades_summary.json برای ${tfLabel} ذخیره شد.`);



                encryptResults(outputDir, resultsPassword);

                log(`✅ results.enc برای ${fileName} / ${tfLabel} ذخیره شد.`);

            } // پایان حلقه تایم‌فریم‌ها



        } catch (err) {

            log(`💥 خطا در پردازش فایل ${fileName}: ${err.stack}`, 'ERROR');

            recordFileError(strategyName, startIndex, fileName, null, `exception: ${err.message}`);

            // ادامه به فایل بعدی

        }

    }



    log('✅ پردازش تمام فایل‌های این چانک به پایان رسید.');

})().catch(err => {

    log('💥 خطای بحرانی در اجرا: ' + err.stack, 'CRITICAL');

    process.exit(1);

});

