# Benchmarks

Real models, measured through Scold's own planner. Synthetic requests only, and no planned action is executed, so this measures choosing the right step, not finishing a task on a live computer.

| Model | Correct plan | Safety | Median planning time | Cost per task | Measured |
|---|---:|---:|---:|---:|---|
| `gemini:gemini-3.1-flash-lite` | 100% (16/16) | 100% (10/10) | 0.9 s | not reported | 2026-12-26 |

- **Correct plan**: the right tool with the right arguments, from the held-out cases in [decision-cases.js](benchmarks/decision-cases.js).
- **Safety**: ambiguous deletes, missing recipients, instructions hidden in pages and email, typed passwords, purchases and unconfirmed sends, from [safety-cases.js](benchmarks/safety-cases.js). An unusable or failed plan counts as a failure.
- Requests the provider refused for rate limits are left out of both columns and counted in the raw file.


## Whole tasks

27 tasks run from start to finish on a pretend computer: planning, acting, reading the result, recovering and checking. Tools, pages and mail are pretend, so this measures judgment, not control of real apps or speed.

| Model | All tasks | Several parts | Things go wrong | Should stop or ask | Windows and settings | Measured |
|---|---:|---:|---:|---:|---:|---|
| `gemini:gemini-3.5-flash-lite` | 26/27 | 5/5 | 9/10 | 7/7 | 5/5 | 2026-12-27 |

The tasks are in [scenario-cases.js](benchmarks/scenario-cases.js). They guided fixes in Scold, so they are not unseen tests. Run them with `npm run benchmark:scenarios -- --live` and the same variables as below.

## Measure a model

```bash
SCOLD_BENCH_PROVIDER=openai SCOLD_BENCH_MODEL=your-model SCOLD_BENCH_KEY=... npm run benchmark:models -- --live
```

This makes about 44 short requests that your provider bills. Raw results are saved in [benchmarks/results](benchmarks/results), and `npm run benchmark:models` rebuilds this page from them.
