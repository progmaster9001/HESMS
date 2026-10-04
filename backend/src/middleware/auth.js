import { ADMIN_ROLE } from '../lib/domain.js';
import { forbidden, unauthorized } from '../lib/httpErrors.js';
import { Role, User } from '../models/index.js';
import { DEACTIVATED_MESSAGE } from '../services/authService.js';

/**
 * Who's calling comes only from the server-side session (cookie) — never from anything in the
 * request body or query. `requireAuth` loads the signed-in user (and their role's privileges)
 * fresh on every request, so a role change, a deactivation or a deleted account takes effect
 * immediately.
 */
export async function requireAuth(req, _res, next) {
  const userId = req.session?.userId;
  if (!userId) throw unauthorized();

  const user = await User.findById(userId);
  if (!user || user.active === false) {
    // Deleted or deactivated since signing in: the session ends here.
    await new Promise((resolve) => req.session.destroy(resolve));
    throw unauthorized(user ? DEACTIVATED_MESSAGE : undefined);
  }
  req.user = user;
  req.privileges = user.role === ADMIN_ROLE ? null : ((await Role.findOne({ name: user.role }).lean())?.privileges ?? {});
  next();
}

/** Whether the signed-in user's role may do `action` on the access-matrix page `pageKey`. */
export function can(req, pageKey, action) {
  if (req.user?.role === ADMIN_ROLE) return true;
  return Boolean(req.privileges?.[pageKey]?.[action]);
}

/** Route guard: the role needs `action` on `pageKey` (Admin always passes). Use after requireAuth. */
export const requirePermission = (pageKey, action) => (req, _res, next) => {
  if (!can(req, pageKey, action)) throw forbidden();
  next();
};

/** Route guard: any one of several [pageKey, action] privileges is enough. */
export const requireAnyPermission = (...pairs) => (req, _res, next) => {
  if (!pairs.some(([pageKey, action]) => can(req, pageKey, action))) throw forbidden();
  next();
};
