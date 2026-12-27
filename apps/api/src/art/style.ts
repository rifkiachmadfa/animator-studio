/**
 * Style rule checks: only what can be measured. They say nothing about whether a
 * picture looks like the references; that is the owner's visual approval.
 */
import type { ArtContent } from './design.js';

export interface StyleCheck { check: string; status: 'pass' | 'warn' | 'info'; message: string }
export interface Picture { extension: string; data: Buffer }

export interface StyleSubject {
  readonly guide: ArtContent;
  /** The character's or the asset category's standard. */
  readonly standard: ArtContent;
  readonly pictures: readonly Picture[];
  readonly referencePurposes: ReadonlySet<string>;
  readonly definition?: Record<string, unknown>;
  readonly assetKind?: string;
}

const CHARACTER_SECTIONS = ['identity', 'proportions', 'permanentTraits'];

const hex = (color: string) => {
  const c = color.toLowerCase();
  return c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c.slice(0, 7);
};

function size({ extension, data }: Picture): { width: number; height: number } | undefined {
  if (extension === 'png') return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (extension !== 'svg') return undefined;
  const root = /<svg\b[^>]*>/.exec(data.toString('utf8'))?.[0] ?? '';
  const box = /\sviewBox\s*=\s*["']([^"']+)["']/.exec(root)?.[1]?.trim().split(/[\s,]+/).map(Number);
  if (box?.length === 4) return { width: box[2]!, height: box[3]! };
  const width = /\swidth\s*=\s*["']([0-9.]+)/.exec(root)?.[1];
  const height = /\sheight\s*=\s*["']([0-9.]+)/.exec(root)?.[1];
  return width && height ? { width: Number(width), height: Number(height) } : undefined;
}

export function checkStyle(subject: StyleSubject): StyleCheck[] {
  const { guide, standard, pictures, definition } = subject;
  const checks: StyleCheck[] = [];
  const add = (check: string, ok: boolean, pass: string, warn: string) =>
    checks.push({ check, status: ok ? 'pass' : 'warn', message: ok ? pass : warn });

  const palette = (standard.palette.length > 0 ? standard.palette : guide.palette).map(hex);
  if (palette.length > 0) {
    const used = new Set<string>();
    for (const p of pictures) {
      if (p.extension !== 'svg') continue;
      for (const m of p.data.toString('utf8').matchAll(/(?:fill|stroke|stop-color|color)\s*=\s*["'](#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3}))["']/g)) used.add(hex(m[1]!));
    }
    if (used.size === 0) checks.push({ check: 'palette', status: 'info', message: 'No hex colours to measure (named colours and raster pictures are not checked)' });
    else {
      const outside = [...used].filter((c) => !palette.includes(c)).sort();
      const missing = palette.filter((c) => !used.has(c)).sort();
      add('palette-outside', outside.length === 0, 'Every hex colour is in the palette', `Colours outside the palette: ${outside.join(', ')}`);
      add('palette-missing', missing.length === 0, 'Every palette colour is used', `Palette colours not used: ${missing.join(', ')}`);
    }
  }

  const width = standard.width ?? guide.width;
  const height = standard.height ?? guide.height;
  if (width !== null || height !== null) {
    const canvas = definition?.['canvas'] as { width: number; height: number } | undefined;
    for (const actual of canvas ? [canvas] : pictures.map(size)) {
      if (!actual) checks.push({ check: 'dimensions', status: 'info', message: 'Dimensions could not be measured' });
      else {
        add('dimensions', (width === null || actual.width === width) && (height === null || actual.height === height),
          `Size is ${actual.width}×${actual.height}`, `Size is ${actual.width}×${actual.height}, expected ${width ?? 'any'}×${height ?? 'any'}`);
      }
    }
  }

  const views = standard.requiredViews.length > 0 ? standard.requiredViews : definition ? guide.requiredViews : [];
  if (views.length > 0) {
    const missing = views.filter((v) => !subject.referencePurposes.has(v));
    add('reference-views', missing.length === 0, 'All required reference views exist', `Missing reference views: ${missing.join(', ')}`);
  }

  if (definition) {
    const required = standard.requiredParts.length > 0 ? standard.requiredParts : guide.requiredParts;
    const parts = new Set((definition['parts'] as { id: string }[]).map((p) => p.id));
    const missing = required.filter((p) => !parts.has(p));
    if (required.length > 0) add('rig-parts', missing.length === 0, 'Required rig parts exist', `Missing rig parts: ${missing.join(', ')}`);
    const empty = CHARACTER_SECTIONS.filter((s) => !standard.sections[s]?.trim());
    add('specification', empty.length === 0, 'Design specification is complete', `Design specification is missing: ${empty.join(', ')}`);
  }

  if (subject.assetKind && guide.allowedKinds.length > 0) {
    add('category', guide.allowedKinds.includes(subject.assetKind), 'Category is allowed', `Category "${subject.assetKind}" is not in the allowed list`);
  }
  return checks;
}
