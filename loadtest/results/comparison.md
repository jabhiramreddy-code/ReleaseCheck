# ReleaseCheck Stress Benchmark Comparison

Generated: 2026-12-27T10:41:50.629Z

> **Health SLA:** A concurrency level is considered **healthy** when error rate ≤ 1% **and** p95 latency ≤ 500ms. `OK RPS` counts only successful HTTP 2xx non-error GraphQL responses.

## Primary: PostgreSQL 16 (Docker TCP)

Environment: Node `v24.18.0`, DB driver `pg`, timeout `1500ms`, duration `3s/level`

### Summary Across Iterations

| Iteration | Mixed OK Peak RPS | Mixed Gain | Mixed Max Healthy CC | Mixed Breaking Point | Read OK Peak RPS | Read Gain | Read Max Healthy CC | Read Breaking Point |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | :--- |
| `v1-baseline` | 774 | 1.00× | 200 CC | 350 CC (p95 778.68ms > 500ms) | 738.2 | 1.00× | 200 CC | 350 CC (p95 504.63ms > 500ms) |
| `v2-db-optimized` | 762.5 | 0.99× | 200 CC | 350 CC (p95 522.01ms > 500ms) | 654.1 | 0.89× | 200 CC | 350 CC (p95 689.9ms > 500ms) |
| `v3-jit-and-cache` | 4844.4 | 6.26× | 1000 CC | > 1000 CC (none) | 5092.2 | 6.90× | 1000 CC | > 1000 CC (none) |
| `v4-final` | 4728.1 | 6.11× | 1000 CC | > 1000 CC (none) | 5295.8 | 7.17× | 1000 CC | > 1000 CC (none) |

### Mixed Workload (80% Read / 20% Write) — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 616.4 / 27.85ms / 0% | 655.9 / 19.7ms / 0% | 2704.9 / 5.88ms / 0% | 1945.5 / 7.92ms / 0% |
| 25 | 750 / 55.53ms / 0% | 717.6 / 41.06ms / 0% | 4067.9 / 9.07ms / 0% | 3676.4 / 10.1ms / 0% |
| 50 | 724.6 / 117.5ms / 0% | 691.3 / 93.94ms / 0% | 4406.9 / 16.73ms / 0% | 4269.1 / 16.5ms / 0% |
| 100 | 707.6 / 239ms / 0% | 737.1 / 190.65ms / 0% | 4432.4 / 33.01ms / 0% | 4300.8 / 33.22ms / 0% |
| 200 | 737.2 / 445.12ms / 0% | 726.3 / 342.01ms / 0% | 4415.9 / 75.09ms / 0% | 4624.6 / 73.07ms / 0% |
| 350 | 774 / 778.68ms / 0% | 762.5 / 522.01ms / 0% | 4844.4 / 116.82ms / 0% | 4728.1 / 116.38ms / 0% |
| 500 | 761.8 / 1117.49ms / 0% | 748.7 / 742.96ms / 0% | 4709.4 / 161.12ms / 0% | 4608.8 / 166.15ms / 0% |
| 750 | 692.3 / 1180.11ms / 15.85% | 705 / 1136.19ms / 13.77% | 4640.8 / 239.23ms / 0% | 4360.9 / 258.46ms / 0% |
| 1000 | 593.6 / 1453.08ms / 24.89% | 673.7 / 1419.22ms / 24.89% | 4596.6 / 309.88ms / 0% | 4294.8 / 333.24ms / 0.15% |

### Read-Only Workload — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 609.3 / 23.26ms / 0% | 572.2 / 23.37ms / 0% | 4421.2 / 3.57ms / 0% | 4595.9 / 3.37ms / 0% |
| 25 | 714.4 / 50.47ms / 0% | 638.9 / 49.09ms / 0% | 4846.3 / 6.76ms / 0% | 5052.2 / 6.46ms / 0% |
| 50 | 662.6 / 100.48ms / 0% | 648.6 / 92.43ms / 0% | 4807.6 / 12.45ms / 0% | 4858.2 / 12.58ms / 0% |
| 100 | 659.7 / 189.84ms / 0% | 654.1 / 219.36ms / 0% | 4941.6 / 23.49ms / 0% | 4993.7 / 25.99ms / 0% |
| 200 | 706.3 / 342.1ms / 0% | 643.6 / 420.84ms / 0% | 5092.2 / 46.04ms / 0% | 5295.8 / 45.69ms / 0% |
| 350 | 725.3 / 504.63ms / 0% | 639.9 / 689.9ms / 0% | 5036.4 / 77.69ms / 0% | 4944.7 / 79.17ms / 0% |
| 500 | 738.2 / 741.8ms / 0% | 648.6 / 893.81ms / 0% | 4870.1 / 108.77ms / 0% | 4810.4 / 115.7ms / 0% |
| 750 | 694.5 / 1235.27ms / 6.95% | 579.8 / 1347.65ms / 32.55% | 4828.7 / 160.44ms / 0.35% | 5134 / 162.96ms / 0.22% |
| 1000 | 301.4 / 1499.34ms / 58.96% | 382.2 / 1482.18ms / 65.74% | 4860.4 / 221.95ms / 0.78% | 4948.9 / 213.42ms / 0.66% |

