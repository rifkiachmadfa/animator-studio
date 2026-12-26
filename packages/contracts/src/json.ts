/** Strict JSON reading (PACKAGE_SPEC section 2). */
export const MAX_JSON_BYTES = 1_048_576;
const MAX_DEPTH = 32;

export class JsonError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export function parseStrictJson(bytes: Uint8Array): unknown {
  if (bytes.byteLength > MAX_JSON_BYTES) throw new JsonError('LIMIT_JSON_SIZE', 'JSON file exceeds 1 MB');
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) throw new JsonError('SCHEMA_JSON_BOM', 'JSON must not start with a BOM');
  let text: string;
  let value: unknown;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    value = JSON.parse(text);
  } catch {
    throw new JsonError('SCHEMA_JSON_PARSE', 'File is not valid UTF-8 JSON');
  }
  scan(text);
  return value;
}

/** Runs on text already accepted by JSON.parse: checks depth, duplicate keys and finite numbers. */
function scan(text: string): void {
  // One entry per open container: a key set for objects, null for arrays.
  const stack: (Set<string> | null)[] = [];
  const token = /"(?:[^"\\]|\\.)*"|[{}[\]]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const colon = /\s*:/y;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    const t = m[0];
    if (t === '{' || t === '[') {
      stack.push(t === '{' ? new Set() : null);
      if (stack.length > MAX_DEPTH) throw new JsonError('LIMIT_JSON_DEPTH', 'JSON nesting exceeds 32 levels');
    } else if (t === '}' || t === ']') {
      stack.pop();
    } else if (t.startsWith('"')) {
      const keys = stack[stack.length - 1];
      colon.lastIndex = token.lastIndex;
      if (keys && colon.test(text)) {
        const key = JSON.parse(t) as string;
        if (keys.has(key)) throw new JsonError('SCHEMA_JSON_DUPLICATE_KEY', `Duplicate object key "${key}"`);
        keys.add(key);
      }
    } else if (!Number.isFinite(Number(t))) {
      throw new JsonError('SCHEMA_JSON_NUMBER', 'Numbers must be finite');
    }
  }
}
