#!/usr/bin/env python3
"""Download Binance Spot 1-minute historical klines and store each coin as .tar.xz.

The script downloads Binance public data archives (monthly archives for completed
months and daily archives for the current month), extracts their CSVs, and packs
them into coin_data/<SYMBOL>/<SYMBOL>.tar.xz.

Only the Python standard library and requests are required.
"""
from __future__ import annotations

import calendar
import datetime as dt
import io
import lzma
import os
import pathlib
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
WORK_DIR = pathlib.Path("work_download")
SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "coin-data-archive/1.0"})


def month_iter(start_year: int, end_date: dt.date):
    year, month = start_year, 1
    while (year, month) < (end_date.year, end_date.month):
        yield year, month
        month += 1
        if month == 13:
            year, month = year + 1, 1


def fetch_zip(url: str) -> bytes | None:
    """Return archive bytes; 404 means the archive is not published/available."""
    for attempt in range(5):
        try:
            response = SESSION.get(url, timeout=(20, 180))
            if response.status_code == 404:
                return None
            if response.status_code in (418, 429, 500, 502, 503, 504):
                time.sleep(min(60, 3 * (attempt + 1) ** 2))
                continue
            response.raise_for_status()
            return response.content
        except requests.RequestException as exc:
            if attempt == 4:
                print(f"  ERROR {url}: {exc}")
                return None
            time.sleep(min(60, 3 * (attempt + 1) ** 2))
    return None


def add_archive_to_tar(tar: tarfile.TarFile, data: bytes, arc_prefix: str) -> int:
    """Add CSV members from a Binance ZIP to tar; return number of CSVs added."""
    count = 0
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for info in zf.infolist():
                if info.is_dir() or not info.filename.lower().endswith(".csv"):
                    continue
                payload = zf.read(info)
                member_name = f"{arc_prefix}/{pathlib.PurePosixPath(info.filename).name}"
                ti = tarfile.TarInfo(member_name)
                ti.size = len(payload)
                ti.mtime = 0
                ti.mode = 0o644
                tar.addfile(ti, io.BytesIO(payload))
                count += 1
    except zipfile.BadZipFile:
        print("  WARNING: invalid ZIP archive; skipped")
    return count


def download_coin(symbol: str, today: dt.date) -> None:
    work = WORK_DIR / symbol
    work.mkdir(parents=True, exist_ok=True)
    output = OUTPUT_DIR / symbol
    output.mkdir(parents=True, exist_ok=True)
    archive_path = output / f"{symbol}.tar.xz"
    tmp_path = archive_path.with_suffix(".tar.xz.tmp")

    # Download into a temporary tar first, so an interrupted run does not
    # replace a previously completed archive.
    csv_count = 0
    downloaded_bytes = 0
    with tarfile.open(tmp_path, mode="w:xz", preset=9) as tar:
        for year, month in month_iter(START_YEAR, today):
            ym = f"{year}-{month:02d}"
            filename = f"{symbol}-{INTERVAL}-{ym}.zip"
            url = f"{BASE_URL}/monthly/klines/{symbol}/{INTERVAL}/{filename}"
            data = fetch_zip(url)
            if data:
                n = add_archive_to_tar(tar, data, ym)
                csv_count += n
                downloaded_bytes += len(data)
                if n:
                    print(f"  {ym}: {n} CSV")
        # Current month: use daily archives up to yesterday; this avoids
        # relying on a not-yet-published monthly archive.
        day = today.replace(day=1)
        while day < today:
            filename = f"{symbol}-{INTERVAL}-{day:%Y-%m-%d}.zip"
            url = f"{BASE_URL}/daily/klines/{symbol}/{INTERVAL}/{filename}"
            data = fetch_zip(url)
            if data:
                n = add_archive_to_tar(tar, data, day.strftime("%Y-%m-%d"))
                csv_count += n
                downloaded_bytes += len(data)
                if n:
                    print(f"  {day}: {n} CSV")
            day += dt.timedelta(days=1)

    if csv_count == 0:
        tmp_path.unlink(missing_ok=True)
        print(f"{symbol}: no published CSV archives found; nothing written.")
        return

    os.replace(tmp_path, archive_path)
    print(
        f"{symbol}: packed {csv_count} CSV files; "
        f"downloaded ZIP bytes={downloaded_bytes:,}; "
        f"archive={archive_path} ({archive_path.stat().st_size:,} bytes)"
    )


def main() -> None:
    today = dt.datetime.now(dt.timezone.utc).date()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    for index, symbol in enumerate(SYMBOLS, start=1):
        print(f"\n[{index}/{len(SYMBOLS)}] {symbol}", flush=True)
        download_coin(symbol, today)
    # Temporary directory is only a workspace; remove it if empty.
    try:
        WORK_DIR.rmdir()
    except OSError:
        pass


if __name__ == "__main__":
    main()
