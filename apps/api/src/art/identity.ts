/**
 * The CAS character identity: one look for every series. A series or a character
 * only chooses hair, clothes, colours and a signature item.
 */

export const EXPRESSIONS = ['neutral', 'calm', 'happy', 'sad', 'angry', 'surprised', 'confused', 'tired', 'wary', 'scared', 'terrified', 'hollow'] as const;

export const PARTS = [
  'torso', 'head', 'hair-back', 'hair-front', 'eye-l', 'eye-r', 'brow-l', 'brow-r', 'mouth',
  'upper-arm-l', 'forearm-l', 'hand-l', 'upper-arm-r', 'forearm-r', 'hand-r',
  'upper-leg-l', 'lower-leg-l', 'foot-l', 'upper-leg-r', 'lower-leg-r', 'foot-r',
] as const;

export const IDENTITY = `# Identitas karakter CAS v1

Berlaku untuk semua series. Bila deskripsi tokoh atau series bible bertentangan, identitas ini yang menang.

- Kanvas 600x1000, tinggi tokoh 900, kepala berdiameter 360 (2,5 kepala). Kepala selalu lebih besar dari badan.
- Tanpa leher, hidung, telinga detail, kerutan, dan jari. Tangan dan kaki membulat; ibu jari hanya untuk menggenggam.
- Usia terlihat dari rambut, postur, dan kantung mata. "Keriput" diterjemahkan menjadi kantung mata dan badan agak bungkuk.
- Mata oval tinta #171a20 (64x87, jarak pusat 122) dengan kilau putih di kanan atas. Alis garis tebal berujung bulat. Mulut sederhana tanpa gigi.
- Warna rata tanpa garis tepi dan gradasi, dengan satu bayangan keras di sisi kanan.
- Pakaian maksimal tiga bentuk besar. Tiap tokoh punya siluet rambut, satu warna utama, dan satu benda khas.
- Horor: bentuk tetap sama; seramnya dari kilau yang mengecil atau hilang, mata membesar, bayangan, kulit pucat, dan diam. Tanpa darah.
- Expressions wajib: ${EXPRESSIONS.join(', ')}.
- Part wajib: ${PARTS.join(', ')}. Tokoh yang hanya terlihat sebagian cukup membuat part yang terlihat.
- Semua varian satu part memakai viewBox yang sama, mulai dari 0 0.
- Setiap SVG wajib punya width dan height yang sama dengan ukuran viewBox. Tanpa itu pratinjau CAS salah ukuran.

Folder \`example-character/\` berisi tokoh contoh netral. Tiru gaya, ukuran, dan susunan rig-nya, bukan penampilan atau id-nya. Jangan masukkan ke proposal.
`;

const INK = '#171a20';
const SKIN = '#d9a98a';
const SKIN_SHADE = '#b9836b';
const SHIRT = '#3f7f82';
const SHIRT_SHADE = '#2f6164';
const PANTS = '#303b49';

const fill = (d: string, color: string) => `<path d="${d}" fill="${color}"/>`;
const line = (d: string, width: number, color = INK) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
const circle = (cx: number, cy: number, r: number, color: string) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;

type Point = [number, number];
interface Part { id: string; parentId: string | null; position: Point; pivot: Point; order: number; size: Point; variants: Record<string, string> }

function eye(rx: number, ry: number, glint: number, y = 57): string {
  return `<ellipse cx="60" cy="65" rx="${rx}" ry="${ry}" fill="${INK}"/>${glint ? circle(72, y, glint, '#ffffff') : ''}`;
}
const EYES: Record<string, string> = {
  open: eye(32, 43, 12, 47),
  big: eye(36, 48, 19, 49),
  happy: line('M30 72Q60 34 90 72', 17),
  narrow: eye(32, 24, 9),
  wide: eye(39, 52, 7, 47),
  huge: eye(44, 62, 4, 45),
  half: fill('M28 62H92A32 40 0 0 1 28 62Z', INK) + circle(72, 76, 8, '#ffffff'),
  hollow: eye(36, 48, 0),
  closed: line('M30 65Q60 85 90 65', 14),
};

