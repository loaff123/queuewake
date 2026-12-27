"""Compare the CLI with a dense continuous-time Markov reward process on small cases."""

import json
import math
import os
from pathlib import Path
import random
import subprocess

for key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "BLIS_NUM_THREADS"):
    os.environ[key] = "1"

import numpy as np
from scipy.linalg import expm

SEED = 193817
TOL = 1e-7
REWARDS = ("blocked", "abandoned", "waitMinutes", "overhang", "completed")


def fixtures():
    cases = [
        (1, 1, 2, 0, 1, 1, 1, 1, [[0, 0, 0]]),
        (1, 3, 10, 10, 1, 12, 12, 1, [[0, 0, 0, 0], [0, 3, 12, 0]]),
        (2, 2, 4, 4, 12, 1, 1, 2, [[16, 16], [0, 0]]),
        (5, 3, 10, 0, 1, 12, 1, 1, [[0, 30], [30, 0], [30, 30]]),
        (1, 2, 7, 5, 2, 9, 5, 2, [[5, 0, 2, 9, 4], [5, 0, 2, 9, 4]]),
    ]
    rng = random.Random(SEED)
    draw = rng.randint
    for _ in range(50):
        base, extra, periods = draw(1, 5), draw(1, 3), draw(2, 8)
        capacity = draw(base + extra, 10)
        forecasts = [[draw(0, 16) for _ in range(periods)] for _ in range(draw(1, 3))]
        cases.append((base, extra, capacity, draw(0, capacity), draw(1, 12), draw(1, 12),
                      draw(1, 12), draw(1, periods), forecasts))
    keys = "base extra capacity initial minutes handle patience block forecasts".split()
    return [dict(zip(keys, case, strict=True)) for case in cases]


def dispatch(busy, waiting, scheduled):
    take = min(waiting, max(0, scheduled - busy))
    return busy + take, waiting - take


def simulate(cfg, forecast, start):
    base = cfg["base"]
    capacity = cfg["capacity"]
    duration = cfg["minutes"]
    maximum = base + cfg["extra"]
    states = [(b, q) for b in range(maximum + 1) for q in range(capacity - b + 1)
              if q == 0 or b >= base]
    index = {state: i for i, state in enumerate(states)}
    n = len(states)
    mass = np.zeros(n)
    mass[index[dispatch(0, cfg["initial"], base)]] = 1
    totals = np.zeros(len(REWARDS))

    for period, count in enumerate(forecast):
        scheduled = maximum if start <= period < start + cfg["block"] else base
        arrival = count / duration
        # Move waiting people into newly available places at the grid boundary.
        p = np.zeros(n)
        for state, prob in zip(states, mass):
            p[index[dispatch(*state, scheduled)]] += prob

        # exp([[Q,R],[0,0]] t) gives both the transition matrix and the
        # time integral of exp(Q u) R. A blocked arrival only earns a reward.
        matrix = np.zeros((n + len(REWARDS),) * 2)
        for i, (busy, waiting) in enumerate(states):
            if waiting and busy < scheduled:
                continue  # unreachable after dispatch
            full = busy + waiting == capacity
            departure = busy / cfg["handle"]
            abandon = waiting / cfg["patience"]
            if not full:
                matrix[i, index[dispatch(busy, waiting + 1, scheduled)]] += arrival
            if busy:
                matrix[i, index[dispatch(busy - 1, waiting, scheduled)]] += departure
            if waiting:
                matrix[i, index[busy, waiting - 1]] += abandon
            matrix[i, i] = -matrix[i, :n].sum()
            matrix[i, n:] = (arrival if full else 0, abandon, waiting,
                              max(0, busy - scheduled), departure)
        result = p @ expm(duration * matrix)[:n]
        mass = result[:n]
        totals += result[n:]

    scores = dict(zip(REWARDS, totals))
    busy, waiting = np.array(states).T
    scores["endWaiting"] = mass @ waiting
    scores["missed"] = scores["blocked"] + scores["abandoned"] + scores["endWaiting"]
    # Above base, no job can enter service until excess staffing drains.
    # Each level k lasts handle/k minutes in expectation, including at cutoff.
    for k in range(base + 1, maximum + 1):
        scores["overhang"] += mass[busy >= k].sum() * (k - base) * cfg["handle"] / k
    flow = cfg["initial"] + sum(forecast) - scores.pop("completed") - mass @ busy
    if abs(mass.sum() - 1) > 1e-10 or abs(flow - scores["missed"]) > TOL:
        raise AssertionError("reference probability or flow imbalance")
    return scores, flow


def check(inputs, results):
    errors = {}
    comparisons = ties = starts = 0

    def compare(key, actual, expected):
        if type(actual) not in (float, int) or not math.isfinite(actual) or abs(actual - expected) > TOL:
            raise AssertionError(f"{location} {key} got {actual}, expected {expected}")
        errors[key] = max(errors.get(key, 0.0), float(abs(actual - expected)))

    for i, (cfg, result) in enumerate(zip(inputs, results, strict=True)):
        forecasts = cfg["forecasts"]
        size = len(forecasts[0]) - cfg["block"] + 1
        starts += size
        losses = np.empty((size, len(forecasts)))
        for start, row in zip(range(size), result["rows"], strict=True):
            location = f"input {i}, start {start}"
            compare("start", row["start"], start)
            for j, (forecast, case) in enumerate(zip(forecasts, row["cases"], strict=True)):
                location = f"input {i}, start {start}, forecast {j}"
                expected, flow = simulate(cfg, forecast, start)
                for key, value in expected.items():
                    compare(key, case[key], value)
                compare("flow", case["blocked"] + case["abandoned"] + case["endWaiting"], flow)
                losses[start, j] = expected["missed"]
                comparisons += 1
        regrets = (losses - losses.min(axis=0)).max(axis=1)
        for start, row in enumerate(result["rows"]):
            location = f"input {i}, start {start}"
            compare("regret", row["regret"], regrets[start])
        best = result["best"]
        if type(best) is not int or not 0 <= best < size:
            raise AssertionError(f"input {i} invalid best start {best}")
        location = f"input {i}, chosen start {best}"
        compare("decision", float(regrets[best]), regrets.min())
        ties += int(np.count_nonzero(regrets <= regrets.min() + TOL) > 1)

    return {"seed": SEED, "inputs": len(inputs), "starts": starts, "comparisons": comparisons,
            "ties": ties, "tolerance": TOL,
            "maxAbsError": {k: float(f"{v:.1g}") for k, v in errors.items()}}


if __name__ == "__main__":
    inputs = fixtures()
    output = subprocess.check_output(
        ["node", "--max-old-space-size=192", "cli.mjs", "batch"],
        cwd=Path(__file__).resolve().parent, input=json.dumps(inputs), text=True,
    )
    print(json.dumps(check(inputs, json.loads(output)), allow_nan=False))
