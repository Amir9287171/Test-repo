#!/usr/bin/env python3
"""Download Binance Spot 1-minute klines for ONE coin and pack it into one archive.

Usage:
    python download_and_pack.py BTCUSDT        # one coin (used by the CI matrix)
    python download_and_pack.py                # all coins sequentially (local use)

Output (per coin, a single xz stream with maximum compression):
    coin_data/<SYMBOL>/<SYMBOL>.tar.xz                  if size <= 90 MiB
    coin_data/<SYMBOL>/<SYMBOL>.tar.xz.part001, 002...  if larger (raw byte split)

Rebuild the full archive from parts:
    cat coin_data/BTCUSDT/BTCUSDT.tar.xz.part* > BTCUSDT.tar.xz
or extract directly:
    cat coin_data/BTCUSDT/BTCUSDT.tar.xz.part* | tar -xJ
"""
from __future__ import annotations

import datetime as dt
import io
import lzma
import os
import pathlib
import sys
import tarfile
import time
import zipfile

import requests

SYMBOLS = [
    "XRPUSDT", "HBARUSDT", "ALGOUSDT", "XLMUSDT", "LTCUSDT",
    "SOLUSDT", "AVAXUSDT", "APTUSDT", "SUIUSDT", "SEIUSDT",
    "LINKUSDT", "DOTUSDT", "ATOMUSDT", "GRTUSDT", "ARUSDT",
    "DOGEUSDT", "SHIBUSDT", "PEPEUSDT", "WIFUSDT", "BONKUSDT",
    "BNBUSDT", "CROUSDT", "BTCUSDT", "PAXGUSDT",
]
INTERVAL = "1m"
START_YEAR = 2017
BASE_URL = "https://data.binance.vision/data/spot"
OUTPUT_DIR = pathlib.Path("coin_data")
MAX_PART_BYTES = 90 * 1024 * 1024  # safely under GitHub's 100 MB hard limit
# Maximum xz compression: preset 9 + extreme, 128 MiB dictionary.
XZ_FILTERS = [{"id": lzma.FILTER_LZMA2, "preset": 9 | lzma.PRESET_EXTREME,
               "dict_size": 128 * 1024 * 1024}]

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "coin-data-archive/3.0"})


def month_iter(start_year: int, end_date: dt.date):
    year, month = start_year, 1
    while (year, month) < (end_date.year, end_date.month):
        yield year, month
        month += 1
        if month == 13:
            year, month = year + 1, 1


def fetch_zip(url: str) -> bytes | None:
    """Return archive bytes; 404 means the archive is not published."""
    for attempt in range(5):
        try:
            r = SESSION.get(url, timeout=(20, 180))
            if r.status_code == 404:
                return None
            if r.status_code in (418, 429, 500, 502, 503, 504):
                time.sleep(min(60, 3 * (attempt + 1) ** 2))
                continue
            r.raise_for_status()
            return r.content
        except requests.RequestException as exc:
            if attempt == 4:
                print(f"  ERROR {url}: {exc}", flush=True)
                return None
            time.sleep(min(60, 3 * (attempt + 1) ** 2))
    return None


def add_archive_to_tar(tar: tarfile.TarFile, data: bytes, arc_prefix: str) -> int:
    count = 0
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for info in zf.infolist():
                if info.is_dir() or not info.filename.lower().endswith(".csv"):
                    continue
                payload = zf.read(info)
                ti = tarfile.TarInfo(f"{arc_prefix}/{pathlib.PurePosixPath(info.filename).name}")
                ti.size = len(payload)
                ti.mtime = 0
                ti.mode = 0o644
                tar.addfile(ti, io.BytesIO(payload))
                count += 1
    except zipfile.BadZipFile:
        print("  WARNING: invalid ZIP archive; skipped", flush=True)
    return count


