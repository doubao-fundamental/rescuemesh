# RescueMesh

**Online rescue scheduling under incomplete information and continuous
perturbations — measured by its provable gap to an upper bound, reproducible
by anyone from the same seed in the browser.**

After a building collapse, victims with different severities and survival
deadlines are scattered across a rubble-blocked city. Responders (drones,
trucks, medics) must decide who goes where — without knowing where everyone
is, while aftershocks close roads and responders drop out. RescueMesh is a
deterministic simulator plus an online auction-based task-allocation planner
that prices each assignment by real A* travel time, victim severity,
responder capacity and deadline urgency, and refuses assignments that cannot
complete the rescue in time.

## The question this project answers

Not "does our planner beat a weak baseline on a fully-observed static
scenario" — that saturates and proves little. Instead:

> Under partial observability (victims unknown until scouted, with a limited
> scouting budget) and continuous perturbations (aftershocks, road closures,
> responder dropout), how far is online auction scheduling from a provable
> upper bound (oracle / relaxation bound), how far is greedy — and what does
> the information-budget vs. scheduling-quality trade-off curve look like?

Every number is reproducible: same seed, same scenario, same result, in the
browser or in Node, with a JSON result export.

## Pre-registered primary metric

Declared before the main build (2027-01-01), to prevent post-hoc metric
shopping:

- **Primary:** gap of the online planner's severity-weighted rescued score
  to the oracle upper bound on identical seeds, reported with paired
  bootstrap confidence intervals.
- **Secondary (fixed set):** greedy's gap on the same seeds, tail risk
  (worst-decile weighted score), worst-cluster rescue rate, replanning
  latency, and plan churn under perturbations.
- Bid weights are fixed; robustness is shown by a ±30% sensitivity sweep,
  not by tuning on test seeds.

## Foundation status (MACHINE AGE)

This repository is the entry for the MACHINE AGE hackathon
(2027-01-01 – 2027-03-31). The initial commit is a **pre-competition
foundation**: a deterministic simulation core (seeded scenario generation,
A* pathfinding, greedy / triage / auction allocation strategies, metrics and
benchmarking) built before the competition window. All substantial new
development — partial observability with belief maps and scouting budgets,
perturbation events with rolling replanning, the upper-bound gap statistics
package, and a real-city OSM map anchor — happens during the competition
period and lands as subsequent commits.

Foundation benchmark (200 paired seeded scenarios, 90 victims, 8 agents,
fully observed, static): auction rescue rate 0.996 vs greedy 0.892,
severity-weighted score +25.0% vs greedy. These numbers are a starting
point only; the competition build replaces this saturated setting with the
partially-observed, perturbed one above. Reproduce:
`node bench/stats.js 200 1` (deterministic).

## Run it

- Browser demo: open `index.html` (or serve this folder) — pick a seed and
  strategy, press Play, or compare all three strategies on one seed.
  No build step, no API key, works offline.
- Tests: `node tests/test_engine.js`
- Benchmark: `node bench/benchmark.js 30`

## Architecture

- `src/engine.js` — dependency-free simulation core (UMD: Node + browser).
- `index.html` — canvas demo.
- `tests/`, `bench/` — correctness tests (incl. severe-bug regressions) and
  the strategy benchmark / statistics.

## License

MIT.
