// Mantine remembers the light/dark choice in local storage; this applies it before the first paint
// so dark mode doesn't flash white. With automatic dark mode on (Settings › General, see
// src/theme/colorSchemeAuto.js) the time of day decides instead: dark from 18:00 to 06:00. A file of
// its own (loaded first in index.html, not inline) so the server's Content-Security-Policy can
// refuse every inline script (PRODUCTION.md 3.4).
try {
  var hour = new Date().getHours();
  var scheme =
    localStorage.getItem('hhesms.colorSchemeAuto') === '1'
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