def fetch_month_or_days(tar, symbol: str, year: int, month: int, today: dt.date,
                        daily_fallback: bool) -> int:
    ym = f"{year}-{month:02d}"
    if (year, month) < (today.year, today.month):
        data = fetch_zip(f"{BASE_URL}/monthly/klines/{symbol}/{INTERVAL}/{symbol}-{INTERVAL}-{ym}.zip")
        if data:
            return add_archive_to_tar(tar, data, ym)
        if not daily_fallback:
            return 0
    # Current month, or a just-finished month whose monthly archive is not yet
    # published: use daily archives (available up to yesterday).
    nxt = dt.date(year + (month == 12), (month % 12) + 1, 1)
    day, end, n = dt.date(year, month, 1), min(nxt, today), 0
    while day < end:
        data = fetch_zip(f"{BASE_URL}/daily/klines/{symbol}/{INTERVAL}/{symbol}-{INTERVAL}-{day:%Y-%m-%d}.zip")
        if data:
            n += add_archive_to_tar(tar, data, day.strftime("%Y-%m-%d"))
        day += dt.timedelta(days=1)
    return n


def split_file(src: pathlib.Path, dest_prefix: pathlib.Path) -> list[pathlib.Path]:
    parts: list[pathlib.Path] = []
    with open(src, "rb") as f:
        i = 1
        while True:
            chunk = f.read(MAX_PART_BYTES)
            if not chunk:
                break
            p = dest_prefix.with_name(f"{dest_prefix.name}.part{i:03d}")
            p.write_bytes(chunk)
            parts.append(p)
            i += 1
    return parts


def download_coin(symbol: str, today: dt.date) -> None:
    out = OUTPUT_DIR / symbol
    out.mkdir(parents=True, exist_ok=True)
    final = out / f"{symbol}.tar.xz"
    tmp = out / f"{symbol}.tar.xz.tmp"
    last_done = (today.year, today.month - 1) if today.month > 1 else (today.year - 1, 12)

    csv_count = 0
    # Write to a temp file first so an interrupted run never damages a good archive.
    with lzma.LZMAFile(tmp, mode="wb", format=lzma.FORMAT_XZ, check=lzma.CHECK_CRC64,
                       filters=XZ_FILTERS) as xz, \
            tarfile.open(fileobj=xz, mode="w") as tar:
        for year, month in month_iter(START_YEAR, today):
            n = fetch_month_or_days(tar, symbol, year, month, today, (year, month) == last_done)
            csv_count += n
            if n:
                print(f"  {year}-{month:02d}: {n} CSV", flush=True)
        n = fetch_month_or_days(tar, symbol, today.year, today.month, today, False)
        csv_count += n
        if n:
            print(f"  {today:%Y-%m} (daily): {n} CSV", flush=True)

    if csv_count == 0:
        tmp.unlink(missing_ok=True)
        print(f"{symbol}: no published CSV archives found; nothing written.")
        return

    size = tmp.stat().st_size
    # Remove any previous output for this coin (old single file or old parts).
    for old in list(out.glob(f"{symbol}.tar.xz")) + list(out.glob(f"{symbol}.tar.xz.part*")):
        old.unlink()
    if size <= MAX_PART_BYTES:
        os.replace(tmp, final)
        print(f"{symbol}: {csv_count} CSV -> {final.name} ({size:,} bytes)")
    else:
        parts = split_file(tmp, final)
        tmp.unlink()
        print(f"{symbol}: {csv_count} CSV -> {len(parts)} parts, total {size:,} bytes")

    oversize = [p for p in out.iterdir() if p.stat().st_size > 99 * 1024 * 1024]
    if oversize:
        raise SystemExit(f"Files over GitHub limit: {oversize}")


def main() -> None:
    today = dt.datetime.now(dt.timezone.utc).date()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    symbols = [s.upper() for s in sys.argv[1:]] or SYMBOLS
    for index, symbol in enumerate(symbols, start=1):
        print(f"\n[{index}/{len(symbols)}] {symbol}", flush=True)
        download_coin(symbol, today)


if __name__ == "__main__":
    main()
