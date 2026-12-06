import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const output = mkdtempSync(join(tmpdir(), 'starfield-checks-'));
const particles = process.argv[2] === 'particles';
const files = particles ? ['scripts/particle-budgets.ts'] : readdirSync('tests').filter((name) => name.endsWith('.test.ts')).map((name) => join('tests', name));
const run = (args, env = process.env) => {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
};
try {
  const compiled = run(['node_modules/typescript/bin/tsc', '--outDir', output, '--rootDir', root, '--module', 'commonjs', '--target', 'es2021', '--moduleResolution', 'node', '--skipLibCheck', '--esModuleInterop', ...files]);
  process.exitCode = compiled || run(particles ? [join(output, 'scripts/particle-budgets.js')] : ['--test', ...files.map((file) => join(output, file.replace(/\.ts$/, '.js')))],
    { ...process.env, NODE_PATH: [resolve('node_modules'), process.env.NODE_PATH].filter(Boolean).join(delimiter) });
} finally { rmSync(output, { recursive: true, force: true }); }
