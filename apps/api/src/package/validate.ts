/** The complete package check: ZIP safety, content rules, then the existing document and asset checks. */
import { createHash } from 'node:crypto';
import { VALIDATOR_VERSION, type Issue } from '@cas/contracts';
import { loadPackage, PackageLoadError, type RuntimePackage } from '@cas/scene-runtime';
import { MAX_ZIP_BYTES, SafetyError } from './limits.js';
import { checkSignature } from './signatures.js';
import { checkSvg, SvgError } from './svg.js';
import { readZip, type ZipContents } from './zip.js';

export const PACKAGE_VALIDATOR_VERSION = `${VALIDATOR_VERSION}+zip.1`;

export interface Report {
  valid: boolean;
  schemaVersion: string;
  validatorVersion: string;
  packageHash: string | null;
  errors: Issue[];
  warnings: Issue[];
  stats: Record<string, number>;
}

export interface Validated {
  report: Report;
  /** Present only when the report is valid. */
  pkg?: RuntimePackage;
  files?: ReadonlyMap<string, Uint8Array>;
}

const error = (code: string, file: string, message: string): Issue => ({ code, severity: 'error', file, pointer: '', message });

function sorted(issues: readonly Issue[]): Issue[] {
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...issues].sort((a, b) => order(a.file, b.file) || order(a.pointer, b.pointer) || order(a.code, b.code)).slice(0, 200);
}

export async function validatePackage(zip: Buffer): Promise<Validated> {
  const report: Report = {
    valid: false,
    schemaVersion: '1.0.0',
    validatorVersion: PACKAGE_VALIDATOR_VERSION,
    packageHash: zip.length > MAX_ZIP_BYTES ? null : createHash('sha256').update(zip).digest('hex'),
    errors: [],
    warnings: [],
    stats: { compressedBytes: zip.length },
  };
  const invalid = (errors: Issue[]): Validated => ({ report: { ...report, errors: sorted(errors) } });

  let contents: ZipContents;
  try {
    contents = await readZip(zip);
  } catch (e) {
    if (e instanceof SafetyError) return invalid([error(e.code, e.file, e.message)]);
    throw e;
  }
  report.stats = { ...report.stats, entries: contents.entries, expandedBytes: contents.expandedBytes };

  const errors: Issue[] = [];
  for (const [path, bytes] of contents.files) {
    if (path.startsWith('reports/') || path === 'README.md') continue;
    if (path.endsWith('.svg')) {
      try {
        checkSvg(bytes);
      } catch (e) {
        if (!(e instanceof SvgError)) throw e;
        errors.push(error(e.code, path, e.message));
      }
    } else {
      const problem = checkSignature(path, bytes);
      if (problem) errors.push(error(problem.code, path, problem.message));
    }
  }
  if (errors.length > 0) return invalid(errors);

  let pkg: RuntimePackage;
  try {
    pkg = await loadPackage(contents.files);
  } catch (e) {
    if (e instanceof PackageLoadError) return invalid([...e.issues]);
    throw e;
  }
  report.valid = true;
  report.warnings = [...pkg.warnings];
  return { report, pkg, files: contents.files };
}
