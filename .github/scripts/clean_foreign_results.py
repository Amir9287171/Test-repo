#!/usr/bin/env python3
"""پوشه‌های نتیجه‌ی کوین‌های دیگر را از single_coin_backtest_results/<COIN>/<unit>/ حذف می‌کند.
بدون checkout کار می‌کند (فقط index). APPLY=true یعنی حذف و push؛ وگرنه فقط گزارش."""
import os, re, json, subprocess, sys
from collections import defaultdict

RES = "single_coin_backtest_results"
FLAG = "single_coin_aggregated/incomplete_files.flag"
APPLY = os.environ.get("APPLY") == "true"

def git(*a, inp=None):
    return subprocess.run(["git", "-c", "core.quotepath=off", *a], input=inp, check=True,
                          capture_output=True, text=True).stdout

def run():
    git("fetch", "--depth", "1", "origin", "main")
    head = git("rev-parse", "FETCH_HEAD").strip()
    git("read-tree", head)
    files = git("ls-tree", "-r", "-z", "--name-only", head, "--", RES).split("\0")
    have = set(files)
    dirs = defaultdict(lambda: defaultdict(list))
    for p in files:
        x = p.split("/")
        if len(x) >= 5 and not x[1].startswith("_"):
            dirs[(x[1], x[2])][x[3]].append(p)

    remove, fixed, bad = [], set(), 0
    for (coin, unit), subs in sorted(dirs.items()):
        own = [s for s in subs if s.startswith(coin + "-")]
        foreign = [s for s in subs if not s.startswith(coin + "-")]
        done = f"{RES}/_done/{coin}/{re.sub(r'_(1m|5m|15m|30m|1h|4h|24h)$', '', unit)}.json"
        expected = json.loads(git("show", f"{head}:{done}")).get("files") if done in have else None
        if foreign and not own:
            print(f"⚠️ {coin}/{unit}: هیچ پوشه‌ای با نام همین کوین نیست؛ دست نمی‌زنم.")
            bad += 1
            continue
        for s in foreign:
            remove += subs[s]
        ok = len(own) == expected
        bad += not ok
        if ok:
            fixed.add(f"{coin}/{unit}")
        if foreign or not ok:
            print(f"{'✅' if ok else '⚠️'} {coin}/{unit}: غریبه={len(foreign)} باقی‌مانده={len(own)} انتظار={expected}")

    print(f"\n📊 فایل برای حذف: {len(remove)} | ترکیب سالم بعد از پاک‌سازی: {len(fixed)} | مشکل‌دار: {bad}")
    if not APPLY:
        print("ℹ️ حالت آزمایشی؛ چیزی تغییر نکرد.")
        return True

    if remove:
        git("update-index", "-z", "--force-remove", "--stdin", inp="".join(p + "\0" for p in remove))
    if git("ls-tree", "--name-only", head, "--", FLAG).strip():
        old = git("show", f"{head}:{FLAG}").splitlines()
        new = [l for l in old if l.strip() not in fixed]
        if new != old:
            blob = git("hash-object", "-w", "--stdin", inp="".join(l + "\n" for l in new)).strip()
            git("update-index", "--cacheinfo", f"100644,{blob},{FLAG}")
    tree = git("write-tree").strip()
    if tree == git("rev-parse", f"{head}^{{tree}}").strip():
        print("ℹ️ تغییری لازم نبود.")
        return True
    commit = git("commit-tree", tree, "-p", head, "-m", "remove foreign-coin results").strip()
    r = subprocess.run(["git", "push", "origin", f"{commit}:refs/heads/main"])
    return r.returncode == 0

for _ in range(5):
    if run():
        sys.exit(0)
    print("⚠️ push رد شد؛ دوباره از آخرین نسخه...")
sys.exit("❌ push ناموفق بود.")
