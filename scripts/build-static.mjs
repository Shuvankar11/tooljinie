import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();
const dotNextDir = path.join(rootDir, '.next');
const nextBin = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');

if (existsSync(dotNextDir)) {
  rmSync(dotNextDir, { recursive: true, force: true });
}

const result = spawnSync(process.execPath, [nextBin, 'build'], {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    STATIC_EXPORT: 'true',
    NEXT_PUBLIC_STATIC_EXPORT: 'true',
    NEXT_TELEMETRY_DISABLED: '1',
  },
});

if (result.error) {
  throw result.error;
}

if (typeof result.status === 'number' && result.status !== 0) {
  process.exitCode = result.status;
}
