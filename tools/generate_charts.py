"""
Synthetic candlestick generator for the Up/Down game.

Produces an index-like (≈1% daily volatility) OHLC series driven by a
3-state Markov regime model: UP-trend, DOWN-trend, RANGE (mean-reverting).
Regimes are persistent, so reading momentum gives a real (but imperfect) edge.
No real ticker or real data is used; charts are fully invented.

Usage:  python3 -I generate_charts.py [out_path] [--n 300] [--seed 42]
"""
import argparse
import json
import math
import random
import sys

VISIBLE = 60          # candles shown before the guess
FUTURE = 15           # candles revealed after the guess
DAY = 86400
EPOCH = 1577923200    # 2020-01-02 00:00 UTC; time axis is hidden in the UI

# regime -> (daily drift, daily vol)
REGIMES = {
    "up":    (+0.0040, 0.010),
    "down":  (-0.0040, 0.012),
    "range": (0.0,     0.008),
}
# per-step probability of staying in the same regime (mean length ≈ 1/(1-p))
STAY = {"up": 0.98, "down": 0.98, "range": 0.95}


def next_regime(rng, cur):
    if rng.random() < STAY[cur]:
        return cur
    return rng.choice([r for r in REGIMES if r != cur])


def make_series(rng, n):
    price = rng.uniform(80, 500)
    anchor = price
    regime = rng.choice(list(REGIMES))
    candles, regimes = [], []
    for i in range(n):
        regime = next_regime(rng, regime)
        drift, vol = REGIMES[regime]
        if regime == "range":
            # pull toward a local anchor -> sideways chop
            drift = -0.08 * math.log(price / anchor)
        else:
            anchor = price
        # fat-ish tails: occasional shock day
        shock = rng.gauss(0, vol) * (2.5 if rng.random() < 0.04 else 1.0)
        gap = rng.gauss(0, vol * 0.25)
        o = price * math.exp(gap)
        c = o * math.exp(drift + shock)
        wick = abs(rng.gauss(0, vol * 0.5))
        h = max(o, c) * math.exp(wick * rng.random())
        l = min(o, c) * math.exp(-wick * rng.random())
        candles.append([round(o, 2), round(h, 2), round(l, 2), round(c, 2)])
        regimes.append(regime)
        price = c
    return candles, regimes


def make_chart(rng, idx):
    candles, _ = make_series(rng, VISIBLE + FUTURE)
    visible, future = candles[:VISIBLE], candles[VISIBLE:]
    ref, end = visible[-1][3], future[-1][3]
    if abs(end / ref - 1) < 0.003:      # too flat to judge -> reject
        return None
    return {
        "id": idx,
        "candles": visible,
        "future": future,
        "answer": "up" if end > ref else "down",
    }


def momentum_guess(chart, lookback=20):
    c = chart["candles"]
    return "up" if c[-1][3] > c[-lookback][3] else "down"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?", default="charts.json")
    ap.add_argument("--n", type=int, default=200)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    rng = random.Random(args.seed)
    ups, downs, idx = [], [], 0
    half = args.n // 2
    # build a balanced pool so "always up" scores exactly 50%
    while len(ups) < half or len(downs) < args.n - half:
        ch = make_chart(rng, idx)
        if ch is None:
            continue
        bucket = ups if ch["answer"] == "up" else downs
        cap = half if ch["answer"] == "up" else args.n - half
        if len(bucket) < cap:
            bucket.append(ch)
            idx += 1
    pool = ups + downs
    rng.shuffle(pool)
    for i, ch in enumerate(pool):
        ch["id"] = i

    acc = sum(momentum_guess(c) == c["answer"] for c in pool) / len(pool)
    print(f"charts={len(pool)} up={len(ups)} down={len(downs)} "
          f"momentum_baseline_acc={acc:.1%}", file=sys.stderr)

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({"version": 1, "format": "candle=[open,high,low,close]; "
                   "time is synthetic: EPOCH + i*DAY (axis hidden)",
                   "epoch": EPOCH, "day": DAY,
                   "visible": VISIBLE, "future": FUTURE,
                   "seed": args.seed, "charts": pool}, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
