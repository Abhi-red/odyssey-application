import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

let failures = 0;
const report = (label, ok, detail = '') => {
  console.log(
    `${ok ? 'OK' : 'MISSING'} ${label}${detail ? `: ${detail}` : ''}`,
  );
  if (!ok) failures++;
};
report(
  'Node.js 24',
  Number(process.versions.node.split('.')[0]) === 24,
  process.version,
);
for (const [command, args] of [
  ['git', ['--version']],
  ['docker', ['--version']],
  ['docker', ['compose', 'version']],
  ['docker', ['info', '--format', '{{.ServerVersion}}']],
]) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 15000 });
  report(`${command} ${args[0]}`, result.status === 0, result.stdout?.trim());
}
for (const file of [
  'package.json',
  'apps/api/package.json',
  'apps/web/package.json',
  'packages/db/package.json',
  'packages/domain/package.json',
  'packages/assistant/package.json',
  'packages/api-client/package.json',
]) {
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  const require = createRequire(resolve(file));
  for (const name of Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
  })) {
    if (name.startsWith('@odyssey/')) continue;
    try {
      require.resolve(name);
      report(`${manifest.name}: ${name}`, true);
    } catch {
      report(
        `${manifest.name}: ${name}`,
        existsSync(resolve(file, '..', 'node_modules', name, 'package.json')),
      );
    }
  }
}
for (const file of [
  '.env',
  'apps/api/.dev.vars',
  'pnpm-lock.yaml',
  'packages/api-client/openapi.json',
]) {
  report(file, existsSync(file));
}
if (existsSync('.env')) process.loadEnvFile('.env');
const provider = process.env.AI_PROVIDER || 'openai';
const keyName =
  provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';
console.log(
  `INFO ${provider} API key: ${process.env[keyName] ? 'configured (not validated)' : 'not configured; not needed for ordinary tests'}`,
);
console.log(
  'INFO GitHub Actions is a hosted service, not a local installation.',
);
process.exitCode = failures ? 1 : 0;
