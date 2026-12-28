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

/** Shades of the color chosen by the user, for the light and the black style. Null for the usual ones. */
globalThis.applyAccent = (accent) => {
  const { style } = document.documentElement
  for (const name of ['accent', 'on-accent', 'current', 'on-current']) {
    if (accent) style.setProperty(`--${name}`, `light-dark(${accent[name].join()})`)
    else style.removeProperty(`--${name}`)
  }
}

try {
  applyTheme(localStorage.getItem('noteep:theme'))
  applyAccent(JSON.parse(localStorage.getItem('noteep:accent')))
} catch {}
