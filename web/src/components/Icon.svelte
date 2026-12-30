<script lang="ts" module>
  const ROWS = 'M10 5.5h11M10 12h11M10 18.5h11'

  const PATHS = {
    close: 'M5 5l14 14M19 5L5 19',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
    bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
    italic: 'M10 5h7M7 19h7M14 5l-4 14',
    format: 'M2.5 18.5L8 5l5.5 13.5M4.5 14h7M21 10v8.5M21 14.2a3 3.8 0 1 1-6 0 3 3.8 0 0 1 6 0z',
    link: 'M7.9 10.73L5.07 13.56A3.8 3.8 0 0 0 10.44 18.93L13.27 16.1M10.73 7.9L13.56 5.07A3.8 3.8 0 0 1 18.93 10.44L16.1 13.27M9.6 14.4L14.4 9.6',
    // The same three rows, only with other marks before them.
    bulletList: ROWS,
    orderedList: ROWS,
    taskList: ROWS,
    add: 'M12 5v14M5 12h14',
    menu: 'M4 6h16M4 12h16M4 18h16',
    // The icon of the app, `web/icon.svg`.
    notes:
      'M7 4h10a3 3 0 0 1 3 3v7l-6 6H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM20 14h-4.5a1.5 1.5 0 0 0-1.5 1.5V20M7.5 8h9M7.5 11.5h6M7.5 15h3',
    archive: 'M4 4h16v5H4zM5 9v11h14V9M9 13h6',
    unarchive: 'M4 4h16v5H4zM5 9v11h14V9M12 18v-6M9.5 14L12 11.5l2.5 2.5',
    settings: 'M4 7h9M17 7h3M13 4.5h4v5h-4zM4 17h3M11 17h9M7 14.5h4v5H7z',
    label: 'M4 6h11l5 6-5 6H4z',
    edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    color:
      'M12 4a8 8 0 0 0 0 16c1.6 0 2.2-1.1 1.8-2.4-.5-1.6.5-2.6 2-2.6H18c1.4 0 2-1 2-2.7C20 7.6 16.4 4 12 4zM7 12.5h2M8.7 8.3h2M13.7 8.3h2',
    pin: 'M9 4h6l-1 6 4 4H6l4-4zM12 14v7',
    restore: 'M5 5v5h5M5.5 10A7.5 7.5 0 1 1 5 14',
    addImage: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h1.5',
    takePhoto: 'M4 7h4l1.5-2.5h5L16 7h4v12H4zM12 9.5a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6z',
    search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5',
    history: 'M5 4.5v5h5M5.3 9.5A7.5 7.5 0 1 1 4.5 13M12 8.5V13l3 2',
    check: 'M5 12l5 5 9-10',
    // For labels.
    home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
    work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
    school: 'M2.5 9.5L12 5l9.5 4.5L12 14zM6.5 11.5V16c3 2.5 8 2.5 11 0v-4.5M21 10v5.5',
    people:
      'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 20c0-4 2.5-6 6-6s6 2 6 6M15.5 5.3a3 3 0 0 1 0 5.4M17.5 14.5c2.3.8 3.5 2.6 3.5 5.5',
    calendar: 'M4 6h16v14H4zM4 10.5h16M8 3.5V8M16 3.5V8',
    cart: 'M3 5h2.5L8 15h9.5L20 8H6.3M9 18v2M16.5 18v2',
    food: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.5 1.5-3.5 5-3.5 10H17',
    money: 'M3 6.5h18v11H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 10v4M18 10v4',
    gift: 'M4 9h16v4H4zM5.5 13v7.5h13V13M12 9v11.5M12 9C8.5 9 6.5 7.5 7.5 5.5S11.5 5 12 9c.5-4 3.5-5.5 4.5-3.5S15.5 9 12 9z',
    heart: 'M12 20S4 15 4 9.5A4.2 4.2 0 0 1 12 8a4.2 4.2 0 0 1 8 1.5C20 15 12 20 12 20z',
    star: 'M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
    book: 'M12 7c-2-1.5-4.5-2-8-2v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V5c-3.5 0-6 .5-8 2zM12 7v13',
    idea: 'M9 17.5c0-2-3-3.5-3-7.5a6 6 0 0 1 12 0c0 4-3 5.5-3 7.5zM9.5 20.5h5',
    music:
      'M9 17.5V5l10-2v12.5M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
    game: 'M7 7h10a4.5 4.5 0 0 1 4.5 5v5c-2 1.5-4-.5-5-3h-9c-1 2.5-3 4.5-5 3v-5A4.5 4.5 0 0 1 7 7zM7.5 9.5v3M6 11h3M15 11h2',
    sport: 'M3 9.5v5M6 7v10M6 12h12M18 7v10M21 9.5v5',
    health: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z',
    travel:
      'M10.5 4c0-2 3-2 3 0v5.5l7 4.5v2.5l-7-2v4l2 1.5V21.5l-3.5-1-3.5 1V20l2-1.5v-4l-7 2V14l7-4.5z',
    car: 'M4 17v-5l2-6h12l2 6v5zM4 12h16M7 14.5h2M15 14.5h2M6 17v3M18 17v3',
    pet: 'M12 12c-2.5 0-5 2.5-5 5 0 3 3 2 5 2s5 1 5-2c0-2.5-2.5-5-5-5zM5 9.5v2.5M9.5 5.5V8M14.5 5.5V8M19 9.5v2.5',
    plant:
      'M12 21v-9M12 15c0-4-2.5-6.5-7.5-6.5C4.5 13 7 15 12 15zM12 11c0-4 2.5-6.5 7.5-6.5 0 4.5-2.5 6.5-7.5 6.5z',
    tool: 'M20 7.5a5 5 0 0 1-6.7 5.2L7 19.5 4.5 17l6.8-6.3A5 5 0 0 1 16.5 4L14 6.5 17.5 10z',
    code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14',
    film: 'M4 10.5h16V20H4zM4 10.5L3.2 7 18.6 3.6l.8 3.5zM8.3 5.9l2.7 3M13.4 4.8l2.7 3',
    photo: 'M4 7h4l1.5-2.5h5L16 7h4v12H4zM12 9.5a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6z',
    art: 'M9.3 12.2L18 3.5l2.5 2.5-8.7 8.7M9.3 12.2a3.7 3.7 0 0 0-4.3 3.6c0 1.9-1 3-2.5 3.5 4 1.7 9.3.7 9.3-4.6z',
    quote: 'M10 13H4V7h6zM10 12v1c0 2.5-1.5 4-4 4.5M20 13h-6V7h6zM20 12v1c0 2.5-1.5 4-4 4.5',
    document: 'M6 3.5h7.5L18.5 8.5v12H6zM13 3.5V9h5.5M9 13h6.5M9 16.5h6.5',
    lock: 'M5 11h14v9.5H5zM8 11V8a4 4 0 0 1 8 0v3M12 14v3.5',
    receipt: 'M6 3.5h12v17l-2-1.6-2 1.6-2-1.6-2 1.6-2-1.6-2 1.6zM9 8h6M9 12h6',
    chart: 'M4 4v16h16M8.5 17v-5M12.8 17V7.5M17 17v-7',
    task: 'M4 4.5h16v15H4zM8 12l3 3 5.5-6.5',
    goal: 'M6 21V4M6 4.9h12.5L15 9l3.5 4.1H6',
    clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 7.5V12l3.2 2',
    phone: 'M7 3h10v18H7zM10.5 17.5h3',
    computer: 'M5 5.5h14v10H5zM2.5 19h19',
    kids: 'M4 11h15a7 6 0 0 1-7 6h-1a7 6 0 0 1-7-6zM11 11V4.5A7 6.5 0 0 0 4 11M19 11V7.5h3M9.2 20a1 1 0 1 1-2 0 1 1 0 0 1 2 0zM15.8 20a1 1 0 1 1-2 0 1 1 0 0 1 2 0z',
    clothes: 'M8.5 4L3 7l2 4.2 2.5-1V20h9v-9.8l2.5 1L21 7l-5.5-3a3.5 3 0 0 1-7 0z',
    bed: 'M3 5.5v14M3 16.5h18v3M21 16.5V14a3.5 3.5 0 0 0-3.5-3.5H11v6M7 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z',
    cleaning: 'M12 3v8M8 11h8l2 9.5H6zM10 20.5V16M14 20.5V16',
    recipe: 'M5 9.5h14V17a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 17zM3 9.5h18M12 9.5v-3M9.5 6h5',
    coffee:
      'M5 9.5h12V15a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM17 11h1.3a2.3 2.3 0 0 1 0 4.6H17M9 3.5v3M13 3.5v3',
    wine: 'M7 4h10v4a5 5 0 0 1-10 0zM12 13v7M8.5 20h7',
    place:
      'M12 20.5c-4-4-6.3-7.2-6.3-10.4a6.3 6.3 0 0 1 12.6 0c0 3.2-2.3 6.4-6.3 10.4zM12 7.9a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
    globe:
      'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4 12h16M12 4c-4.5 5-4.5 11 0 16M12 4c4.5 5 4.5 11 0 16',
    nature: 'M2.8 19L9.5 6.5 16.2 19zM13.4 13.8l2.4-4L21.2 19h-5',
    bike: 'M9 16a3.4 3.4 0 1 1-6.8 0A3.4 3.4 0 0 1 9 16zM21.8 16a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0zM5.6 16l3.4-6.5h6.2L11.8 16zM18.4 16L15 6h2.5M9 9.5L11.8 16M7.2 7.3h3.2',
    person: 'M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5 20c0-4 3-5.5 7-5.5s7 1.5 7 5.5',
    signOut: 'M10 4H5v16h5M9.5 12H20M16 8l4 4-4 4',
    more: 'M12 5v1.8M12 11.1v1.8M12 17.2V19',
    back: 'M20 12H5M11 6l-6 6 6 6',
    previous: 'M15 5l-7 7 7 7',
    next: 'M9 5l7 7-7 7',
    oneColumn: 'M5 4.5h14v6H5zM5 13.5h14v6H5z',
    twoColumns: 'M4 4.5h6.5v15H4zM13.5 4.5H20v15h-6.5z',
    warning: 'M12 4L2.5 20h19zM12 10v5M12 17v1',
  }
  export type IconName = keyof typeof PATHS
