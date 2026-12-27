import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

function parseArgs(argv) {
  const args = {
    url: 'http://127.0.0.1:4000/graphql',
    label: 'run',
    out: null,
    timeoutMs: 1500,
    durationSec: 4,
    workload: 'mixed', // mixed | read | write
    levels: [10, 25, 50, 100, 200, 350, 500, 750, 1000],
    seedCount: 20,
  };

  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === '--url' && next) {
      args.url = next;
      i++;
    } else if (key === '--label' && next) {
      args.label = next;
      i++;
    } else if (key === '--out' && next) {
      args.out = next;
      i++;
    } else if (key === '--timeout-ms' && next) {
      args.timeoutMs = Number(next);
      i++;
    } else if (key === '--duration-sec' && next) {
      args.durationSec = Number(next);
      i++;
    } else if (key === '--workload' && next) {
      args.workload = next;
      i++;
    } else if (key === '--levels' && next) {
      args.levels = next.split(',').map((n) => Number(n.trim())).filter((n) => n > 0);
      i++;
    } else if (key === '--seed-count' && next) {
      args.seedCount = Number(next);
      i++;
    }
  }
  return args;
}

const LIST_QUERY = `query ListReleases {
  releases {
    id
    name
    date
    status
    additionalInfo
    completedStepIds
    completedMask
    completedCount
    totalSteps
    steps {
      id
      key
      label
      completed
    }
    createdAt
    updatedAt
  }
}`;

const CREATE_MUTATION = `mutation CreateRelease($input: CreateReleaseInput!) {
  createRelease(input: $input) {
    id
  }
}`;

const TOGGLE_MUTATION = `mutation ToggleStep($input: ToggleReleaseStepInput!) {
  toggleReleaseStep(input: $input) {
    id
    status
    completedMask
    completedCount
  }
}`;

function postGraphQL(urlObj, agent, bodyString, timeoutMs) {
  const lib = urlObj.protocol === 'https:' ? https : http;
  const startedAt = performance.now();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      resolve({
        ...outcome,
        latencyMs: performance.now() - startedAt,
      });
    };

    const req = lib.request(
      {
        protocol: urlObj.protocol,
        hostname: urlObj.hostname,
        port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
        path: `${urlObj.pathname}${urlObj.search}`,
        method: 'POST',
        agent,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyString),
          Accept: 'application/json',
        },
        timeout: timeoutMs,
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          if (status < 200 || status >= 300) {
            finish({ ok: false, timeout: false, status, raw });
            return;
          }
          const hasGraphQLError = raw.includes('"errors"');
          finish({ ok: !hasGraphQLError, timeout: false, status, raw });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
      finish({ ok: false, timeout: true, status: 0, raw: '' });
    });

    req.on('error', () => {
      finish({ ok: false, timeout: false, status: 0, raw: '' });
    });

    req.write(bodyString);
    req.end();
  });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function seedIfNeeded(urlObj, agent, seedCount) {
  const existingRes = await postGraphQL(
    urlObj,
    agent,
    JSON.stringify({ query: 'query { releases { id } }' }),
    10000
  );
  if (!existingRes.ok) {
    throw new Error(`Failed to query target GraphQL endpoint ${urlObj.href}: HTTP ${existingRes.status}`);
  }
  const existingIds = JSON.parse(existingRes.raw).data.releases.map((r) => r.id);
  const missing = Math.max(0, seedCount - existingIds.length);
  for (let i = 0; i < missing; i++) {
    const day = String(((existingIds.length + i) % 28) + 1).padStart(2, '0');
    const body = JSON.stringify({
      query: CREATE_MUTATION,
      variables: {
        input: {
          name: `Release ${existingIds.length + i + 1}.0.0`,
          date: `2026-12-${day}T10:00:00.000Z`,
          additionalInfo: 'Seeded for ReleaseCheck stress benchmark.',
          completedStepIds: i % 3 === 0 ? [0, 1, 2, 3, 4, 5, 6] : i % 3 === 1 ? [0, 1, 2] : [],
        },
      },
    });
    const res = await postGraphQL(urlObj, agent, body, 10000);
    if (!res.ok) {
      throw new Error(`Failed to seed release #${i + 1}: HTTP ${res.status}`);
    }
    existingIds.push(JSON.parse(res.raw).data.createRelease.id);
  }
  return existingIds;
}

