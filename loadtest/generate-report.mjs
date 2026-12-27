import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const resultsDir = path.join(__dirname, 'results');

const PG_ORDER = [
  'v1-baseline-pg.json',
  'v2-db-optimized-pg.json',
  'v3-jit-and-cache-pg.json',
  'v4-final-pg.json',
];

const PGLITE_ORDER = [
  'v1-baseline.json',
  'v2-db-optimized.json',
  'v3-jit-and-cache.json',
  'v4-final.json',
];

function getOkRps(level) {
  if (!level) return 0;
  if (typeof level.successRps === 'number') return level.successRps;
  const ok = level.totalRequests - level.errorCount;
  return Number((level.rps * (ok / Math.max(1, level.totalRequests))).toFixed(1));
}

function getPeakOkRps(workload) {
  if (typeof workload.summary.peakSuccessRps === 'number') return workload.summary.peakSuccessRps;
  return workload.levels.reduce((max, row) => Math.max(max, getOkRps(row)), 0);
}

function getLevel(workload, cc) {
  return workload.levels.find((row) => row.concurrency === cc);
}

function fmtBreaking(summary) {
  if (summary.breakingPointConcurrency === null) {
    return `> ${summary.maxHealthyConcurrency} CC (none)`;
  }
  return `${summary.breakingPointConcurrency} CC (${summary.breakingReason})`;
}

async function loadReports(files) {
  const reports = [];
  for (const file of files) {
    try {
      const raw = await fs.readFile(path.join(resultsDir, file), 'utf8');
      reports.push(JSON.parse(raw));
    } catch {
      // skip missing files
    }
  }
  return reports;
}

function renderSection(title, reports) {
  if (reports.length === 0) return [];
  const baseline = reports[0];
  const baseMixedPeak = getPeakOkRps(baseline.workloads.mixed);
  const baseReadPeak = getPeakOkRps(baseline.workloads.read);

  const lines = [
    `## ${title}`,
    '',
    `Environment: Node \`${baseline.nodeVersion}\`, DB driver \`${baseline.dbDriver}\`, timeout \`${baseline.timeoutMs}ms\`, duration \`${baseline.durationSec}s/level\``,
    '',
    '### Summary Across Iterations',
    '',
    '| Iteration | Mixed OK Peak RPS | Mixed Gain | Mixed Max Healthy CC | Mixed Breaking Point | Read OK Peak RPS | Read Gain | Read Max Healthy CC | Read Breaking Point |',
    '| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | :--- |',
  ];

  for (const rep of reports) {
    const m = rep.workloads.mixed;
    const r = rep.workloads.read;
    const mPeak = getPeakOkRps(m);
    const rPeak = getPeakOkRps(r);
    const mGain = `${(mPeak / Math.max(1, baseMixedPeak)).toFixed(2)}×`;
    const rGain = `${(rPeak / Math.max(1, baseReadPeak)).toFixed(2)}×`;

    lines.push(
      `| \`${rep.label}\` | ${mPeak} | ${mGain} | ${m.summary.maxHealthyConcurrency} CC | ${fmtBreaking(m.summary)} | ${rPeak} | ${rGain} | ${r.summary.maxHealthyConcurrency} CC | ${fmtBreaking(r.summary)} |`
    );
  }

  lines.push(
    '',
    '### Mixed Workload (80% Read / 20% Write) — Per-Concurrency Breakdown',
    '',
    '| CC | ' + reports.map((r) => `\`${r.label}\` (OK RPS / p95 / Err%)`).join(' | ') + ' |',
    '| ---: | ' + reports.map(() => '---:').join(' | ') + ' |'
  );

  const ccs = baseline.workloads.mixed.levels.map((l) => l.concurrency);
  for (const cc of ccs) {
    const cells = reports.map((rep) => {
      const row = getLevel(rep.workloads.mixed, cc);
      if (!row) return '—';
      return `${getOkRps(row)} / ${row.p95Ms}ms / ${row.errorRatePct}%`;
    });
    lines.push(`| ${cc} | ${cells.join(' | ')} |`);
  }

  lines.push(
    '',
    '### Read-Only Workload — Per-Concurrency Breakdown',
    '',
    '| CC | ' + reports.map((r) => `\`${r.label}\` (OK RPS / p95 / Err%)`).join(' | ') + ' |',
    '| ---: | ' + reports.map(() => '---:').join(' | ') + ' |'
  );

  for (const cc of ccs) {
    const cells = reports.map((rep) => {
      const row = getLevel(rep.workloads.read, cc);
      if (!row) return '—';
      return `${getOkRps(row)} / ${row.p95Ms}ms / ${row.errorRatePct}%`;
    });
    lines.push(`| ${cc} | ${cells.join(' | ')} |`);
  }

  lines.push('');
  return lines;
}

async function main() {
  const pgReports = await loadReports(PG_ORDER);
  const pgliteReports = await loadReports(PGLITE_ORDER);

  if (pgReports.length === 0 && pgliteReports.length === 0) {
    throw new Error('No benchmark JSON files found in loadtest/results/');
  }

  const lines = [
    '# ReleaseCheck Stress Benchmark Comparison',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '> **Health SLA:** A concurrency level is considered **healthy** when error rate ≤ 1% **and** p95 latency ≤ 500ms. `OK RPS` counts only successful HTTP 2xx non-error GraphQL responses.',
    '',
    ...renderSection('Primary: PostgreSQL 16 (Docker TCP)', pgReports),
    ...renderSection('Secondary: Embedded PGlite (Zero-Daemon Local)', pgliteReports),
  ];

  const outPath = path.join(resultsDir, 'comparison.md');
  await fs.writeFile(outPath, lines.join('\n') + '\n', 'utf8');
  console.log(`Generated ${outPath}`);
}

main().catch((err) => {
  console.error('Failed to generate report:', err);
  process.exit(1);
});
