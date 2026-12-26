// Runs before the first paint, so that a dark page never flashes white.
const ACCENTS = [
  'clay',
  'rust',
  'wine',
  'honey',
  'butter',
  'amber',
  'mustard',
  'pine',
  'ocean',
  'indigo',
  'plum',
]

/** Also called when the choice changes, see `settings.svelte.ts`. */
globalThis.applyLook = (theme, accent) => {
  const { dataset } = document.documentElement
  if (['light', 'black'].includes(theme)) dataset.theme = theme
  else delete dataset.theme
  // Without it the app is brick.
  if (ACCENTS.includes(accent)) dataset.accent = accent
  else delete dataset.accent
  // The bar of the system around an installed app.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const isBlack = dataset.theme ? dataset.theme === 'black' : meta.media.includes('dark')
    meta.content = isBlack ? '#000000' : '#fdfcfa'
  }
}

try {
  applyLook(localStorage.getItem('noteep:theme'), localStorage.getItem('noteep:accent'))
} catch {}
