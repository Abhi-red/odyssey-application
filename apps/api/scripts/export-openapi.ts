import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { app, openApiConfig } from '../src/app';

const output = new URL(
  '../../../packages/api-client/openapi.json',
  import.meta.url,
);
await mkdir(new URL('.', output), { recursive: true });
await writeFile(
  output,
  `${JSON.stringify(app.getOpenAPI31Document(openApiConfig), null, 2)}\n`,
);
console.log(`Generated ${fileURLToPath(output)}`);