/** Drawn for the left brow; the right one is mirrored. */
const BROWS: Record<string, string> = {
  flat: 'M11 40H69', soft: 'M11 34Q40 14 69 34', raised: 'M11 25Q40 2 69 25', worried: 'M11 48L69 26',
  angry: 'M11 26L69 48', droop: 'M11 56L69 42', high: 'M11 28L69 8', low: 'M11 58H69',
};

const MOUTHS: Record<string, string> = {
  short: line('M30 40H70', 14), smile: line('M24 35Q50 55 76 35', 14), grin: fill('M12 25Q50 95 88 25Z', INK),
  frown: line('M22 50Q50 25 78 50', 14), tense: line('M18 43H82', 14), side: line('M30 47L74 33', 14),
  round: `<ellipse cx="50" cy="47" rx="16" ry="19" fill="${INK}"/>`,
  oval: `<ellipse cx="50" cy="50" rx="20" ry="28" fill="${INK}"/>`,
  big: `<ellipse cx="50" cy="55" rx="32" ry="42" fill="${INK}"/>`,
};

// eyes, left brow, right brow, mouth
const FACES: Record<(typeof EXPRESSIONS)[number], [string, string, string, string]> = {
  neutral: ['open', 'flat', 'flat', 'short'], calm: ['open', 'flat', 'flat', 'smile'], happy: ['happy', 'soft', 'soft', 'grin'],
  sad: ['big', 'worried', 'worried', 'frown'], angry: ['narrow', 'angry', 'angry', 'tense'], surprised: ['wide', 'raised', 'raised', 'round'],
  confused: ['open', 'raised', 'flat', 'side'], tired: ['half', 'droop', 'droop', 'short'], wary: ['half', 'low', 'flat', 'short'],
  scared: ['wide', 'worried', 'worried', 'oval'], terrified: ['huge', 'high', 'high', 'big'], hollow: ['hollow', 'flat', 'flat', 'short'],
};

