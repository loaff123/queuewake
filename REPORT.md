# Moving a relief block through a finite queue

The highest-volume window can start before or after the best time to add staff.
In [two illustrative forecasts](examples/surge.json) moving two agents from +15 to +20
minutes reduces worst regret from 2.025 to 0.760 calls. In the bank replay the move
goes the other way. The best block starts at opening, 35 minutes **before** the
highest-volume block. Neither example establishes a universal rule.

## Decision and scope

A supervisor has one fixed pool and a fixed block of relief. All grid starts are
feasible. No additional paid block can be bought. The
[limited-hours staffing study](https://business.columbia.edu/faculty/research/improved-heuristic-staffing-telephone-call-centers-limited-operating-hours)
documents lag and period averaging as weaknesses of independent stationary periods.
[Time-varying staffing research](https://doi.org/10.1287/mnsc.1070.0821) studies
stabilising service over time. The [MiContact Center guide](https://www.mitel.com/sites/default/files/s3_imports/Applications/Contact%20Center/MiContact%20Center%20Business/MiContact%20Center%20Business%20for%20MiVB/9.1/en/MiContactCenter_UserGuide.pdf)
discusses Erlang C and the limitations of assuming no blocking or abandonment.

This tool addresses a narrower planning question. How much worse could a fixed
start be than the best start for each of several forecasts? It combines a transient
finite queue, enumerated placements and a separate challenge curve. The underlying
methods are established. There has been no customer trial or head-to-head deployment.

## Model and implementation

For period length D minutes and expected offered count v, arrivals form a Poisson
process at rate v/D. Service and patience are independent exponentials with means
H and P minutes. All callers and agents are exchangeable. If n people are present
and b are busy, completions occur at b/H and abandonments at (n−b)/P. Arrivals at
total capacity K are blocked. Initially fill available staff from the given opening
population. At the upward staffing change fill new positions immediately.

On the downward change, keep all started calls. If b exceeds the base c by j, the
next completion reduces j by one. No replacement starts until a place is free.
This pooled rule assumes that any finishing position can be withdrawn. It can
understate paid overtime where particular relief agents must stay with their calls.
Conditional on j at the drop, expected excess busy minutes are the sum over i from
1 through j of i H / (c + i), including beyond cutoff. Different starts can incur
different excess time even under identical scheduled minutes.

`core.mjs` represents ordinary states by n and excess states by (n,j).
For each constant-rate segment it applies uniformisation to the generator Q.
The rate q is the arrival rate plus the maximum departure rate. One discrete step
uses I + Q/q, including blocked self-loops. Split time so the Poisson mean qΔ ≤ 20.
Start at weight 1, multiply by qΔ/k for each term and normalise the series after the
mode when the last unnormalised term is at most 1e−18. The remaining ratios decrease.
For occupation time use the reverse cumulative weight strictly above each index,
divided by q. This avoids subtracting a near-one CDF from one. Floating point mass and
flow are checked per interval at 1e−9 and 1e−7 respectively. No formal roundoff bound
is claimed.

Integrate arrival rate at capacity and abandonment rate, add expected final queue
length, and obtain M(start, forecast). Integrating queue length gives caller-minutes.
For each forecast subtract its minimum M across starts. Choose the earliest start
within 1e−8 of the smallest maximum difference. This optimises a worst gap among
**expectations** for the supplied forecasts. It gives no guarantee for a realised
path. The test curve is scored only after all decisions are fixed.

For S candidate starts, E relief agents and U the sum across all curves and periods
of ceil((v + KD/min(H,P))/20), work is proportional to S(E+1)(K+1)U times a bounded
Poisson series length. The first factor product is capped at 4,500,000 including
any holdout. Memory uses a few state vectors and one output record per start,
curve and period. The UI uses a reusable module worker. JSON, CSV and the CLI use
the same engine. This design trades large-scale optimisation for transparent
enumeration. A full-day, multi-skill centre would require another model.

## Controls and evidence

All policies get the same dates, opening load, forecasts, horizon and scheduled
minutes, one CPU and the same process budget. Peak chooses the largest sum of counts
across forecasts and periods in the block. Stationary uses the birth-death equilibrium
ratio λ/(min(n,c)/H + max(0,n−c)/P) for each n above zero with the period's scheduled
staff c. It minimises worst regret on stationary blocking plus abandonment totals,
discarding boundary state. It is an independent-period finite-queue baseline adapted
to this problem. It does not implement a vendor product. Score all three selections
with the transient engine. Runtimes below include the alternatives together.

[100 generated pairs](evidence/scores.json) use seed 43704. Each has 12 five-minute
periods with noisy peaks two periods apart, a 1–5 period block and one hidden curve
whose peak offset from the first is −2 through +3. Every trial retains its inputs
and choices. The additional curve is synthetic, with no influence on selection.

| Selector | Mean worst regret | Mean misses on hidden curve | Mean excess busy min on planning curves |
|---|---:|---:|---:|
| Transient | 0.5185 | 12.4677 | 1.732 |
| Peak | 1.1045 | 12.7522 | 2.075 |
| Stationary | 0.9901 | 12.7305 | 2.060 |

Weak dominance on the planning criterion follows from enumeration. Gains above
1e−7 occurred in 76 and 66 cases against peak and stationary. On hidden curves
the win/tie/loss counts were **49/24/27** and **43/34/23**. The largest reversal
against peak ([index 15](examples/reversal.json)) has 18.564 expected misses for
the recommendation versus 16.390 at peak. A surge arrived earlier than either
planning profile anticipated. This case was selected after evaluation. These rates
are specific to the generator and the queue assumptions.

The [bank replay](examples/bank.json) uses the ten numerical observations shown in
[the fpp3 documentation](https://pkg.robjhyndman.com/fpp3/reference/bank_calls.html)
from 07:00 through 07:45 on 3 March 2003. Treating handled volume as offered demand
can undercount blocked and abandoned calls. The assumed initial population of 95,
90 base agents, five extra agents, 125 places, five-minute mean service and
four-minute mean patience are hypothetical. A 15-minute block at opening yields
82.278 expected misses against 82.810 for both alternatives. At initial population
91 the peak block wins, at 92 opening wins by just 0.014 calls. Appending one
zero-demand period at 95 raises peak regret to 4.739. Check both boundaries with
site data before interpreting a small difference.

| Verification | Result in the recorded environment |
|---|---|
| [Dense matrix exponential](evidence/reference.json) | Separate busy/waiting state pairs and integrated reward columns. 55 inputs, 176 starts, 357 comparisons. Maximum reported absolute error 9e−12, no decision gap above 1e−7 |
| [Event simulation](evidence/simulation.json) | 30,000 paths per setting, six settings from bank and surge, 30 scalar checks. Maximum discrepancy 2.15 estimated standard errors, threshold 5 SE + 1e−7. A diagnostic under the same assumptions |
| [Tests](test.mjs) | 11 groups include a preemptive mutant rejected by a two-call analytic case, invalid capacity, time scaling and a holdout that reverses the ranking |
| [CPU timings](evidence/times.json) | Five warm runs on one AMD EPYC 9V74 core, Node 24.22.3, 192 MiB old space. Medians 9.03 ms for surge and 210.03 ms for bank. Peak RSS 41,188 KiB |
| [Stress](evidence/stress.json) | 24 periods × 3 curves × 21 starts with 30 places and three extra agents. Median 323.57 ms, maximum 368.60 ms, peak RSS 46,492 KiB |
| [Browser](browser.py) | Chromium on Linux, widths 320/390/768/1366. Subpath, reload, keyboard, labelled controls, local editing, failure recovery, language switch, offline downloads and CLI byte comparison. No physical mobile or screen-reader testing |

Review found a stale period on changing start, worker retry failure and an unbounded
batch reader. The tests now exercise period selection, injected startup failure and
batch rejection. A separate download check exposed last-bit differences across
engines. Normalising the recurrence removed that discrepancy in the tested builds.
Reproduction commands and licence information are in [README](README.md).

## 中文摘要

在相同排班人分钟下，比较固定增援时窗。模型保留跨时段队列及增援结束时尚在服务的人员。
100 组合成预测中，动态选时的平均最坏后悔值为 0.5185 通，峰值法为 1.1045，稳态法为 0.9901。
这一指标本就是优化目标。换用不参与选时的检验曲线，动态方案相对峰值法有 49 胜、24 平、
27 负。银行样例只重放公开的十个统计量，无法证明实际节省。请复核初始人数、服务分布、
截止规则和人员退出条件。
