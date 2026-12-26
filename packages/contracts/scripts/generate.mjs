// Generates TypeScript types and precompiled validators from schemas/v1/1.0.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';
import { build } from 'esbuild';
import { compileFromFile } from 'json-schema-to-typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const schemaDir = fileURLToPath(new URL('../../../schemas/v1/1.0/', import.meta.url));
const outDir = `${root}src/generated`;
mkdirSync(outDir, { recursive: true });

const documents = { manifest: 'manifest', assetIndex: 'asset-index', renderProfile: 'render-profile', character: 'character', scene: 'scene' };
const load = (name) => JSON.parse(readFileSync(`${schemaDir}${name}.schema.json`, 'utf8'));
const schemas = ['common', ...Object.values(documents)].map(load);

const ajv = new Ajv2020({ schemas, allErrors: false, strict: true, strictRequired: false, strictTypes: false, inlineRefs: false, code: { source: true, esm: true } });
const refs = Object.fromEntries(Object.entries(documents).map(([key, file]) => [key, load(file).$id]));
// Ajv may emit require() for its runtime helpers, so bundle into a self-contained ES module.
await build({
  stdin: { contents: standaloneCode.default(ajv, refs), resolveDir: root, loader: 'js' },
  bundle: true, format: 'esm', platform: 'neutral', minify: true, mainFields: ['module', 'main'],
  outfile: `${outDir}/validators.js`, logLevel: 'error',
});
writeFileSync(`${outDir}/validators.d.ts`, [
  'export interface SchemaError { instancePath: string; keyword: string; message?: string; params: Record<string, unknown> }',
  'export interface SchemaValidator { (data: unknown): boolean; errors?: SchemaError[] | null }',
  ...Object.keys(documents).map((key) => `export declare const ${key}: SchemaValidator;`),
  '',
].join('\n'));

const banner = '/* Generated from schemas/v1/1.0. Do not edit. */';
for (const file of Object.values(documents)) {
  const ts = await compileFromFile(`${schemaDir}${file}.schema.json`, { cwd: schemaDir, bannerComment: banner, additionalProperties: false, maxItems: -1, ignoreMinAndMaxItems: true });
  writeFileSync(`${outDir}/${file}.ts`, ts);
}
