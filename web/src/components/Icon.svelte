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
    warning: 'M12 4L2.5 20h19zM12 10v5M12 17v1',
  }
  export type IconName = keyof typeof PATHS
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props()
</script>

<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
  <path d={PATHS[name]} fill="none" stroke="currentColor" stroke-width="1.8" />
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
