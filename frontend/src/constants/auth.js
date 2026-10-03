/** Usernames are single words — letters, digits, dot, dash, underscore. */
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
export const MIN_PASSWORD_LENGTH = 8;

/** Shown under password fields. */
export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters, with a letter and a number.`;

/**
 * Instant feedback for the password rules the API enforces (backend/src/lib/passwords.js). The
 * API also rejects very common passwords; its message lands on the same field.
 */
export function passwordProblem(password, username = '') {
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must include at least one letter and one number.';
  if (username && password.toLowerCase().includes(username.trim().toLowerCase())) return "Password can't contain the username.";
  return null;
}