async function runLevel(urlObj, agent, releaseIds, opts, concurrency) {
  const listPayload = JSON.stringify({ query: LIST_QUERY });
  const latencies = [];
  let totalRequests = 0;
  let errorCount = 0;
  let timeoutCount = 0;
  let seq = 0;

  const endAt = performance.now() + opts.durationSec * 1000;
  const wallStart = performance.now();

  const pickBody = () => {
    const n = seq++;
    const shouldWrite =
      opts.workload === 'write' || (opts.workload === 'mixed' && n % 5 === 0);
    if (!shouldWrite) return listPayload;
    const releaseId = releaseIds[n % releaseIds.length];
    const stepId = n % 7;
    const completed = ((n >> 3) & 1) === 0;
    return JSON.stringify({
      query: TOGGLE_MUTATION,
      variables: { input: { releaseId, stepId, completed } },
    });
  };

  const workers = Array.from({ length: concurrency }, async () => {
    while (performance.now() < endAt) {
      const outcome = await postGraphQL(urlObj, agent, pickBody(), opts.timeoutMs);
      totalRequests++;
      if (outcome.ok) {
        latencies.push(outcome.latencyMs);
      } else {
        errorCount++;
        if (outcome.timeout) timeoutCount++;
      }
    }
  });

  await Promise.all(workers);

  const elapsedSec = Math.max(0.001, (performance.now() - wallStart) / 1000);
  latencies.sort((a, b) => a - b);

  const successCount = totalRequests - errorCount;
  const rps = Number((totalRequests / elapsedSec).toFixed(1));
  const successRps = Number((successCount / elapsedSec).toFixed(1));
  const errorRatePct = Number(((errorCount / Math.max(1, totalRequests)) * 100).toFixed(2));
  const p50Ms = percentile(latencies, 50);
  const p95Ms = percentile(latencies, 95);
  const p99Ms = percentile(latencies, 99);
  const maxMs = latencies.length > 0 ? Number(latencies[latencies.length - 1].toFixed(2)) : 0;

  return {
    concurrency,
    totalRequests,
    successCount,
    rps,
    successRps,
    errorCount,
    timeoutCount,
    errorRatePct,
    p50Ms,
    p95Ms,
    p99Ms,
    maxMs,
  };
}

function summarize(levels) {
  const peakRps = levels.reduce((max, row) => Math.max(max, row.rps), 0);
  const peakSuccessRps = levels.reduce((max, row) => Math.max(max, row.successRps ?? row.rps), 0);
  const breakingRow = levels.find((row) => row.errorRatePct > 1 || row.p95Ms > 500) ?? null;
  const dropRow = levels.find((row) => row.timeoutCount > 0 || row.errorRatePct > 0) ?? null;
  const maxHealthyRow = [...levels]
    .reverse()
    .find((row) => row.errorRatePct <= 1 && row.p95Ms <= 500) ?? null;

  return {
    peakRps,
    peakSuccessRps,
    maxHealthyConcurrency: maxHealthyRow ? maxHealthyRow.concurrency : 0,
    breakingPointConcurrency: breakingRow ? breakingRow.concurrency : null,
    breakingReason: breakingRow
      ? breakingRow.errorRatePct > 1
        ? `errorRate ${breakingRow.errorRatePct}% > 1%`
        : `p95 ${breakingRow.p95Ms}ms > 500ms`
      : 'None within tested range',
    firstDropConcurrency: dropRow ? dropRow.concurrency : null,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const urlObj = new URL(opts.url);
  const maxSockets = Math.max(1024, ...opts.levels);
  const AgentCtor = urlObj.protocol === 'https:' ? https.Agent : http.Agent;
  const agent = new AgentCtor({ keepAlive: true, maxSockets, maxFreeSockets: maxSockets });

  try {
    const releaseIds = await seedIfNeeded(urlObj, agent, opts.seedCount);

    // Warm-up (compiles JIT queries and warms connection pool)
    for (let i = 0; i < 10; i++) {
      await postGraphQL(urlObj, agent, JSON.stringify({ query: LIST_QUERY }), 5000);
    }

    console.log(`\n=== Stress Test: ${opts.label} (${opts.workload}) -> ${opts.url} ===`);
    console.log('CC    | OK RPS   | Tot RPS  | p50(ms) | p95(ms) | p99(ms) | Err%   | Timeouts | Total');
    console.log('------|----------|----------|---------|---------|---------|--------|----------|------');

    const results = [];
    for (const cc of opts.levels) {
      const row = await runLevel(urlObj, agent, releaseIds, opts, cc);
      results.push(row);
      console.log(
        `${String(row.concurrency).padEnd(5)} | ${String(row.successRps).padEnd(8)} | ${String(row.rps).padEnd(8)} | ${String(row.p50Ms).padEnd(7)} | ${String(row.p95Ms).padEnd(7)} | ${String(row.p99Ms).padEnd(7)} | ${String(row.errorRatePct).padEnd(6)} | ${String(row.timeoutCount).padEnd(8)} | ${row.totalRequests}`
      );
    }

    const summary = summarize(results);
    console.log(
      `\nSummary: peakOk=${summary.peakSuccessRps} req/s | maxHealthyCC=${summary.maxHealthyConcurrency} | breakingPoint=${summary.breakingPointConcurrency ?? 'none'} (${summary.breakingReason}) | firstDrop=${summary.firstDropConcurrency ?? 'none'}\n`
    );

    const payload = {
      label: opts.label,
      workload: opts.workload,
      url: opts.url,
      timeoutMs: opts.timeoutMs,
      durationSec: opts.durationSec,
      timestamp: new Date().toISOString(),
      summary,
      levels: results,
    };

    if (opts.out) {
      const outPath = path.resolve(opts.out);
      await fs.mkdir(path.dirname(outPath), { recursive: true });
      await fs.writeFile(outPath, JSON.stringify(payload, null, 2), 'utf8');
      console.log(`Saved report to ${outPath}`);
    }
  } finally {
    agent.destroy();
  }
}

main().catch((err) => {
  console.error('Stress test failed:', err);
  process.exit(1);
});
