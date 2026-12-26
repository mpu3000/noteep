// Runs before the first paint, so that a dark page never flashes white.
const BACKGROUNDS = {
  default: ['#ffffff', '#1b1d1f'],
  layers: ['#f3f4f6', '#141618'],
  blue: ['#f3f4f6', '#141618'],
  yellow: ['#f3f4f6', '#141618'],
  yellowWhite: ['#fdfdfc', '#141618'],
  paper: ['#f6f3ee', '#181614'],
  paperWhite: ['#fdfcfa', '#181614'],
  paperYellow: ['#f6f3ee', '#181614'],
  paperYellowWhite: ['#fdfcfa', '#181614'],
}

/** Also called when the choice changes, see `settings.svelte.ts`. */
globalThis.applyLook = (theme, look, checkboxes) => {
  const { dataset } = document.documentElement
  if (['light', 'dark', 'black'].includes(theme)) dataset.theme = theme
  else delete dataset.theme
  if (look !== 'default' && Object.hasOwn(BACKGROUNDS, look ?? '')) dataset.look = look
  else delete dataset.look
  if (checkboxes === 'plain') dataset.checkboxes = checkboxes
  else delete dataset.checkboxes
  const [light, dark] = BACKGROUNDS[dataset.look ?? 'default']
  // The bar of the system around an installed app.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const isDark = dataset.theme ? dataset.theme === 'dark' : meta.media.includes('dark')
    meta.content = dataset.theme === 'black' ? '#000000' : isDark ? dark : light
  }
}

try {
  const read = (name) => localStorage.getItem(`noteep:${name}`)
  applyLook(read('theme'), read('look'), read('checkboxes'))
} catch {}
