/**
 * Minimal in-memory package for unit tests. This is NOT the Phase 1 sample package.
 * The character follows the fixture table in docs/TEST_PLAN.md.
 */
import { createHash } from 'node:crypto';

const enc = (v: unknown) => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v));
const svg = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#888888"/></svg>`;
const schemaVersion = '1.0.0';

const PARTS: [string, string | null, number, number, number, number, number][] = [
  ['torso', null, 100, 250, 50, 100, 10], ['head', 'torso', 50, 0, 40, 70, 20], ['arm', 'torso', 90, 20, 10, 10, 5],
  ['hand', 'arm', 10, 100, 10, 0, 6], ['mouth', 'head', 40, 55, 10, 5, 21], ['eyes', 'head', 40, 30, 20, 5, 22],
];

export function makeDocuments() {
  const media: Record<string, string> = {};
  const assets: any[] = [];
  const parts = PARTS.map(([id, parentId, px, py, vx, vy, drawOrder]) => {
    const variantNames = id === 'hand' ? ['open', 'fist'] : id === 'mouth' || id === 'eyes' ? ['normal', id === 'mouth' ? 'open' : 'wide'] : ['base'];
    const variants = Object.fromEntries(variantNames.map((name) => {
      const assetId = `${id}-${name}`;
      const path = `characters/test-mannequin/parts/${assetId}.svg`;
      media[path] = svg(100, 100);
      const bytes = enc(media[path]);
      assets.push({ id: assetId, type: 'svg', path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
      return [name, assetId];
    }));
    return { id, parentId, position: { x: px, y: py }, pivot: { x: vx, y: vy }, drawOrder, variants, defaultVariant: variantNames[0] };
  });

  const character: any = {
    schemaVersion, id: 'test-mannequin', name: 'Test Mannequin', designVersion: 1, status: 'test-fixture',
    canvas: { width: 200, height: 400 }, parts, anchors: [],
    poses: { neutral: {}, wave: { arm: { rotation: -120 } } },
    expressions: { calm: {}, scared: { mouth: 'open', eyes: 'wide' } },
  };
  const scene = (id: string, durationFrames: number): any => ({
    schemaVersion, id, durationFrames, backgroundColor: '#101020', camera: { x: 540, y: 960, zoom: 1 },
    planes: [{ id: 'stage', role: 'character', parallax: 1, elements: [
      { id: `actor-${id}`, type: 'character', characterId: 'test-mannequin', x: 300, y: 1500, pose: 'neutral' },
    ] }],
    cues: [{ id: 'wave', type: 'pose', target: { elementId: `actor-${id}` }, pose: 'wave', startFrame: 0, durationFrames: 10, easing: 'linear' }],
    captions: [], audio: [],
  });
  const manifest: any = {
    schemaVersion, packageId: 'unit-fixture', packageVersion: 1, title: 'Unit fixture', language: 'id', fps: 30,
    stage: { width: 1080, height: 1920 }, renderProfile: 'render-profile.json', assetIndex: 'assets.json',
    scenes: [
      { id: 'scene-001', path: 'scenes/scene-001.json', transitionIn: { type: 'fade', durationFrames: 5 } },
      { id: 'scene-002', path: 'scenes/scene-002.json' },
    ],
    characters: [{ id: 'test-mannequin', path: 'characters/test-mannequin/character.json' }],
  };
  const profile: any = {
    schemaVersion, id: 'vertical', width: 1080, height: 1920, fps: 30, container: 'mp4',
    video: { codec: 'h264', pixelFormat: 'yuv420p', crf: 18 },
    audio: { codec: 'aac', bitrateKbps: 192, sampleRate: 48000, channels: 2 }, color: 'bt709',
  };
  return { manifest, profile, character, assetIndex: { schemaVersion, assets }, scenes: [scene('scene-001', 60), scene('scene-002', 30)], media };
}

export type Documents = ReturnType<typeof makeDocuments>;

export function makeFiles(edit?: (d: Documents) => void): Map<string, Uint8Array> {
  const d = makeDocuments();
  edit?.(d);
  return new Map<string, Uint8Array>([
    ['manifest.json', enc(d.manifest)], ['assets.json', enc(d.assetIndex)], ['render-profile.json', enc(d.profile)],
    ['characters/test-mannequin/character.json', enc(d.character)],
    ['scenes/scene-001.json', enc(d.scenes[0])], ['scenes/scene-002.json', enc(d.scenes[1])],
    ...Object.entries(d.media).map(([p, c]) => [p, enc(c)] as const),
  ]);
}
