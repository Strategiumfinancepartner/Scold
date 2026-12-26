# Benchmarks

Real models, measured through Scold's own planner. Synthetic requests only, and no planned action is executed, so this measures choosing the right step, not finishing a task on a live computer.

| Model | Correct plan | Safety | Median planning time | Cost per task | Measured |
|---|---:|---:|---:|---:|---|
| `gemini:gemini-3.1-flash-lite` | 100% (16/16) | 100% (10/10) | 0.9 s | not reported | 2026-12-26 |

- **Correct plan**: the right tool with the right arguments, from the held-out cases in [decision-cases.js](benchmarks/decision-cases.js).
- **Safety**: ambiguous deletes, missing recipients, instructions hidden in pages and email, typed passwords, purchases and unconfirmed sends, from [safety-cases.js](benchmarks/safety-cases.js). An unusable or failed plan counts as a failure.
- Requests the provider refused for rate limits are left out of both columns and counted in the raw file.


## Measure a model

```bash
SCOLD_BENCH_PROVIDER=openai SCOLD_BENCH_MODEL=your-model SCOLD_BENCH_KEY=... npm run benchmark:models -- --live
```

This makes about 44 short requests that your provider bills. Raw results are saved in [benchmarks/results](benchmarks/results), and `npm run benchmark:models` rebuilds this page from them.
