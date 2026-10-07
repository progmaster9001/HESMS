/**
 * Asking for a password in the terminal, for the account commands (create-admin, set-password).
 * The password is never an argument — it would end up in the shell's history — but typed, hidden.
 */

/** Reads a line from the terminal without echoing it. */
export function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      reject(new Error('No terminal to ask for the password in.'));
      return;
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          stdout.write('\n');
          process.exit(130); // Ctrl+C
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

/**
 * A new password: from the environment variable `envName` when it's set (for automation),
 * otherwise typed twice, hidden, and the two must match.
 */
export async function readNewPassword(envName) {
  if (process.env[envName]) return process.env[envName];
  if (!process.stdin.isTTY) throw new Error(`No terminal to ask for the password in — set ${envName} instead.`);
  const first = await promptHidden('New password: ');
  const second = await promptHidden('Repeat password: ');
  if (first !== second) throw new Error('The passwords did not match — nothing was changed.');
  return first;
}
