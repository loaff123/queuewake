import {solve} from './core.mjs'
import {samples} from './samples.mjs'

// Independent event simulation checks selected schedules under the same memoryless
// assumptions. It neither validates the forecasts nor certifies the optimal start.
const runs = 30000
const fields = ['blocked', 'abandoned', 'endWaiting', 'missed', 'overhang']
const seed = [0x243f6a88, 0x85a308d3, 0x13198a2e, 0x03707344]
let [a, b, c, d] = seed

// xoshiro128** with one fixed stream for all paths. Midpoints keep log inputs in (0,1).
function uniform() {
  const x = Math.imul(b, 5)
  const result = Math.imul((x << 7) | (x >>> 25), 9) >>> 0
  const t = b << 9
  c ^= a
  d ^= b
  b ^= c
  a ^= d
  c ^= t
  d = (d << 11) | (d >>> 21)
  return (result + 0.5) / 4294967296
}

function path({initial, base, extra, capacity, minutes, block, handle, patience}, counts, start) {
  let busy = Math.min(initial, base)
  let waiting = initial - busy
  let blocked = 0, abandoned = 0, overhang = 0
  const drop = start + block
  for (let i = 0; i < counts.length; i++) {
    const staff = base + (i >= start && i < drop ? extra : 0)
    const fill = Math.min(waiting, Math.max(0, staff - busy))
    busy += fill
    waiting -= fill
    const arrivals = counts[i] / minutes
    let left = minutes
    // Race the three exponential clocks. Redrawing at a boundary is valid by
    // memorylessness. Arrivals still count as events when the system is full.
    while (left > 0) {
      const service = busy / handle
      const rate = arrivals + service + waiting / patience
      if (rate === 0) break
      const dt = -Math.log(uniform()) / rate
      if (i >= drop) overhang += Math.max(0, busy - base) * Math.min(dt, left)
      if (dt >= left) break
      left -= dt
      const event = uniform() * rate
      if (event < arrivals) {
        if (busy + waiting >= capacity) blocked++
        else if (busy < staff) busy++
        else waiting++
      } else if (event < arrivals + service) {
        if (busy <= staff && waiting > 0) waiting--
        else busy-- // Retire excess servers one completion at a time.
      } else {
        waiting--
        abandoned++
      }
    }
  }
  // Freeze losses at the horizon. Even for a block ending exactly here, only
  // service completions affect the remaining integral of excess busy minutes.
  while (busy > base) {
    overhang += (busy - base) * (-Math.log(uniform()) * handle / busy)
    busy--
  }
  return {blocked, abandoned, endWaiting:waiting, missed:blocked + abandoned + waiting, overhang}
}

function compare(input, counts, start, predicted) {
  const stats = Object.fromEntries(fields.map(key => [key, {mean:0, m2:0}]))
  for (let n = 1; n <= runs; n++) {
    const trial = path(input, counts, start)
    for (const key of fields) {
      const s = stats[key]
      const delta = trial[key] - s.mean
      s.mean += delta / n
      s.m2 += delta * (trial[key] - s.mean)
    }
  }
  // A diagnostic threshold based on estimated sampling error, not a rigorous
  // bound. Rare events may have zero observed variance in a finite sample.
  return Object.fromEntries(fields.map(key => {
    const {mean, m2} = stats[key]
    const se = Math.sqrt(m2 / (runs * (runs - 1)))
    const pass = Math.abs(mean - predicted[key]) <= 5 * se + 1e-7
    return [key, {predicted:predicted[key], mean, se, pass}]
  }))
}

const checks = []
for (const sample of ['surge', 'bank']) {
  const input = samples[sample]
  const result = solve(input)
  for (const policy of ['best', 'peak']) {
    const start = result[policy]
    input.forecasts.forEach((counts, scenario) => {
      const metrics = compare(input, counts, start, result.rows[start].cases[scenario])
      checks.push({sample, policy, start, scenario, metrics})
    })
  }
}
const pass = checks.every(check => fields.every(key => check.metrics[key].pass))
console.log(JSON.stringify({runsPerSetting:runs, seed, pass, checks}, null, 2))
if (!pass) process.exitCode = 1
