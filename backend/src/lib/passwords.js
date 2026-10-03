import { MIN_PASSWORD_LENGTH } from './domain.js';

/**
 * Passwords people pick first and attackers try first. Not exhaustive — it catches the obvious
 * ones that would otherwise pass the length/letter/number rules.
 */
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', '12345678', '123456789',
  '1234567890', 'qwerty123', 'qwertyui', 'iloveyou1', 'admin123', 'admin1234', 'administrator1', 'welcome1',
  'welcome123', 'letmein1', 'abc12345', 'abcd1234', 'changeme1', 'hospital1', 'hospital123', 'nurse123',
]);

/**
 * The password rules, in one place for the user form (userService) and `npm run create-admin`
 * (the frontend mirrors them in src/constants/auth.js for instant feedback). Returns a message
 * saying what's wrong, or null when the password is acceptable.
 */
export function passwordProblem(password, { username = '' } = {}) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > 200) return 'Password must be at most 200 characters.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must include at least one letter and one number.';
  const lower = password.toLowerCase();
  if (username && lower.includes(username.trim().toLowerCase())) return "Password can't contain the username.";
  if (COMMON_PASSWORDS.has(lower)) return 'That password is too common — choose another.';
  return null;
}
