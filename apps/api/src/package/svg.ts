/**
 * SVG rules of PACKAGE_SPEC section 14. A small strict parser: anything it does not
 * understand is rejected, never repaired. It has no DTD or entity support at all.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';
export const SVG_ELEMENTS: ReadonlySet<string> = new Set('svg g defs path rect circle ellipse line polyline polygon linearGradient radialGradient stop clipPath mask use title desc'.split(' '));
export const SVG_ATTRIBUTES: ReadonlySet<string> = new Set((
  'xmlns version id viewBox preserveAspectRatio width height x y x1 y1 x2 y2 cx cy r rx ry d points pathLength transform ' +
  'color fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity ' +
  'opacity paint-order vector-effect shape-rendering offset stop-color stop-opacity gradientUnits gradientTransform spreadMethod fx fy fr ' +
  'clip-path clip-rule clipPathUnits mask maskUnits maskContentUnits mask-type href'
).split(' '));

export class SvgError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
const fail = (code: string, message: string): never => {
  throw new SvgError(code, message);
};

interface Node { name: string; children: Node[]; refs: string[]; href: boolean }

function decode(text: string): string {
  return text.replace(/&([^;&]*;?)/g, (_, body: string) => {
    const named = { 'amp;': '&', 'lt;': '<', 'gt;': '>', 'quot;': '"', 'apos;': "'" }[body];
    if (named) return named;
    const number = /^#(?:x([0-9a-fA-F]+)|(\d+));$/.exec(body);
    const code = number ? parseInt(number[1] ?? number[2]!, number[1] ? 16 : 10) : NaN;
    if (!(code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 0x10ffff))) fail('SVG_ENTITY', 'Only predefined and numeric references are allowed');
    return String.fromCodePoint(code);
  });
}

export function checkSvg(bytes: Uint8Array): void {
  let text = '';
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    fail('SVG_ENCODING', 'SVG must be UTF-8');
  }
  const declaration = /^<\?xml\s+version\s*=\s*(["'])1\.[0-9]\1(?:\s+encoding\s*=\s*(["'])[Uu][Tt][Ff]-8\2)?(?:\s+standalone\s*=\s*(["'])(?:yes|no)\3)?\s*\?>/.exec(text);
  let at = declaration ? declaration[0].length : 0;

  const stack: Node[] = [];
  const ids = new Map<string, Node>();
  const all: Node[] = [];
  let root: Node | undefined;
  const open = /<([A-Za-z][A-Za-z0-9:._-]*)/y;
  const attribute = /\s+([A-Za-z_][A-Za-z0-9:._-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  const tagEnd = /\s*(\/?)>/y;
  const close = /<\/([A-Za-z][A-Za-z0-9:._-]*)\s*>/y;

  while (at < text.length) {
    if (text[at] !== '<') {
      const next = text.indexOf('<', at);
      const run = text.slice(at, next < 0 ? text.length : next);
      decode(run);
      if (stack.length === 0 && run.trim() !== '') fail('SVG_PARSE', 'Text outside the root element');
      at += run.length;
      continue;
    }
    if (text.startsWith('<!--', at)) {
      const end = text.indexOf('-->', at + 4);
      if (end < 0 || text.slice(at + 4, end).includes('--')) fail('SVG_PARSE', 'Damaged comment');
      at = end + 3;
      continue;
    }
    if (text[at + 1] === '!' || text[at + 1] === '?') fail('SVG_DECLARATION', 'DOCTYPE, CDATA and processing instructions are not allowed');
    close.lastIndex = at;
    const closing = close.exec(text);
    if (closing) {
      if (stack.pop()?.name !== closing[1]) fail('SVG_PARSE', 'Mismatched closing tag');
      at = close.lastIndex;
      continue;
    }
    open.lastIndex = at;
    const tag = open.exec(text) ?? fail('SVG_PARSE', 'Damaged markup');
    const name = tag[1]!;
    if (!SVG_ELEMENTS.has(name)) fail('SVG_ELEMENT', `Element "${name.slice(0, 40)}" is not allowed`);
    const node: Node = { name, children: [], refs: [], href: false };
    const attributes = new Map<string, string>();
    at = open.lastIndex;
    for (;;) {
      attribute.lastIndex = at;
      const found = attribute.exec(text);
      if (!found) break;
      const key = found[1]!;
      const value = decode(found[2] ?? found[3]!);
      if (!SVG_ATTRIBUTES.has(key)) fail('SVG_ATTRIBUTE', `Attribute "${key.slice(0, 40)}" is not allowed`);
      if (attributes.has(key)) fail('SVG_PARSE', `Duplicate attribute "${key}"`);
      // A CSS escape could spell url() in a way the check below would miss.
      if (value.includes('\\')) fail('SVG_REFERENCE', 'Backslashes are not allowed in attributes');
      attributes.set(key, value);
      at = attribute.lastIndex;
    }
    tagEnd.lastIndex = at;
    const ending = tagEnd.exec(text) ?? fail('SVG_PARSE', 'Damaged tag');
    at = tagEnd.lastIndex;

    for (const [key, value] of attributes) {
      if (key === 'xmlns') {
        if (value !== SVG_NS) fail('SVG_NAMESPACE', 'Only the SVG namespace is allowed');
      } else if (key === 'href') {
        const target = /^#([^\s#()'"]+)$/.exec(value) ?? fail('SVG_REFERENCE', 'href must be #id');
        node.refs.push(target[1]!);
        node.href = true;
      } else if (/url\s*\(/i.test(value)) {
        const target = /^url\(#([^\s#()'"]+)\)$/.exec(value) ?? fail('SVG_REFERENCE', 'url() must be exactly url(#id)');
        node.refs.push(target[1]!);
      }
    }
    const id = attributes.get('id');
    if (id !== undefined) {
      if (ids.has(id)) fail('SVG_DUPLICATE_ID', 'Duplicate id');
      ids.set(id, node);
    }
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else {
      if (root) fail('SVG_PARSE', 'More than one root element');
      if (name !== 'svg' || attributes.get('xmlns') !== SVG_NS) fail('SVG_ROOT', 'Root must be <svg> in the SVG namespace');
      root = node;
    }
    all.push(node);
    if (all.length > 20_000) fail('SVG_LIMIT', 'More than 20 000 elements');
    if (stack.length + 1 > 64) fail('SVG_LIMIT', 'Nesting deeper than 64');
    if (!ending[1]) stack.push(node);
  }
  if (!root || stack.length > 0) fail('SVG_PARSE', 'Unclosed or missing root element');
  checkReferences(all, ids);
}

function checkReferences(all: readonly Node[], ids: ReadonlyMap<string, Node>): void {
  const target = (id: string) => ids.get(id) ?? fail('SVG_REFERENCE', 'Reference to a missing id');
  const containsUse = new Set<Node>();
  // Parents come before children in document order, so walk backwards.
  for (let i = all.length - 1; i >= 0; i--) {
    const node = all[i]!;
    if (node.name === 'use' || node.children.some((c) => containsUse.has(c))) containsUse.add(node);
  }
  let uses = 0;
  for (const node of all) {
    node.refs.forEach(target);
    if (node.name !== 'use') continue;
    if (++uses > 1000) fail('SVG_LIMIT', 'More than 1000 <use> elements');
    if (node.href && containsUse.has(target(node.refs[0]!))) fail('SVG_USE_NESTED', '<use> may not target content with <use>');
  }
  // Depth-first over children and references; meeting an open node is a cycle.
  const state = new Map<Node, 'open' | 'done'>();
  const next = (n: Node) => [...n.children, ...n.refs.map(target)];
  for (const start of all) {
    if (state.has(start)) continue;
    state.set(start, 'open');
    const path = [{ node: start, edges: next(start), at: 0 }];
    while (path.length > 0) {
      const top = path[path.length - 1]!;
      const child = top.edges[top.at++];
      if (!child) {
        state.set(top.node, 'done');
        path.pop();
      } else if (state.get(child) === 'open') {
        fail('SVG_CYCLE', 'Reference cycle');
      } else if (!state.has(child)) {
        state.set(child, 'open');
        path.push({ node: child, edges: next(child), at: 0 });
      }
    }
  }
}
