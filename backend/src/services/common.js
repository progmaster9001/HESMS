import { ADMIN_ROLE } from '../lib/domain.js';
import { forbidden, notFound } from '../lib/httpErrors.js';
import { CASE_INSENSITIVE } from '../lib/serialize.js';
import { isObjectId } from '../lib/validation.js';
import { Department } from '../models/index.js';

/**
 * The document with `id`, or a 404. A malformed id can't identify anything, so it's a 404 too
 * (not a 400) — the frontend shows "not found" for a stale or mistyped link either way.
 */
export async function findByIdOr404(Model, id, what) {
  if (!isObjectId(id)) throw notFound(what);
  const doc = await Model.findById(id);
  if (!doc) throw notFound(what);
  return doc;
}

/** Whether another document already has `value` in `field` (case-insensitive). */
export async function isTaken(Model, field, value, { excludeId = null, extra = {} } = {}) {
  if (!value) return false;
  const filter = { ...extra, [field]: value };
  if (excludeId) filter._id = { $ne: excludeId };
  return Boolean(await Model.exists(filter).collation(CASE_INSENSITIVE));
}

/** Which of `ids` exist in `Model` — as a Set of strings. */
export async function existingIds(Model, ids, filter = {}) {
  if (ids.length === 0) return new Set();
  const found = await Model.find({ ...filter, _id: { $in: ids } }, { _id: 1 }).lean();
  return new Set(found.map((d) => String(d._id)));
}

/* ---------- department scope ---------- */

/**
 * The department ids `user` may work with, or null for "no limit" (Admins and unlimited users).
 * Picking a main department covers its sub-departments too. Mirrors the frontend's
 * allowedDepartmentIds — but here it's enforced, from the session's user, not from the request.
 */
export async function departmentScope(user) {
  if (!user || user.role === ADMIN_ROLE || !user.scope?.limited) return null;
  const chosen = new Set((user.scope.departmentIds ?? []).map(String));
  const departments = await Department.find({}, { _id: 1, parentId: 1 }).lean();
  const allowed = new Set();
  for (const d of departments) {
    const id = String(d._id);
    if (chosen.has(id) || (d.parentId && chosen.has(String(d.parentId)))) allowed.add(id);
  }
  return allowed;
}

/** 403 unless `departmentId` is inside `scope` (null scope = unlimited). */
export function assertInScope(scope, departmentId, message = 'That department is outside the departments you are assigned to.') {
  if (scope && !scope.has(String(departmentId ?? ''))) throw forbidden(message);
}
