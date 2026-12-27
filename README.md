# QueueWake

[Open QueueWake](https://loaff123.github.io/queuewake/) · [简体中文](#简体中文)

Two extra agents are available for twenty minutes. Should they log on at the busiest
point or wait for a second possible surge? In the example the busiest block begins at
minute 15. Starting at minute 20 costs **0.18** more expected misses in forecast A but
avoids **1.27** in B. Both schedules use 40 extra scheduled agent-minutes.

QueueWake compares every grid start, carrying the full queue distribution across
periods. A miss is a blocked call, an abandonment or a caller still waiting at cutoff.
For each forecast subtract the fewest attainable expected misses. Pick the start with
the smallest **worst gap** across forecasts. No scenario probabilities are required.
This criterion can sacrifice performance in one forecast. With just one forecast the
best gap is always zero, even for a badly overloaded centre.

## Run

No runtime packages. Tested with Node 24.22.3. From the project folder run

```sh
node cli.mjs demo
node cli.mjs export examples/bank.json bank-run
node cli.mjs solve examples/reversal.json
```

The demo prints `startMinute` 20, `duration` 20 and `extra` 2. See the [exact output](evidence/demo.json).
The export command requires a new directory. Use the bank case to replay a published
50-minute count profile. Service assumptions are illustrative. Output estimates are model
calculations, with no measurements of field effectiveness.

For a private browser session, stage only the static files with Python 3.12 and serve locally.

```sh
python3 release.py --site preview/queuewake
python3 -m http.server 8000 --bind 127.0.0.1 --directory preview
```

Open [the local planner](http://127.0.0.1:8000/queuewake/). Use **Edit inputs** to change the opening
load or paste forecasts. Inspect any start and select a bar to see the queue at period
end. Use Tab and Enter or Space for buttons and arrow keys in the forecast list.
On narrow screens swipe the chart for longer horizons. Switch to **Forecast miss · reversal**
to see an earlier surge defeat the recommended plan. The optional test curve is kept
out of all three decisions. Download inputs before refreshing. Calculation continues
offline after initial load. A fresh load requires the site or local server.

## Data contract

Use [surge.json](examples/surge.json) as a template. Use counts only, without identifiers.
The CLI accepts a UTF-8 JSON file up to 16 KiB. Use unique field names. All settings
except the counts are integers.

| Key | Meaning |
|---|---|
| `base`, `extra` | Constant pool of 1–159 agents plus 1–6 for one block |
| `capacity` | Fixed total places including calls in service, from base + extra to 160 |
| `initial` | People in the system at opening, from zero to capacity. Fill all available places in service first |
| `minutes`, `handle`, `patience` | Period length, mean service and mean time to abandon while waiting, each 1–60 minutes |
| `forecasts` | 1–3 equally long lists of 2–24 expected offered counts per period, each 0–250 |
| `block` | Number of consecutive periods of relief, from 1 to the horizon length |
| `holdout` | Optional equal-length list of counts for separate scoring |

Very large combinations are rejected by a [work limit](REPORT.md). A malformed input exits
with code 2. `batch` reads a verification array from stdin, up to 64 cases and 16 KiB total
with the same aggregate work limit.

- `input.json` can be loaded again. `result.json` includes every timeline, zero-based start
  indices, forecast minima, the peak and stationary choices and any test curve outcomes.
- `choices.csv` reports losses and exposure by start minute and forecast. `max_regret` is
  always the planning score, including on rows labelled `holdout`.
- `timeline.csv` includes the probability of being full at each period end. Time is relative
  to opening. CSV scenario 1 corresponds to A. JSON arrays start at index zero.

## What can change the answer

Test the opening count and horizon before taking action. The pooled model lets busy
agents finish their calls. Each completion retires an excess place until the regular
pool size is restored. Expected excess busy time is reported separately. It can differ
between schedules and cannot predict overtime for named agents. There is no skills
routing, retrial traffic, payroll calculation, contractual service target or forecast
estimator. See the [technical report and counterexample](REPORT.md).

## Reproduce

```sh
node --test test.mjs
node simulate.mjs
taskset -c 0 node --max-old-space-size=192 benchmark.mjs --scores
taskset -c 0 node --max-old-space-size=192 benchmark.mjs --stress
taskset -c 0 node --max-old-space-size=192 benchmark.mjs
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -I -B reference.py
.venv/bin/python -B browser.py checks
python3 release.py QueueWake.zip
```

Use Linux with CPU 0 available for the pinned benchmarks and `chromium` on PATH for
the browser check. Use fresh output paths. For hosted checks append `--live` to the
browser command with a different output folder. The [runtime record](runtime.lock),
[acceptance gates](ACCEPTANCE.md) and [evidence](evidence) identify the reference run.

## Rights and data

Copyright 2026 loaff123. All rights reserved for original code, interface and text.
No third-party packages or fonts are bundled. Test tools retain their own licences.
The ten numeric observations in the bank example are from the published
[bank_calls example](https://pkg.robjhyndman.com/fpp3/reference/bank_calls.html)
(Jonathan Weinberg, 3 March 2003). No caller records or dataset distribution are included.

## 简体中文

两名坐席可以增援 20 分钟。默认例中，按来电量选时会从第 15 分钟开始。改在第 20 分钟开始，
情景 A 预计多出 0.18 通未接通，情景 B 少 1.27 通。两种方案都安排 40 人分钟增援。

未接通量包括满员拒接、排队放弃和截止时仍未接通的人。对每条预测，先算各起点比该情景最佳值
多出多少，再选择最大差距最小的方案。只有一条预测时，推荐方案的差距必为零，仍应查看未接通总量。

- 离线运行 `node cli.mjs demo`。用 `node cli.mjs export examples/bank.json bank-run`
  重放银行样例并导出到新目录。按上面的两条 Python 命令启动本地网页，访问
  [本地入口](http://127.0.0.1:8000/queuewake/)，点击右上角切换简中。
- 点击“编辑参数”，每行输入一个情景，每段填写预计呼入量，用逗号分隔。支持 1–3 个等长情景，
  每个 2–24 段，每段 0–250 通。时间为 1–60 整数分钟，总容量含通话中人数，最多 160。
  增援为连续若干段，每段增援 1–6 人。初始人数包括通话和等待两部分。
- 选择候选起点、情景和图中柱形查看积压。用“预测失准”案例检验建议失效的条件。
  可选检验曲线不参与选时。刷新前可下载输入、结果和两份 CSV，输入 JSON 可以重新载入。
- 银行样例只借用公开统计量，排班和服务时长均为假设。初始人数从 95 改到 91，推荐起点从
  第 0 分钟变成第 35 分钟。模型允许通话结束后再撤超编席位，额外忙碌时间单列。不能据此推算个人
  加班、工资或服务协议达标率。未经过真实中心的部署试验。
- 复现命令见上方 Reproduce，算法、性能和反例见[技术报告](REPORT.md)。
  原创代码与界面保留所有权利。测试依赖遵循各自许可。
