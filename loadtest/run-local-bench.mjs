import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {
    label: 'local-run',
    out: path.join(__dirname, 'results', 'local-run.json'),
    levels: '10,25,50,100,200,350,500,750,1000',
    durationSec: '3',
    timeoutMs: '1500',
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === '--label' && next) {
      args.label = next;
      i++;
    } else if (key === '--out' && next) {
      args.out = path.resolve(next);
      i++;
    } else if (key === '--levels' && next) {
      args.levels = next;
      i++;
    } else if (key === '--duration-sec' && next) {
      args.durationSec = next;
      i++;
    } else if (key === '--timeout-ms' && next) {
      args.timeoutMs = next;
      i++;
    }
  }
  return args;
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}/health within ${timeoutMs}ms`);
}

function runNodeScript(scriptPath, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: rootDir,
      stdio: 'inherit',
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${scriptPath} exited with code ${code}`));
    });
    child.on('error', reject);
  });
}

async function runSingleWorkload(label, workload, args) {
  const tempOut = path.join(path.dirname(args.out), `.${label}-${workload}.tmp.json`);
  const port = 4100 + Math.floor(Math.random() * 500);
  const baseUrl = `http://127.0.0.1:${port}`;

  const env = {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    DB_DRIVER: process.env.DATABASE_URL ? 'pg' : 'pglite',
    DATABASE_URL: process.env.DATABASE_URL ?? 'pglite://memory',
    NODE_ENV: 'benchmark',
    SERVE_STATIC: 'false',
    WORKERS: '1',
  };

  const server = spawn(process.execPath, ['apps/api/dist/index.js'], {
    cwd: rootDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverLogs = '';
  server.stdout.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });
  server.stderr.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });

  try {
    const health = await waitForHealth(baseUrl);
    console.log(`\nStarted ${label} (${workload}) at ${baseUrl} -> health=${JSON.stringify(health)}`);
    await runNodeScript(path.join(__dirname, 'stress.mjs'), [
      '--url',
      `${baseUrl}/graphql`,
      '--label',
      `${label}-${workload}`,
      '--workload',
      workload,
      '--levels',
      args.levels,
      '--duration-sec',
      args.durationSec,
      '--timeout-ms',
      args.timeoutMs,
      '--out',
      tempOut,
    ]);
    const raw = await fs.readFile(tempOut, 'utf8');
    await fs.unlink(tempOut).catch(() => {});
    return JSON.parse(raw);
  } catch (err) {
    console.error('Server logs:\n', serverLogs);
    throw err;
  } finally {
    server.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        server.kill('SIGKILL');
        resolve();
      }, 2000);
      server.on('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const mixed = await runSingleWorkload(args.label, 'mixed', args);
  const read = await runSingleWorkload(args.label, 'read', args);

  const combined = {
    label: args.label,
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    dbDriver: process.env.DATABASE_URL ? 'pg' : 'pglite',
    timeoutMs: Number(args.timeoutMs),
    durationSec: Number(args.durationSec),
    workloads: {
      mixed,
      read,
    },
  };

  await fs.mkdir(path.dirname(args.out), { recursive: true });
  await fs.writeFile(args.out, JSON.stringify(combined, null, 2), 'utf8');
  console.log(`\nCombined benchmark report saved to ${args.out}`);
}

main().catch((err) => {
  console.error('Local benchmark failed:', err);
  process.exit(1);
});
