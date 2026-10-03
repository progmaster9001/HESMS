import { MIN_PASSWORD_LENGTH } from './domain.js';

/**
 * The password rules, in one place for the user form (userService) and `npm run create-admin`.
 * Returns a message saying what's wrong, or null when the password is acceptable.
 */
export function passwordProblem(password, { username = '' } = {}) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > 200) return 'Password must be at most 200 characters.';
  return null;
}
