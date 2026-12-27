# QueueWake | release gates before implementation

Choose a single contiguous block on a grid. Enumerate all starts against 1–3 forecasts.
Minimise worst excess expected missed calls versus the best start for each forecast.
Missed = blocked + abandoned + still waiting at horizon. Same number of scheduled extra
agent minutes across starts. Report expected pooled excess busy minutes separately.
No individual shift assignments, payroll guarantees, measured impact or SLA estimates.

* Validate counts, capacity, work, times, keys and files. A corrupt input and a preemptive
  shift-end mutation must fail. Preserve a counterexample to the peak rule and a tie.
* At least 40 independent small instances including zero, congestion and nonempty opening.
  Compare each start, expected losses and queue exposure, overhang and ranking to independent
  matrix exponentials within 1e-7 (allow tied decisions within 1e-7). Require flow balance.
* Compare highest summed arrivals and an independent-period stationary finite-queue selector
  to the transient choice using identical feasible blocks, forecasts and transient scoring.
  Include published five-minute count example and 100 seeded profiles. Save losses, ties,
  failures, timings and method. Reject material regret increases over either candidate.
* CPU only, 192 MiB JS old space. 24 periods, 3 forecasts, 30 places, 3 relief agents
  and published case each below 4 s warm on one reference core and 250 MiB peak RSS.
* One-command demo, editable bilingual browser, keyboard and 320/390/768/1366 px,
  subpath reload, download parity, no unexpected requests, errors or overflow. Check staged
  and live assets separately. Independent review and replay ZIP in fresh directory.
* Any core failure blocks acceptance. Remote identity, full histories, legal and privacy
  review precede publication. Live verification has a separate status.

## Additional gate after forecast-shift experiment

Before exposing an optional holdout, require bit-identical choices with or without it.
Reproduce the worst observed reversal from trial index 15 in CLI, browser and export.
Reject malformed holdout lengths, validate work including the holdout and make clear that
the holdout evaluates an already chosen time. Retain the original three samples.
