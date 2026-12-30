#!/usr/bin/env python3
"""Download Binance Spot 1m klines and store them as a lossless columnar xz file.

    python download_and_pack.py BTCUSDT            # download + pack one coin
    python download_and_pack.py                    # all coins
    python download_and_pack.py unpack BTCUSDT     # rebuild the original CSVs in restored/
    python download_and_pack.py compare BTCUSDT    # size vs. plain tar.xz

Output: coin_data/<SYMBOL>/<SYMBOL>.kc.xz  (or .part001, .part002 ... if > 90 MiB)
"""
from __future__ import annotations

import datetime as dt
import io
import json
import lzma
import os
import pathlib
import struct
import sys
import tarfile
import time
import zipfile

import numpy as np

SYMBOLS = [
    "BTCUSDT", "ETHUSDT", "BNBUSDT", "XRPUSDT", "SOLUSDT",
    "TRXUSDT", "DOGEUSDT", "ADAUSDT", "SHIBUSDT", "AVAXUSDT",
    "DOTUSDT", "LINKUSDT", "LTCUSDT", "BCHUSDT", "XLMUSDT",
    "ATOMUSDT", "UNIUSDT", "ETCUSDT", "FILUSDT", "APTUSDT",
    "ARBUSDT", "OPUSDT", "NEARUSDT", "ICPUSDT", "INJUSDT",
    "SUIUSDT", "SEIUSDT", "TIAUSDT", "STXUSDT", "IMXUSDT",
    "FETUSDT", "GRTUSDT", "ALGOUSDT", "HBARUSDT", "VETUSDT",
    "ARUSDT", "PEPEUSDT", "WIFUSDT", "BONKUSDT", "FLOKIUSDT",
    "JUPUSDT", "PYTHUSDT", "WLDUSDT", "ENAUSDT", "ETHFIUSDT",
    "EIGENUSDT", "ONDOUSDT", "AAVEUSDT", "SNXUSDT", "CRVUSDT",
    "LDOUSDT", "COMPUSDT", "ZECUSDT", "DASHUSDT", "PAXGUSDT",
    "ZILUSDT", "CHZUSDT", "ENJUSDT", "MANAUSDT", "SANDUSDT",
    "AXSUSDT", "GALAUSDT", "APEUSDT", "SUSHIUSDT", "YFIUSDT",
    "RUNEUSDT", "KSMUSDT", "CELOUSDT", "BATUSDT", "QTUMUSDT",
    "IOTAUSDT", "NEOUSDT", "ONTUSDT", "ZRXUSDT", "ANKRUSDT",
    "SKLUSDT", "BANDUSDT", "KAVAUSDT", "RLCUSDT", "MASKUSDT",
    "DYDXUSDT", "GMXUSDT", "PENDLEUSDT", "JOEUSDT", "CAKEUSDT",
]
INTERVAL = "1m"
START_YEAR = 2017
BASE_URL = "https://data.binance.vision/data/spot"
OUTPUT_DIR = pathlib.Path("coin_data")
MAX_PART_BYTES = 90 * 1024 * 1024
XZ_FILTERS = [{"id": lzma.FILTER_LZMA2, "preset": 9 | lzma.PRESET_EXTREME,
               "dict_size": 128 * 1024 * 1024, "pb": 0}]
PRICE = (1, 2, 3, 4)


# ---------------------------------------------------------------- codec
def predict(a, b, factor):
    return np.rint(a.astype(np.float64) * b.astype(np.float64) * factor).astype(np.int64)


def transform(c, meta, inverse):
    """Turn raw integer columns into small residuals, or back again."""
    scale = [10.0 ** (z - d) for d, z in meta]
    q_factor = scale[5] * scale[4] / scale[7]
    t_factor = scale[9] / scale[10] * scale[7]
    out = [None] * 12

    def taker_pred(vol, quote, base):
        ratio = np.divide(quote.astype(np.float64), vol.astype(np.float64),
                          out=np.zeros(len(vol)), where=vol != 0)
        return np.rint(base * ratio * t_factor).astype(np.int64)

    if not inverse:
        o, h, l, cl = (c[i] for i in PRICE)
        out[0] = np.diff(np.diff(c[0], prepend=0), prepend=0)
        out[6] = np.diff(c[6] - c[0], prepend=0)
        out[1] = o - np.concatenate(([0], cl[:-1]))
        out[4] = cl - o
        out[2] = h - np.maximum(o, cl)
        out[3] = np.minimum(o, cl) - l
        out[5], out[8], out[9], out[11] = c[5], c[8], c[9], np.diff(c[11], prepend=0)
        out[7] = c[7] - predict(c[5], cl, q_factor)
        out[10] = c[10] - taker_pred(c[5], c[7], c[9])
    else:
        out[0] = np.cumsum(np.cumsum(c[0]))
        out[6] = np.cumsum(c[6]) + out[0]
        out[4] = np.cumsum(c[1] + c[4])          # close = sum of all moves
        out[1] = out[4] - c[4]
        out[2] = c[2] + np.maximum(out[1], out[4])
        out[3] = np.minimum(out[1], out[4]) - c[3]
        out[5], out[8], out[9], out[11] = c[5], c[8], c[9], np.cumsum(c[11])
        out[7] = c[7] + predict(out[5], out[4], q_factor)
        out[10] = c[10] + taker_pred(out[5], out[7], out[9])
    return out


