# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/tinotechVNvip/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/tinotechVNvip/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a sealed DefiLlama snapshot of 758 DeFi protocols, scores every pre-token protocol by the market value its token could plausibly launch at, and emits a ranked board of 226 protocols, each with a concrete, protocol-specific farm plan. Valuations are calibrated from the snapshot itself — peer mcap/TVL medians by category and by TVL band, shrunk toward the global median and adjusted for growth, maturity, chain breadth and data confidence — never one flat multiple and never a hardcoded list of names.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

`main.ts` runs on Node.js 22.18 or later using only the standard library, fully offline and deterministic. It reads a snapshot JSON (a file, or a directory containing `snapshot.json`; at grading time the snapshot is provided at `/input/snapshot.json`) and writes `board.json`, the dashboard data, and `dossier.json` (built with `buildDossier` from `vendor/makefun-board.ts`) into the output directory.

## How it works

- **Calibration set**: the 119 already-traded, non-CEX protocols in the snapshot that have both a market cap and TVL. Their mcap/TVL ratios give a global median (0.214) plus per-category and per-TVL-band medians.
- **Base multiple**: the geometric mean of the category median and the TVL-band median, each shrunk toward the global median (shrinkage K=8) so thin categories cannot dominate, clipped to [0.03, 1.50].
- **Adjustments**: 7-day TVL growth with logarithmic damping (a +4,448% spike counts as roughly +60, not a 1.6× multiplier), maturity saturating at 4 years, a breadth bonus of +3% per extra chain (max 6), and a confidence multiplier that discounts rows with missing or extremely volatile data.
- **Board**: all 40 watchlist protocols plus every other eligible pre-token protocol (226 rows). `implied_value_usd` is a positive integer, strictly non-increasing with rank. Each row carries 7 farm steps generated from its own category family, chains, capital tier, 7-day trend and age — 1,582 steps, all distinct.
- **Dashboard**: a static, offline board with a Top-10 chart, watchlist-only toggle, confidence sorting, a method panel with a hand-worked example for the rank-1 row, and a per-protocol detail drawer that decomposes all five multipliers so the number on screen can be recomputed by hand.

## Repository layout

- `main.ts` — entrypoint: reads the snapshot, writes `board.json`, the dashboard payload, copies `dashboard/` and `screenshots/`, and writes `dossier.json` last.
- `lib/model.ts` — the scoring model (version `radar-2`): calibration, multipliers, ranking and farm-step generation.
- `vendor/makefun-board.ts` — make.fun's dossier builder, vendored byte-for-byte from the bounty kit.
- `dashboard/` — the static dashboard (`index.html`, `app.css`, `app.js`); no network references, renders entirely from the generated data file.
- `screenshots/` — board, protocol-detail and filtered views of the dashboard.
- `LICENSE` — MIT.

---

<sub>Entered on [make.fun](https://make.fun/?ref=cberhs11&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
