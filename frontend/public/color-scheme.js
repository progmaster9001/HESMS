// Mantine remembers the light/dark choice in local storage; this applies it before the first paint
// so dark mode doesn't flash white. A file of its own (loaded first in index.html, not inline) so the
// server's Content-Security-Policy can refuse every inline script (PRODUCTION.md 3.4).
try {
  var scheme = localStorage.getItem('mantine-color-scheme-value');
  if (scheme === 'dark' || (scheme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.setAttribute('data-mantine-color-scheme', 'dark');
  }
} catch (e) {
  /* storage unavailable: the app just starts in light mode */
}
