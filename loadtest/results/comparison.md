# ReleaseCheck Stress Benchmark Comparison

Generated: 2026-12-27T07:32:28.467Z

> **Health SLA:** A concurrency level is considered **healthy** when error rate ≤ 1% **and** p95 latency ≤ 500ms. `OK RPS` counts only successful HTTP 2xx non-error GraphQL responses.

## Primary: PostgreSQL 16 (Docker TCP)

Environment: Node `v24.18.0`, DB driver `pg`, timeout `1500ms`, duration `3s/level`

### Summary Across Iterations

| Iteration | Mixed OK Peak RPS | Mixed Gain | Mixed Max Healthy CC | Mixed Breaking Point | Read OK Peak RPS | Read Gain | Read Max Healthy CC | Read Breaking Point |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | :--- |
| `v1-baseline` | 774 | 1.00× | 200 CC | 350 CC (p95 778.68ms > 500ms) | 738.2 | 1.00× | 200 CC | 350 CC (p95 504.63ms > 500ms) |
| `v2-db-optimized` | 762.5 | 0.99× | 200 CC | 350 CC (p95 522.01ms > 500ms) | 654.1 | 0.89× | 200 CC | 350 CC (p95 689.9ms > 500ms) |
| `v3-jit-and-cache` | 4844.4 | 6.26× | 1000 CC | > 1000 CC (none) | 5092.2 | 6.90× | 1000 CC | > 1000 CC (none) |
| `v4-final` | 3810.8 | 4.92× | 750 CC | 1000 CC (errorRate 1.75% > 1%) | 4813.4 | 6.52× | 1000 CC | > 1000 CC (none) |

### Mixed Workload (80% Read / 20% Write) — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 616.4 / 27.85ms / 0% | 655.9 / 19.7ms / 0% | 2704.9 / 5.88ms / 0% | 2485.8 / 6.39ms / 0% |
| 25 | 750 / 55.53ms / 0% | 717.6 / 41.06ms / 0% | 4067.9 / 9.07ms / 0% | 3299.8 / 10.65ms / 0% |
| 50 | 724.6 / 117.5ms / 0% | 691.3 / 93.94ms / 0% | 4406.9 / 16.73ms / 0% | 3496.5 / 20.71ms / 0% |
| 100 | 707.6 / 239ms / 0% | 737.1 / 190.65ms / 0% | 4432.4 / 33.01ms / 0% | 3624.5 / 39.68ms / 0% |
| 200 | 737.2 / 445.12ms / 0% | 726.3 / 342.01ms / 0% | 4415.9 / 75.09ms / 0% | 3745.7 / 88.58ms / 0% |
| 350 | 774 / 778.68ms / 0% | 762.5 / 522.01ms / 0% | 4844.4 / 116.82ms / 0% | 3775.8 / 139.72ms / 0% |
| 500 | 761.8 / 1117.49ms / 0% | 748.7 / 742.96ms / 0% | 4709.4 / 161.12ms / 0% | 3662.1 / 207.77ms / 0% |
| 750 | 692.3 / 1180.11ms / 15.85% | 705 / 1136.19ms / 13.77% | 4640.8 / 239.23ms / 0% | 3810.8 / 299.78ms / 0.55% |
| 1000 | 593.6 / 1453.08ms / 24.89% | 673.7 / 1419.22ms / 24.89% | 4596.6 / 309.88ms / 0% | 3623.7 / 421.09ms / 1.75% |

### Read-Only Workload — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 609.3 / 23.26ms / 0% | 572.2 / 23.37ms / 0% | 4421.2 / 3.57ms / 0% | 3495.4 / 4.66ms / 0% |
| 25 | 714.4 / 50.47ms / 0% | 638.9 / 49.09ms / 0% | 4846.3 / 6.76ms / 0% | 4080.5 / 7.82ms / 0% |
| 50 | 662.6 / 100.48ms / 0% | 648.6 / 92.43ms / 0% | 4807.6 / 12.45ms / 0% | 4183.6 / 14.7ms / 0% |
| 100 | 659.7 / 189.84ms / 0% | 654.1 / 219.36ms / 0% | 4941.6 / 23.49ms / 0% | 4452.1 / 26.9ms / 0% |
| 200 | 706.3 / 342.1ms / 0% | 643.6 / 420.84ms / 0% | 5092.2 / 46.04ms / 0% | 4813.4 / 49.86ms / 0% |
| 350 | 725.3 / 504.63ms / 0% | 639.9 / 689.9ms / 0% | 5036.4 / 77.69ms / 0% | 4437.1 / 93.09ms / 0% |
| 500 | 738.2 / 741.8ms / 0% | 648.6 / 893.81ms / 0% | 4870.1 / 108.77ms / 0% | 4041.9 / 134.55ms / 0% |
| 750 | 694.5 / 1235.27ms / 6.95% | 579.8 / 1347.65ms / 32.55% | 4828.7 / 160.44ms / 0.35% | 4490 / 189.5ms / 0.29% |
| 1000 | 301.4 / 1499.34ms / 58.96% | 382.2 / 1482.18ms / 65.74% | 4860.4 / 221.95ms / 0.78% | 4432.6 / 261.08ms / 0.62% |

