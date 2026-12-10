#!/usr/bin/env python3
"""
دانلود ستون‌های taker-buy و تعداد معاملات از کندل‌های ۱ دقیقه‌ای اسپات بایننس
برای BTC, ETH, PAXG, SOL, XRP — ماه به ماه از data.binance.vision

خروجی: برای هر نماد یک فایل  taker_<SYMBOL>.csv  با ستون‌های
    open_time_ms, number_of_trades, taker_buy_base_volume
و در پایان همه‌ی آن‌ها در یک آرشیو  taker_data.zip  (و اگر py7zr نصب باشد taker_data.7z) بسته می‌شوند.

اجرا:
    python download_taker.py                 # همه‌ی ۵ ارز
    python download_taker.py BTCUSDT ETHUSDT # فقط بعضی ارزها
    python download_taker.py --selftest      # تست بدون اینترنت

پیش‌نیاز: فقط پایتون ۳.۸ به بالا (کتابخانه‌ی اضافه لازم نیست).
اسکریپت قابل ادامه است: ماه‌هایی که قبلاً گرفته شده‌اند دوباره دانلود نمی‌شوند.
"""
import csv
import io
import os
import sys
import time
import zipfile
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

BASE = "https://data.binance.vision/data/spot/monthly/klines/{sym}/1m/{sym}-1m-{y:04d}-{m:02d}.zip"
SYMBOLS = ["BTCUSDT", "ETHUSDT", "PAXGUSDT", "SOLUSDT", "XRPUSDT"]
# اولین ماه‌های ممکن (ماه‌های قبل از شروع فهرست بایننس 404 می‌دهند و رد می‌شوند)
START = {"BTCUSDT": (2018, 1), "ETHUSDT": (2018, 1), "XRPUSDT": (2018, 5),
         "SOLUSDT": (2020, 8), "PAXGUSDT": (2020, 8)}
END = (2026, 5)  # آخرین ماه کامل دیتای شما
OUT_DIR = "taker_out"
CACHE_DIR = os.path.join(OUT_DIR, "months")
WORKERS = 4
RETRIES = 4


def months(start, end):
    y, m = start
    while (y, m) <= end:
        yield y, m
        m += 1
        if m == 13:
            y, m = y + 1, 1


def to_ms(ts):
    """بایننس از ۲۰۲۵ به بعد در اسپات open_time را به میکروثانیه می‌دهد."""
    ts = int(ts)
    if ts > 10**14:      # میکروثانیه
        return ts // 1000
    return ts            # میلی‌ثانیه


def parse_month_zip(raw_bytes):
    """بایت‌های یک زیپ ماهانه را می‌خواند و ردیف‌های (open_time_ms, trades, taker_buy_base) برمی‌گرداند."""
    rows = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        name = zf.namelist()[0]
        with zf.open(name) as f:
            reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8"))
            for i, rec in enumerate(reader):
                if not rec:
                    continue
                if i == 0 and not rec[0].strip().lstrip("-").isdigit():
                    continue  # سطر عنوان
                if len(rec) < 10:
                    continue
                rows.append((to_ms(rec[0]), int(rec[8]), rec[9]))
    return rows


def download(url):
    last = None
    for attempt in range(RETRIES):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "taker-downloader/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None  # این ماه برای این نماد وجود ندارد
            last = e
        except Exception as e:  # noqa: BLE001
            last = e
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"دانلود ناموفق: {url} ({last})")


def month_path(sym, y, m):
    return os.path.join(CACHE_DIR, sym, f"{sym}-{y:04d}-{m:02d}.csv")


def fetch_month(sym, y, m):
    path = month_path(sym, y, m)
    if os.path.exists(path):
        return sym, y, m, "cached", None
    raw = download(BASE.format(sym=sym, y=y, m=m))
    if raw is None:
        return sym, y, m, "missing", None
    rows = parse_month_zip(raw)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".part"
    with open(tmp, "w", newline="") as f:
        w = csv.writer(f)
        w.writerows(rows)
    os.replace(tmp, path)
    return sym, y, m, "ok", len(rows)


