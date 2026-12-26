// Runs before the first paint, so that a dark page never flashes white.

/** Also called when the choice changes, see `settings.svelte.ts`. */
globalThis.applyTheme = (theme) => {
  const { dataset } = document.documentElement
  if (['light', 'black'].includes(theme)) dataset.theme = theme
  else delete dataset.theme
  // The bar of the system around an installed app.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const isBlack = dataset.theme ? dataset.theme === 'black' : meta.media.includes('dark')
    meta.content = isBlack ? '#000000' : '#fdfcfa'
  }
}

try {
  applyTheme(localStorage.getItem('noteep:theme'))
} catch {}
