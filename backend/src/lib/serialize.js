/**
 * Mongoose plugin giving every model the API's JSON shape:
 *   - `_id` → `id` (string); `__v` and timestamps are never exposed
 *   - ObjectId references serialise as strings (JSON.stringify does this for ObjectIds)
 *   - the reference fields listed in `blankRefs` serialise as '' instead of null — the frontend
 *     contract uses '' for "no parent / no department" (e.g. a main department has parentId: '')
 *   - `hidden` fields (e.g. passwordHash) are dropped
 *   - with `timestamps`, `createdAt` and `updatedAt` are kept (ISO strings)
 */
export function apiJson(schema, { blankRefs = [], hidden = [], timestamps = false } = {}) {
  schema.set('toJSON', {
    virtuals: false,
    versionKey: false,
    transform(_doc, ret) {
      const out = { id: String(ret._id) };
      for (const [key, value] of Object.entries(ret)) {
        if (key === '_id' || key === 'createdAt' || key === 'updatedAt' || hidden.includes(key)) continue;
        out[key] = value;
      }
      for (const key of blankRefs) {
        out[key] = out[key] ? String(out[key]) : '';
      }
      if (timestamps) {
        for (const key of ['createdAt', 'updatedAt']) if (ret[key]) out[key] = new Date(ret[key]).toISOString();
      }
      return out;
    },
  });
}

/** Case-insensitive collation used by every "unique name" index and its duplicate checks. */
export const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
