#!/usr/bin/env node
/** `plan <project>` reports changes; `build <project>` writes build/v<N>/. No server, no network. */
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { AuthoringError, buildPackage, planBuild, type BuildInput, type PackageFiles } from '@cas/authoring';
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

const [command, folder] = process.argv.slice(2);
if ((command !== 'plan' && command !== 'build') || !folder) {
  console.error('Usage: cas-authoring <plan|build> <project-folder>');
  process.exitCode = 2;
} else {
  try {
    // pnpm runs scripts in the package folder; resolve against the folder the user was in.
    const { root, input } = await readProject(resolve(process.env['INIT_CWD'] ?? process.cwd(), folder));
    if (command === 'plan') console.log(JSON.stringify(await planBuild(input), null, 2));
    else await write(root, input);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (error instanceof AuthoringError) for (const i of error.issues.slice(0, 20)) console.error(`  ${i.code} ${i.file}${i.pointer}: ${i.message}`);
    process.exitCode = 1;
  }
}
