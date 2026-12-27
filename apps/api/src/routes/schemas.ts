type Schema = Record<string, unknown>;

export const object = (properties: Schema, required: string[] = Object.keys(properties), extra: Schema = {}) =>
  ({ type: 'object', additionalProperties: false, properties, required, ...extra });
export const string = { type: 'string' };
export const integer = { type: 'integer' };

export const idParams = object({ id: { type: 'string', maxLength: 64 } });
export const pageQuery = object({
  limit: { type: 'string', pattern: '^([1-9][0-9]?|100)$' },
  cursor: { type: 'string', pattern: '^[0-9]{1,15}$' },
}, []);
export const pageOf = (item: Schema) => object({ items: { type: 'array', items: item }, nextCursor: { type: ['string', 'null'] } });
