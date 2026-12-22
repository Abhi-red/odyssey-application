import { copyFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

for (const [example, target] of [
  ['.env.example', '.env'],
  ['apps/api/.dev.vars.example', 'apps/api/.dev.vars'],
]) {
  if (!existsSync(target)) {
    copyFileSync(example, target);
    console.log(`Created ${target} from its example`);
  }
}

const pnpmCli = process.env.npm_execpath;
if (!pnpmCli) throw new Error('Run this script with pnpm setup:local');
for (const task of [
  'db:up',
  'db:check',
  'db:migrate',
  'db:seed',
  'api:generate',
]) {
  const result = spawnSync(process.execPath, [pnpmCli, task], {
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log(
  'Ordering system ready: databases checked, migrations applied, demo restaurants seeded and API client generated.',
);
