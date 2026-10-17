// Mantine remembers the light/dark choice in local storage; this applies it before the first paint
// so dark mode doesn't flash white. With automatic dark mode on (Settings › General, see
// src/theme/colorSchemeAuto.js) the time of day decides instead: dark from 18:00 to 06:00. A file of
// its own (loaded first in index.html, not inline) so the server's Content-Security-Policy can
// refuse every inline script (PRODUCTION.md 3.4).
// The app was named HHESMS: what this browser kept under "hhesms.…" (its preferences, the employee
// list's filters, doctors not yet moved to the server) moves to "hesms.…", once.
try {
  // The keys listed first: storage may reorder them while they're moved.
  var oldKeys = [];
  for (var i = 0; i < localStorage.length; i += 1) {
    var key = localStorage.key(i);
    if (key && key.indexOf('hhesms.') === 0) oldKeys.push(key);
  }
  for (var j = 0; j < oldKeys.length; j += 1) {
    var renamed = 'hesms.' + oldKeys[j].slice('hhesms.'.length);
    if (localStorage.getItem(renamed) === null) localStorage.setItem(renamed, localStorage.getItem(oldKeys[j]));
    localStorage.removeItem(oldKeys[j]);
  }
} catch (e) {
  /* storage unavailable: nothing to move */
}

try {
  var hour = new Date().getHours();
  var scheme =
    localStorage.getItem('hesms.colorSchemeAuto') === '1'
      ? hour >= 18 || hour < 6
        ? 'dark'
        : 'light'
      : localStorage.getItem('mantine-color-scheme-value');
  if (scheme === 'dark' || (scheme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.setAttribute('data-mantine-color-scheme', 'dark');
  }
} catch (e) {
  /* storage unavailable: the app just starts in light mode */
}
