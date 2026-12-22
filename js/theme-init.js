// Runs before the first paint, so the page never flashes in the wrong theme.
// It is a separate file because the security policy forbids inline scripts.
(function () {
  var choice = 'system';
  try {
    choice = localStorage.getItem('kadr.theme') || 'system';
  } catch (error) {
    // Storage can be closed in private windows; the system theme is fine then.
  }
  var dark = choice === 'dark' || (choice !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