def pack_column(x):
    z = ((x << 1) ^ (x >> 63)).view(np.uint64)   # zigzag
    top = int(z.max())
    w = 1 if top < 2**8 else 2 if top < 2**16 else 4 if top < 2**32 else 8
    # byte shuffle: all low bytes together, then the next ones ...
    return w, z.astype(f"<u{w}").view(np.uint8).reshape(-1, w).T.tobytes()


def unpack_column(buf, n, w):
    z = np.frombuffer(buf, np.uint8).reshape(w, n).T.tobytes()
    z = np.frombuffer(z, f"<u{w}").astype(np.uint64)
    return (z >> np.uint64(1)).view(np.int64) ^ -((z & np.uint64(1)).view(np.int64))


def parse_csv(data: bytes):
    eol = "\r\n" if b"\r\n" in data else "\n"
    rows = [line.split(",") for line in data.decode("ascii").split(eol) if line]
    cols = list(zip(*rows, strict=True))
    if len(cols) != 12:
        raise ValueError("unexpected column count")
    decs = [len(col[0].partition(".")[2]) for col in cols]
    ints = [[int(v.replace(".", "")) for v in col] for col in cols]

    def zeros(values):
        z = 0
        while z < 18 and any(values) and all(v % 10 ** (z + 1) == 0 for v in values):
            z += 1
        return z

    price_z = min(zeros(ints[i]) for i in PRICE)
    meta, arrays = [], []
    for i, col in enumerate(ints):
        z = price_z if i in PRICE else zeros(col)
        meta.append((decs[i], z))
        arrays.append(np.array([v // 10 ** z for v in col], dtype=np.int64))
    return arrays, meta, eol


def format_csv(arrays, meta, eol) -> bytes:
    cols = []
    for x, (d, z) in zip(arrays, meta):
        values = [v * 10 ** z for v in x.tolist()]
        if d:
            p = 10 ** d
            cols.append([f"{v // p}.{v % p:0{d}d}" for v in values])
        else:
            cols.append([str(v) for v in values])
    return "".join(",".join(r) + eol for r in zip(*cols)).encode("ascii")


def decode_block(head, body: bytes) -> bytes:
    if head["raw"]:
        return body
    n, pos, cols = head["rows"], 0, []
    for w in head["widths"]:
        cols.append(unpack_column(body[pos:pos + n * w], n, w))
        pos += n * w
    return format_csv(transform(cols, head["meta"], True), head["meta"], head["eol"])


def encode_block(name: str, data: bytes) -> bytes:
    """One CSV -> header + body. Verified byte for byte; raw copy if it can't be exact."""
    try:
        arrays, meta, eol = parse_csv(data)
        packed = [pack_column(x) for x in transform(arrays, meta, False)]
        head = {"name": name, "raw": False, "rows": len(arrays[0]), "meta": meta,
                "eol": eol, "widths": [w for w, _ in packed]}
        body = b"".join(b for _, b in packed)
        if decode_block(head, body) != data:
            raise ValueError("round trip mismatch")
    except (ValueError, OverflowError) as exc:
        print(f"  WARNING {name}: stored raw ({exc})", flush=True)
        head, body = {"name": name, "raw": True}, data
    head["size"] = len(body)
    h = json.dumps(head, separators=(",", ":")).encode()
    return struct.pack("<I", len(h)) + h + body


def read_blocks(stream):
    while prefix := stream.read(4):
        head = json.loads(stream.read(struct.unpack("<I", prefix)[0]))
        yield head["name"], decode_block(head, stream.read(head["size"]))


# ---------------------------------------------------------------- download
def fetch_zip(url: str) -> bytes | None:
    """None only for 404. Any other failure aborts, so no archive gets a silent hole."""
    import requests
    error = None
    for attempt in range(6):
        try:
            r = requests.get(url, timeout=(20, 180), headers={"User-Agent": "coin-data-archive/4.0"})
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.content
        except requests.RequestException as exc:
            error = exc
            time.sleep(min(60, 3 * (attempt + 1) ** 2))
    raise RuntimeError(f"download failed: {url}: {error}")


def csvs(period: str, symbol: str, stamp: str):
    data = fetch_zip(f"{BASE_URL}/{period}/klines/{symbol}/{INTERVAL}/{symbol}-{INTERVAL}-{stamp}.zip")
    if data is None:
        return []
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        return [(f"{stamp}/{pathlib.PurePosixPath(n).name}", zf.read(n))
                for n in zf.namelist() if n.lower().endswith(".csv")]


def all_csvs(symbol: str, today: dt.date):
    last_done = (today.replace(day=1) - dt.timedelta(days=1))
    year, month = START_YEAR, 1
    while (year, month) <= (today.year, today.month):
        current = (year, month) == (today.year, today.month)
        found = [] if current else csvs("monthly", symbol, f"{year}-{month:02d}")
        if not found and (current or (year, month) == (last_done.year, last_done.month)):
            day = dt.date(year, month, 1)
            while day < today and day.month == month:
                found += csvs("daily", symbol, day.isoformat())
                day += dt.timedelta(days=1)
        if found:
            print(f"  {year}-{month:02d}: {len(found)} CSV", flush=True)
        yield from found
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)


def output_files(symbol: str) -> list[pathlib.Path]:
    return sorted((OUTPUT_DIR / symbol).glob(f"{symbol}.kc.xz*"))


def download_coin(symbol: str, today: dt.date) -> None:
    out = OUTPUT_DIR / symbol
    out.mkdir(parents=True, exist_ok=True)
    tmp = out / f"{symbol}.tmp"
    count = 0
    with lzma.open(tmp, "wb", format=lzma.FORMAT_XZ, filters=XZ_FILTERS) as xz:
        for name, data in all_csvs(symbol, today):
            xz.write(encode_block(name, data))
            count += 1
    if not count:
        tmp.unlink()
        print(f"{symbol}: nothing published")
        return
    # remove previous output, including the old tar.xz format
    for old in output_files(symbol) + list(out.glob(f"{symbol}.tar.xz*")):
        if old != tmp:
            old.unlink()
    size = tmp.stat().st_size
    final = out / f"{symbol}.kc.xz"
    if size <= MAX_PART_BYTES:
        os.replace(tmp, final)
    else:
        with open(tmp, "rb") as f:
            i = 1
            while chunk := f.read(MAX_PART_BYTES):
                final.with_name(f"{final.name}.part{i:03d}").write_bytes(chunk)
                i += 1
        tmp.unlink()
    print(f"{symbol}: {count} CSV, {size:,} bytes")


def load(symbol: str):
    """Yield (name, original_csv_bytes) from the stored files."""
    parts = output_files(symbol)
    if not parts:
        raise SystemExit(f"no packed data for {symbol}")
    joined = io.BytesIO(b"".join(p.read_bytes() for p in parts))
    with lzma.open(joined) as xz:
        yield from read_blocks(xz)


def unpack(symbol: str) -> None:
    for name, data in load(symbol):
        path = pathlib.Path("restored") / symbol / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    print(f"restored/{symbol}")


def compare(symbol: str) -> None:
    buf = io.BytesIO()
    with lzma.open(buf, "wb", filters=XZ_FILTERS) as xz, tarfile.open(fileobj=xz, mode="w") as tar:
        for name, data in load(symbol):
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    old, new = len(buf.getvalue()), sum(p.stat().st_size for p in output_files(symbol))
    print(f"tar.xz: {old:,}  columnar: {new:,}  ratio: {old / new:.2f}x")


def main() -> None:
    args = sys.argv[1:]
    if args and args[0] in ("unpack", "compare"):
        for s in args[1:]:
            (unpack if args[0] == "unpack" else compare)(s.upper())
        return
    today = dt.datetime.now(dt.timezone.utc).date()
    for symbol in [s.upper() for s in args] or SYMBOLS:
        print(symbol, flush=True)
        download_coin(symbol, today)


if __name__ == "__main__":
    main()
