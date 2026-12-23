<script lang="ts" module>
  const PATHS = {
    close: 'M5 5l14 14M19 5L5 19',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
    bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
    italic: 'M10 5h7M7 19h7M14 5l-4 14',
    link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-5.5l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 5.5l1-1',
    bulletList: 'M9 6h11M9 12h11M9 18h11M3 6h2M3 12h2M3 18h2',
    orderedList: 'M10 6h10M10 12h10M10 18h10M4 4.5L5.5 4v5M4 15h3l-3 4h3',
    taskList: 'M3 6l2 2 3-4M3 16l2 2 3-4M12 6h9M12 17h9',
    add: 'M12 5v14M5 12h14',
    menu: 'M4 6h16M4 12h16M4 18h16',
    notes: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8 8h8M8 12h5',
    archive: 'M4 4h16v5H4zM5 9v11h14V9M9 13h6',
    unarchive: 'M4 4h16v5H4zM5 9v11h14V9M12 18v-6M9.5 14L12 11.5l2.5 2.5',
    settings: 'M4 7h9M17 7h3M13 4.5h4v5h-4zM4 17h3M11 17h9M7 14.5h4v5H7z',
    label: 'M4 6h11l5 6-5 6H4z',
    edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    color: 'M12 3.5S5.5 10.5 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10.5 12 3.5 12 3.5z',
    pin: 'M9 4h6l-1 6 4 4H6l4-4zM12 14v7',
    restore: 'M5 5v5h5M5.5 10A7.5 7.5 0 1 1 5 14',
    addImage: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h1.5',
    takePhoto: 'M4 7h4l1.5-2.5h5L16 7h4v12H4zM12 9.5a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6z',
    search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5',
    history: 'M5 4.5v5h5M5.3 9.5A7.5 7.5 0 1 1 4.5 13M12 8.5V13l3 2',
    check: 'M5 12l5 5 9-10',
    warning: 'M12 4L2.5 20h19zM12 10v5M12 17v1',
  }
  export type IconName = keyof typeof PATHS
</script>

<script lang="ts">
  let { name, filled = false }: { name: IconName; filled?: boolean } = $props()
</script>

<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
  <path
    d={PATHS[name]}
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    stroke-width="1.8"
  />
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