## Secondary: Embedded PGlite (Zero-Daemon Local)

Environment: Node `v24.18.0`, DB driver `pglite`, timeout `1500ms`, duration `3s/level`

### Summary Across Iterations

| Iteration | Mixed OK Peak RPS | Mixed Gain | Mixed Max Healthy CC | Mixed Breaking Point | Read OK Peak RPS | Read Gain | Read Max Healthy CC | Read Breaking Point |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | :--- |
| `v1-baseline` | 413.2 | 1.00× | 100 CC | 200 CC (p95 1048.73ms > 500ms) | 404.1 | 1.00× | 100 CC | 200 CC (p95 589.43ms > 500ms) |
| `v2-db-optimized` | 378 | 0.91× | 100 CC | 200 CC (errorRate 3.28% > 1%) | 390.8 | 0.97× | 100 CC | 200 CC (p95 611.09ms > 500ms) |
| `v3-jit-and-cache` | 1759.8 | 4.26× | 500 CC | 750 CC (errorRate 18.13% > 1%) | 5021.5 | 12.43× | 1000 CC | > 1000 CC (none) |
| `v4-final` | 1842.1 | 4.46× | 500 CC | 750 CC (errorRate 13.65% > 1%) | 5135.2 | 12.71× | 1000 CC | > 1000 CC (none) |

### Mixed Workload (80% Read / 20% Write) — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 335 / 35.8ms / 0% | 284.4 / 41.93ms / 0% | 1175.6 / 13.86ms / 0% | 1182.8 / 12.88ms / 0% |
| 25 | 380 / 79.78ms / 0% | 332.1 / 94.45ms / 0% | 1535.9 / 19.72ms / 0% | 1435.5 / 22.07ms / 0% |
| 50 | 413.2 / 142.18ms / 0% | 361.7 / 153.98ms / 0% | 1431.9 / 45.29ms / 0% | 1463.6 / 41.88ms / 0% |
| 100 | 338.6 / 330.34ms / 0% | 351.3 / 348.96ms / 0% | 1469.8 / 77.8ms / 0% | 1541 / 82.96ms / 0% |
| 200 | 316.9 / 1048.73ms / 0.34% | 287.4 / 870.35ms / 3.28% | 1652.8 / 146.85ms / 0% | 1777.3 / 132.53ms / 0% |
| 350 | 329.4 / 890.86ms / 12.31% | 283.1 / 933.15ms / 18.27% | 1706.6 / 223.94ms / 0% | 1842.1 / 222.66ms / 0% |
| 500 | 297.6 / 1470.61ms / 85.27% | 303.1 / 815.31ms / 87.22% | 1759.8 / 296.67ms / 0% | 1776 / 298.93ms / 0% |
| 750 | 389.7 / 1049.12ms / 86.36% | 339.7 / 1356.25ms / 85.57% | 1577.2 / 415.63ms / 18.13% | 1691.7 / 404.19ms / 13.65% |
| 1000 | 354.8 / 1169.53ms / 87.96% | 378 / 1120.19ms / 86.76% | 1531.7 / 519.63ms / 54.97% | 1613.8 / 539.81ms / 48.92% |

### Read-Only Workload — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 344.3 / 35.94ms / 0% | 294.9 / 42.43ms / 0% | 4406.7 / 3.46ms / 0% | 4703.5 / 3.4ms / 0% |
| 25 | 392.9 / 74.36ms / 0% | 311 / 100.64ms / 0% | 5012.9 / 6.5ms / 0% | 5093.1 / 6.44ms / 0% |
| 50 | 393.8 / 142.06ms / 0% | 331.7 / 189.06ms / 0% | 4948.1 / 13.37ms / 0% | 5109.5 / 11.78ms / 0% |
| 100 | 392.6 / 294.35ms / 0% | 378.1 / 291.85ms / 0% | 4692.7 / 26.6ms / 0% | 5135.2 / 24.34ms / 0% |
| 200 | 404.1 / 589.43ms / 0.29% | 390.8 / 611.09ms / 0.29% | 4939.3 / 47.94ms / 0% | 4963.5 / 45.96ms / 0% |
| 350 | 399.3 / 765.35ms / 10.47% | 369.4 / 821.26ms / 11.14% | 4879 / 81.77ms / 0% | 4573.4 / 101.24ms / 0% |
| 500 | 329.3 / 957.97ms / 82.28% | 293.5 / 948.05ms / 83.86% | 4888.8 / 110.14ms / 0% | 4599.6 / 114.98ms / 0% |
| 750 | 281.3 / 1018ms / 88.23% | 327.4 / 988.88ms / 87.83% | 5021.5 / 157.08ms / 0.23% | 4598.9 / 174.76ms / 0.25% |
| 1000 | 296.4 / 1214.81ms / 87.32% | 299.4 / 1103.04ms / 88.41% | 4699.8 / 222.53ms / 0.63% | 4632.4 / 231.94ms / 0.36% |