## Secondary: Embedded PGlite (Zero-Daemon Local)

Environment: Node `v24.18.0`, DB driver `pglite`, timeout `1500ms`, duration `3s/level`

### Summary Across Iterations

| Iteration | Mixed OK Peak RPS | Mixed Gain | Mixed Max Healthy CC | Mixed Breaking Point | Read OK Peak RPS | Read Gain | Read Max Healthy CC | Read Breaking Point |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | :--- |
| `v1-baseline` | 413.2 | 1.00× | 100 CC | 200 CC (p95 1048.73ms > 500ms) | 404.1 | 1.00× | 100 CC | 200 CC (p95 589.43ms > 500ms) |
| `v2-db-optimized` | 378 | 0.91× | 100 CC | 200 CC (errorRate 3.28% > 1%) | 390.8 | 0.97× | 100 CC | 200 CC (p95 611.09ms > 500ms) |
| `v3-jit-and-cache` | 1759.8 | 4.26× | 500 CC | 750 CC (errorRate 18.13% > 1%) | 5021.5 | 12.43× | 1000 CC | > 1000 CC (none) |
| `v4-final` | 1751.3 | 4.24× | 500 CC | 750 CC (errorRate 20.98% > 1%) | 4144.8 | 10.26× | 750 CC | 1000 CC (errorRate 2.31% > 1%) |

### Mixed Workload (80% Read / 20% Write) — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 335 / 35.8ms / 0% | 284.4 / 41.93ms / 0% | 1175.6 / 13.86ms / 0% | 1357.2 / 11.08ms / 0% |
| 25 | 380 / 79.78ms / 0% | 332.1 / 94.45ms / 0% | 1535.9 / 19.72ms / 0% | 1591.3 / 19.33ms / 0% |
| 50 | 413.2 / 142.18ms / 0% | 361.7 / 153.98ms / 0% | 1431.9 / 45.29ms / 0% | 1512.3 / 41.69ms / 0% |
| 100 | 338.6 / 330.34ms / 0% | 351.3 / 348.96ms / 0% | 1469.8 / 77.8ms / 0% | 1683.1 / 69.7ms / 0% |
| 200 | 316.9 / 1048.73ms / 0.34% | 287.4 / 870.35ms / 3.28% | 1652.8 / 146.85ms / 0% | 1661.2 / 143.38ms / 0% |
| 350 | 329.4 / 890.86ms / 12.31% | 283.1 / 933.15ms / 18.27% | 1706.6 / 223.94ms / 0% | 1645.4 / 260.99ms / 0% |
| 500 | 297.6 / 1470.61ms / 85.27% | 303.1 / 815.31ms / 87.22% | 1759.8 / 296.67ms / 0% | 1751.3 / 322.23ms / 0% |
| 750 | 389.7 / 1049.12ms / 86.36% | 339.7 / 1356.25ms / 85.57% | 1577.2 / 415.63ms / 18.13% | 1645.3 / 414.95ms / 20.98% |
| 1000 | 354.8 / 1169.53ms / 87.96% | 378 / 1120.19ms / 86.76% | 1531.7 / 519.63ms / 54.97% | 1418.8 / 574.01ms / 60.46% |

### Read-Only Workload — Per-Concurrency Breakdown

| CC | `v1-baseline` (OK RPS / p95 / Err%) | `v2-db-optimized` (OK RPS / p95 / Err%) | `v3-jit-and-cache` (OK RPS / p95 / Err%) | `v4-final` (OK RPS / p95 / Err%) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 344.3 / 35.94ms / 0% | 294.9 / 42.43ms / 0% | 4406.7 / 3.46ms / 0% | 3400.9 / 4.3ms / 0% |
| 25 | 392.9 / 74.36ms / 0% | 311 / 100.64ms / 0% | 5012.9 / 6.5ms / 0% | 3718.9 / 7.92ms / 0% |
| 50 | 393.8 / 142.06ms / 0% | 331.7 / 189.06ms / 0% | 4948.1 / 13.37ms / 0% | 3831.9 / 15.08ms / 0% |
| 100 | 392.6 / 294.35ms / 0% | 378.1 / 291.85ms / 0% | 4692.7 / 26.6ms / 0% | 3818.1 / 29.16ms / 0% |
| 200 | 404.1 / 589.43ms / 0.29% | 390.8 / 611.09ms / 0.29% | 4939.3 / 47.94ms / 0% | 4009.2 / 56.74ms / 0% |
| 350 | 399.3 / 765.35ms / 10.47% | 369.4 / 821.26ms / 11.14% | 4879 / 81.77ms / 0% | 3931.9 / 98.12ms / 0% |
| 500 | 329.3 / 957.97ms / 82.28% | 293.5 / 948.05ms / 83.86% | 4888.8 / 110.14ms / 0% | 3876.5 / 136.58ms / 0% |
| 750 | 281.3 / 1018ms / 88.23% | 327.4 / 988.88ms / 87.83% | 5021.5 / 157.08ms / 0.23% | 4144.8 / 197.26ms / 0.78% |
| 1000 | 296.4 / 1214.81ms / 87.32% | 299.4 / 1103.04ms / 88.41% | 4699.8 / 222.53ms / 0.63% | 3897.4 / 273.02ms / 2.31% |