</script>

<script lang="ts">
  /** What is too small for a line as thick as the rest. */
  const MARKS: Partial<Record<IconName, string>> = {
    bulletList:
      'M5.6 5.5a.6.6 0 1 1-1.2 0 .6.6 0 0 1 1.2 0zM5.6 12a.6.6 0 1 1-1.2 0 .6.6 0 0 1 1.2 0zM5.6 18.5a.6.6 0 1 1-1.2 0 .6.6 0 0 1 1.2 0z',
    orderedList:
      'M3.9 4.5L5.3 3.5v4M3.6 11.2a1.35 1.25 0 1 1 2.4.85L3.6 14.05h3M3.6 17.1a1.25 1.05 0 1 1 1.15 1.35a1.4 1.1 0 1 1-1.35 1.25',
    taskList: 'M3 5.6l1.5 1.5L7.2 3.9M3 12.1l1.5 1.5L7.2 10.4M3 18.6l1.5 1.5L7.2 16.9',
  }

  let { name, filled = false }: { name: IconName; filled?: boolean } = $props()
</script>

<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
  <path
    d={PATHS[name]}
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    stroke-width="1.8"
  />
  {#if MARKS[name]}
    <path
      d={MARKS[name]}
      fill="none"
      stroke="currentColor"
      stroke-width="1.1"
      stroke-linejoin="round"
    />
  {/if}
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