/** The neutral example character, "Dito": definition and art, built from the identity's numbers. */
export function exampleCharacter(): { definition: Record<string, unknown>; art: Map<string, string> } {
  const art = new Map<string, string>();
  const parts: Part[] = [];
  function add(id: string, parentId: string | null, position: Point, pivot: Point, order: number, size: Point, variants: Record<string, string>) {
    const names: Record<string, string> = {};
    for (const [name, body] of Object.entries(variants)) {
      const asset = `dito-${id}-${name}`;
      names[name] = asset;
      art.set(asset, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size[0]} ${size[1]}" width="${size[0]}" height="${size[1]}">${body}</svg>\n`);
    }
    parts.push({ id, parentId, position, pivot, order, size, variants: names });
  }

  add('torso', null, [300, 540], [120, 145], 10, [240, 290], {
    base: fill('M45 10Q120 -15 195 10L240 270Q240 290 210 290H30Q0 290 0 270Z', SHIRT)
      + fill('M120 0Q160 0 195 10L240 270Q240 290 210 290H150Z', SHIRT_SHADE) + fill('M45 20L70 10L220 255L205 285Z', '#c9a46a'),
  });
  add('head', 'torso', [120, 15], [210, 390], 30, [420, 420], {
    base: circle(210, 210, 180, SKIN) + fill('M210 30A180 180 0 0 1 210 390Q314 297 274 138Z', SKIN_SHADE),
  });
  add('hair-back', 'head', [210, 210], [210, 210], 1, [420, 420], { base: circle(210, 190, 184, INK) });
  add('hair-front', 'head', [210, 210], [210, 210], 34, [420, 420], {
    base: fill('M28 220Q5 14 210 14Q415 14 392 220Q368 120 270 110Q280 140 250 155Q240 115 190 105Q80 110 28 220Z', INK),
  });
  const mirror = (body: string) => `<g transform="translate(80 0) scale(-1 1)">${body}</g>`;
  for (const [side, x] of [['l', 149], ['r', 271]] as const) {
    add(`eye-${side}`, 'head', [x, 233], [60, 65], side === 'l' ? 31 : 33, [120, 130], EYES);
    add(`brow-${side}`, 'head', [x, 161], [40, 40], side === 'l' ? 35 : 36, [80, 80], Object.fromEntries(
      Object.entries(BROWS).map(([name, d]) => [name, side === 'l' ? line(d, 14) : mirror(line(d, 14))])));
  }
  add('mouth', 'head', [210, 315], [50, 40], 32, [100, 100], MOUTHS);

  for (const side of ['l', 'r'] as const) {
    const left = side === 'l';
    const x = (value: number, width: number) => (left ? value : width - value);
    const skin = left ? SKIN : SKIN_SHADE;
    const shirt = left ? SHIRT : SHIRT_SHADE;
    add(`upper-arm-${side}`, 'torso', [left ? 45 : 195, 50], [x(85, 120), 35], left ? 15 : 18, [120, 150],
      { base: line(`M${x(85, 120)} 35L${x(40, 120)} 115`, 68, shirt) });
    add(`forearm-${side}`, `upper-arm-${side}`, [x(40, 120), 115], [x(55, 90), 35], left ? 16 : 19, [90, 130],
      { base: line(`M${x(55, 90)} 35L${x(40, 90)} 95`, 64, shirt) });
    add(`hand-${side}`, `forearm-${side}`, [x(40, 90), 105], [40, 25], left ? 17 : 20, [80, 80], { open: circle(40, 40, 40, skin) });
    add(`upper-leg-${side}`, 'torso', [left ? 65 : 175, 265], [40, 30], left ? 3 : 6, [80, 170], { base: line('M40 40V130', 78, PANTS) });
    add(`lower-leg-${side}`, `upper-leg-${side}`, [40, 140], [40, 30], left ? 4 : 7, [80, 170], { base: line('M40 40V130', 75, PANTS) });
    add(`foot-${side}`, `lower-leg-${side}`, [40, 140], [60, 0], left ? 5 : 8, [120, 70],
      { base: fill('M0 35Q0 0 60 0T120 35V55Q120 70 100 70H20Q0 70 0 55Z', INK) });
  }

  const expressions = Object.fromEntries(Object.entries(FACES).map(([name, [eyes, browL, browR, mouth]]) =>
    [name, { 'eye-l': eyes, 'eye-r': eyes, 'brow-l': browL, 'brow-r': browR, mouth }]));
  const defaults: Record<string, string> = { eye: 'open', bro: 'flat', mou: 'short', han: 'open' };
  return {
    art,
    definition: {
      schemaVersion: '1.0.0', id: 'dito', name: 'Dito', designVersion: 1, status: 'draft',
      canvas: { width: 600, height: 1000 },
      parts: parts.map((p) => ({
        id: p.id, parentId: p.parentId, position: { x: p.position[0], y: p.position[1] }, pivot: { x: p.pivot[0], y: p.pivot[1] },
        drawOrder: p.order, variants: p.variants, defaultVariant: defaults[p.id.slice(0, 3)] ?? 'base',
      })),
      anchors: [],
      expressions,
      poses: {
        neutral: {},
        step_left: { 'upper-leg-l': { rotation: 14 }, 'lower-leg-l': { rotation: -8 } },
        step_right: { 'upper-leg-r': { rotation: -14 }, 'lower-leg-r': { rotation: 8 } },
        alert: { head: { rotation: -4 }, 'upper-arm-l': { rotation: 12 }, 'upper-arm-r': { rotation: -12 } },
      },
    },
  };
}
