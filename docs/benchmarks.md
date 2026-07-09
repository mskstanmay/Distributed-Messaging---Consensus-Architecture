# Benchmarks

## Included Harness

The repository ships with a small baseline harness:

```bash
npm run benchmark
```

It measures:

- sequential publish time
- replay time
- approximate publish throughput

## What It Is Good For

- quick regressions after refactors
- sanity-checking local Compose behavior
- collecting first baseline numbers for README updates

## What It Does Not Replace

- realistic multi-publisher load testing
- mirror backlog stress testing
- failure injection
- soak tests

## Suggested Next Measurements

- parallel publish throughput by topic
- replay latency at 100, 1,000, and 10,000 message batch sizes
- mirror lag under sustained publish load
- rate-limiter behavior under burst traffic
