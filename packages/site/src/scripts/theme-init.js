// Applies the stored theme override before first paint (P0-30, ID-19). Loaded as a blocking,
// external classic script in <head>: no inline script, so the meta CSP of P0-51 needs no hash.
// The key and values must match src/lib/theme.ts; test/theme.test.ts checks them.
/* global window, document */
(function () {
  try {
    var choice = window.localStorage.getItem('sda-theme');
    if (choice === 'sheet' || choice === 'vault') {
      document.documentElement.setAttribute('data-theme', choice);
    }
  } catch {
    // Storage can be blocked; the system preference then applies.
  }
})();
