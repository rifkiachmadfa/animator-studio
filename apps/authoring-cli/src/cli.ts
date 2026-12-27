#!/usr/bin/env node
/** Local authoring over a project folder. No server, no network. */
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AuthoringError, buildPackage, planBuild, type BuildInput, type PackageFiles } from '@cas/authoring';
import { approvedCaptions, makeCaptions, transcribe } from './captions.js';
import { DEFAULT_LIBRARY, sfxCommand, suggest } from './library.js';
import { readProject } from './project.js';

async function exists(path: string): Promise<boolean> {
  return readFile(path).then(() => true, (e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return false;
    throw e;
  });
}

async function same(folder: string, files: PackageFiles): Promise<boolean> {
  for (const [path, bytes] of files) {
    const found = await readFile(join(folder, path)).catch(() => undefined);
    if (!found || !found.equals(bytes)) return false;
  }
  return true;
}

/** Never overwrites an existing version. Files appear all at once through a rename. */
async function write(root: string, input: BuildInput): Promise<void> {
  const out = join(root, 'build');
  await mkdir(out, { recursive: true });
  let { files, report } = await buildPackage(input);
  for (;;) {
    const folder = join(out, `v${report.packageVersion}`);
    if (!(await exists(join(folder, 'manifest.json')))) break;
    if (await same(folder, files)) return void console.log(`Unchanged: ${folder} already holds this build.`);
    ({ files, report } = await buildPackage({ ...input, packageVersion: report.packageVersion + 1 }));
  }
  const temporary = await mkdtemp(join(out, '.tmp-'));
  try {
    for (const [path, bytes] of files) {
      await mkdir(dirname(join(temporary, path)), { recursive: true });
      await writeFile(join(temporary, path), bytes, { flag: 'wx' });
    }
    await rename(temporary, join(out, `v${report.packageVersion}`));
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    throw error;
  }
  console.log(JSON.stringify(report, null, 2));
  console.log(`Written: ${join(out, `v${report.packageVersion}`)}`);
}

const USAGE = `Usage:
  cas-authoring plan <project>
  cas-authoring build <project>
  cas-authoring suggest <project>
  cas-authoring transcribe <project> <sceneId> [--language id|en|auto] [--whisper <whisper-cli>] [--model <ggml file>]
  cas-authoring captions <project> <sceneId> [--replace-manual]
  cas-authoring sfx list [--query <text>] [--category <id>] [--tag <tag>]
  cas-authoring sfx check
  cas-authoring sfx inspect <file.wav>
Option for plan, build, suggest and sfx: --library <folder> (default: production/sfx-library)`;

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      language: { type: 'string', default: 'id' }, whisper: { type: 'string' }, model: { type: 'string' },
      'replace-manual': { type: 'boolean', default: false },
      library: { type: 'string' }, query: { type: 'string' }, category: { type: 'string' }, tag: { type: 'string', multiple: true },
    },
  });
  const [command, folder, sceneId] = positionals;
  const needsScene = command === 'transcribe' || command === 'captions';
  const language = values.language;
  // pnpm runs scripts in the package folder; resolve against the folder the user was in.
  const here = process.env['INIT_CWD'] ?? process.cwd();
  const library = values.library ? resolve(here, values.library) : DEFAULT_LIBRARY;
  if (command === 'sfx') {
    const filter = { query: values.query ?? '', category: values.category ?? '', tags: values.tag ?? [] };
    if (!(await sfxCommand(folder, library, filter, sceneId ? resolve(here, sceneId) : undefined))) {
      console.error(USAGE);
      process.exitCode = 2;
    }
  } else if (!folder || !['plan', 'build', 'suggest', 'transcribe', 'captions'].includes(command ?? '') || (needsScene && !sceneId)
    || (language !== 'id' && language !== 'en' && language !== 'auto')) {
    console.error(USAGE);
    process.exitCode = 2;
  } else {
    const { root, input, horror } = await readProject(resolve(here, folder), library);
    if (command === 'transcribe') {
      const at = (path: string | undefined) => (path ? resolve(here, path) : undefined);
      await transcribe(root, input, sceneId!, { language, binary: at(values.whisper ?? process.env['CAS_WHISPER_CLI']), model: at(values.model ?? process.env['CAS_WHISPER_MODEL']) });
    } else if (command === 'captions') {
      await makeCaptions(root, input, sceneId!, values['replace-manual']);
    } else {
      const full = { ...input, captions: await approvedCaptions(root, input) };
      if (command === 'suggest') await suggest(full, horror, library);
      else if (command === 'plan') console.log(JSON.stringify(await planBuild(full), null, 2));
      else await write(root, full);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (error instanceof AuthoringError) for (const i of error.issues.slice(0, 20)) console.error(`  ${i.code} ${i.file}${i.pointer}: ${i.message}`);
  process.exitCode = 1;
}