def merge_symbol(sym):
    out = os.path.join(OUT_DIR, f"taker_{sym}.csv")
    n = 0
    last_ts = -1
    with open(out, "w", newline="") as fo:
        w = csv.writer(fo)
        w.writerow(["open_time_ms", "number_of_trades", "taker_buy_base_volume"])
        for y, m in months(START[sym], END):
            p = month_path(sym, y, m)
            if not os.path.exists(p):
                continue
            with open(p, newline="") as fi:
                for rec in csv.reader(fi):
                    ts = int(rec[0])
                    if ts <= last_ts:      # حذف تکراری‌ها / ترتیب نادرست
                        continue
                    w.writerow(rec)
                    last_ts = ts
                    n += 1
    return out, n


def pack(files):
    zpath = os.path.join(OUT_DIR, "taker_data.zip")
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for fpath in files:
            z.write(fpath, os.path.basename(fpath))
    print("ساخته شد:", zpath, f"({os.path.getsize(zpath) / 1e6:.1f} MB)")
    try:
        import py7zr  # type: ignore
        p7 = os.path.join(OUT_DIR, "taker_data.7z")
        with py7zr.SevenZipFile(p7, "w") as z:
            for fpath in files:
                z.write(fpath, os.path.basename(fpath))
        print("ساخته شد:", p7, f"({os.path.getsize(p7) / 1e6:.1f} MB)")
    except ImportError:
        print("py7zr نصب نیست؛ همان zip را آپلود کنید (کافی است).")


def run(symbols):
    os.makedirs(CACHE_DIR, exist_ok=True)
    jobs = [(s, y, m) for s in symbols for y, m in months(START[s], END)]
    print(f"تعداد فایل ماهانه: {len(jobs)}")
    done = 0
    missing = []
    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        futs = [ex.submit(fetch_month, *j) for j in jobs]
        for fu in as_completed(futs):
            sym, y, m, status, n = fu.result()
            done += 1
            if status == "missing":
                missing.append(f"{sym}-{y}-{m:02d}")
            if done % 25 == 0 or done == len(jobs):
                print(f"  {done}/{len(jobs)}")
    if missing:
        print(f"ماه‌های ناموجود در بایننس ({len(missing)}):", ", ".join(sorted(missing)[:20]),
              "..." if len(missing) > 20 else "")
    outs = []
    for s in symbols:
        path, n = merge_symbol(s)
        print(f"{s}: {n:,} ردیف → {path}")
        outs.append(path)
    pack(outs)


def selftest():
    """تست تجزیه‌گر بدون اینترنت: با و بدون سطر عنوان، میلی‌ثانیه و میکروثانیه."""
    def make(rows, header):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            body = io.StringIO()
            w = csv.writer(body)
            if header:
                w.writerow(["open_time", "open", "high", "low", "close", "volume", "close_time",
                            "quote_volume", "count", "taker_buy_volume", "taker_buy_quote_volume", "ignore"])
            w.writerows(rows)
            z.writestr("x.csv", body.getvalue())
        return buf.getvalue()
    base_ms = 1514764800000  # 2018-01-01
    r_ms = [[base_ms + i * 60000, 1, 2, 0.5, 1.5, 10, base_ms + i * 60000 + 59999, 15, 7 + i, f"{3.5 + i:.1f}", 5, 0]
            for i in range(3)]
    r_us = [[(base_ms + i * 60000) * 1000] + r[1:] for i, r in enumerate(r_ms)]
    a = parse_month_zip(make(r_ms, False))
    b = parse_month_zip(make(r_us, True))
    assert a == b == [(base_ms, 7, "3.5"), (base_ms + 60000, 8, "4.5"), (base_ms + 120000, 9, "5.5")], (a, b)
    assert list(months((2025, 11), (2026, 2))) == [(2025, 11), (2025, 12), (2026, 1), (2026, 2)]
    print("selftest OK")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:]]
    if "--selftest" in args:
        selftest()
        sys.exit(0)
    syms = [a.upper() for a in args] or SYMBOLS
    for s in syms:
        if s not in START:
            sys.exit(f"نماد ناشناخته: {s} (مجاز: {', '.join(SYMBOLS)})")
    run(syms)
