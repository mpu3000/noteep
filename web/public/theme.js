// Runs before the first paint, so that a dark page never flashes white.
try {
  const theme = localStorage.getItem('noteep:theme')
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme
    // The bar of the system around an installed app.
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.content = theme === 'dark' ? '#1b1d1f' : '#ffffff'
    }
  }
} catch {}
