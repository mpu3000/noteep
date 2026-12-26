<script lang="ts">
  import { attachmentUrl, findAttachments } from '../../../shared/attachments.ts'
  import type { Note } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { parseMarkdown } from '../editor/markdown.ts'
  import { taskItems } from '../editor/tasks.ts'
  import { plainText, shorten } from '../preview.ts'
  import { previewStart, splitByMatches } from '../search.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Highlight from './Highlight.svelte'
  import Icon from './Icon.svelte'
  import Labels from './Labels.svelte'
  import NoteActions from './NoteActions.svelte'
  import NoteBody from './NoteBody.svelte'

  interface Props {
    notes: NotesStore
    note: Note
    /** Words of the search, highlighted on the card. */
    words: string[]
    onopen: (event: MouseEvent) => void
    /** Undefined when it cannot be selected. */
    onselect?: ((event: MouseEvent) => void) | undefined
    selected?: boolean
    /** Some card is selected, so a click selects others. */
    selecting?: boolean
    /** Its place can be changed, see `reorder`. */
    movable?: boolean
    /** Two in a row on a phone. */
    narrow?: boolean
  }
  let {
    notes,
    note,
    words,
    onopen,
    onselect,
    selected = false,
    selecting = false,
    movable = false,
    narrow = false,
  }: Props = $props()

  /** More than a card can ever show. Parsing whole long notes would be slow. */
  const MAX_LENGTH = 2000
  /** Letters that fit in a line of a card. */
  const PER_LINE = 32
  const PER_NARROW_LINE = 19
  const TASK = /^\s*[-*+] \[[ xX]\] /gm

  const MAX_IMAGES = 4
  /** Until the real one is known. */
  const USUAL_SIZE = [4, 3] as const
  const sizeOf = (file: string) => notes.imageSize(file) ?? USUAL_SIZE
  const images = $derived(note.broken ? [] : findAttachments(note.body))
  /** Files whose thumbnail is missing or too narrow here, the full image is shown instead. */
  let withoutThumbnail = $state<string[]>([])
  const text = $derived(note.body.replace(/^[ \t]*!\[[^\]\n]*\]\([^)\n]*\)[ \t]*(\n+|$)/gm, ''))
  const cut = (from: number) => {
    let part = text.slice(from, from + MAX_LENGTH)
    const isPart = from + part.length < text.length
    // Between words, so that a link is not split into halves.
    if (isPart) part = part.replace(/\s\S*$/, '')
    return shorten(parseMarkdown(part), narrow ? PER_NARROW_LINE : PER_LINE, isPart)
  }
  const top = $derived(cut(0))
  /** A long note is shown from the place where something was found. */
  const start = $derived(
    top.isCut && words.length > 0
      ? previewStart(note.title, text, plainText(top.doc.content), words)
      : 0,
  )
  const preview = $derived(start > 0 ? cut(start) : top)
  const skippedTasks = $derived(start && taskItems(parseMarkdown(text.slice(0, start))).length)
  /** What the card says about the part that it does not show. */
  const more = $derived.by(() => {
    if (!preview.isCut) return ''
    const count = (text.slice(start).match(TASK)?.length ?? 0) - taskItems(preview.doc).length
    if (count > 0) return t('moreItems', { count: String(count) })
    // A text cut in the middle says it by itself.
    return plainText(preview.doc.content).endsWith('…') ? '' : '…'
  })
  /** A note can be only photos. */
  const hasContent = $derived(
    images.length === 0 || note.title !== '' || text.trim() !== '' || note.labels.length > 0,
  )
  /** A touch screen never shows the buttons, elsewhere one card at a time does. */
  const canHover = matchMedia('(hover: hover)').matches
  let reached = $state(false)
  const reach = () => (reached = canHover)

  const name = $derived(
    note.title || text.slice(0, 60) || t(images.length > 0 ? 'image' : 'emptyNote'),
  )
</script>

<article
  data-id={note.id}
  data-color={note.color}
  class={{ selected, selecting }}
  onpointerenter={reach}
  onfocusin={reach}
>
  <button
    class="open"
    aria-label={t(selecting ? 'selectNote' : 'openNote', { title: name })}
    aria-pressed={selecting ? selected : undefined}
    aria-keyshortcuts={movable ? 'Shift+ArrowLeft Shift+ArrowRight' : undefined}
    onclick={onopen}
  ></button>
  {#if images.length > 0}
    <div class={['images', { several: images.length > 1 }]}>
      {#each images.slice(0, MAX_IMAGES) as { noteId, file }, index (index)}
        <img
          width={sizeOf(file)[0]}
          height={sizeOf(file)[1]}
          src={attachmentUrl({ noteId, file }, !withoutThumbnail.includes(file))}
          alt=""
          loading="lazy"
          onerror={() => {
            if (!withoutThumbnail.includes(file)) withoutThumbnail.push(file)
          }}
          onload={(event) => {
            const { naturalWidth, naturalHeight, clientWidth } =
              event.currentTarget as HTMLImageElement
            notes.rememberImageSize(file, naturalWidth, naturalHeight)
            const tooNarrow = naturalWidth < clientWidth
            if (tooNarrow && !withoutThumbnail.includes(file)) withoutThumbnail.push(file)
          }}
        />
      {/each}
      {#if images.length > MAX_IMAGES}
        <span class="more">+{images.length - MAX_IMAGES}</span>
      {/if}
    </div>
  {/if}
  {#if note.conflict}
    <p class="conflict"><Icon name="warning" /> {t('conflictBanner')}</p>
  {/if}
  {#if hasContent}
    <div class="content">
      {#if note.title}<h2><Highlight parts={splitByMatches([note.title], words)[0]!} /></h2>{/if}
      {#if note.broken}
        <p class="warning"><Icon name="warning" /> {t('brokenNote')}</p>
        <p class="file">{note.id}.md</p>
      {:else if text.trim()}
        <div class="body">
          {#if start > 0}<p>…</p>{/if}
          <NoteBody
            body={preview.doc}
            {words}
            ontoggle={note.trashedAt
              ? undefined
              : (index, text) =>
                  notes.toggleTask(
                    note.id,
                    skippedTasks + index,
                    // The end of a long item is not shown.
                    preview.isCut ? text.replace(/…$/, '') : text,
                  )}
          />
          {#if more}<p class="rest">{more}</p>{/if}
        </div>
      {:else if !note.title && images.length === 0}
        <p class="empty">{t('emptyNote')}</p>
      {/if}
      <Labels labels={note.labels} links={!note.trashedAt} quiet />
    </div>
  {/if}
  {#if reached && !note.broken}<div class="actions"><NoteActions {notes} list={[note]} /></div>{/if}
  {#if onselect}
    <button
      class="select"
      aria-label={t('selectNote', { title: name })}
      aria-pressed={selected}
      title={t('select')}
      onclick={onselect}
    >
      <Icon name="check" />
    </button>
  {/if}
</article>

<style>
  article {
    position: relative;
    border: 1px solid var(--card-border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--card-shadow);
    overflow-wrap: anywhere;
  }
  article:hover {
    border-color: var(--border-strong);
  }
  article.selected {
    border-color: var(--accent);
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  /* A click anywhere on the card selects it. */
  .selecting :is(.images, .content, .conflict) {
    pointer-events: none;
  }
  .select {
    position: absolute;
    top: -9px;
    left: -9px;
    display: none;
    place-items: center;
    width: 26px;
    height: 26px;
    min-height: 0;
    padding: 0;
    border: 1.5px solid var(--border-strong);
    background: var(--page);
    color: var(--text-muted);
  }
  .select :global(svg) {
    width: 16px;
    height: 16px;
  }
  .selecting:not(.selected) .select:not(:hover) :global(svg) {
    visibility: hidden;
  }
  .selected .select,
  .selected .select:hover {
    display: grid;
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }
  /* Covers the whole card. Links and actions are above it. */
  .open {
    -webkit-tap-highlight-color: transparent;
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: none;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    /* A screenshot of a phone fits whole. Much longer images show their top, the middle can be blank. */
    max-height: 900px;
    object-fit: cover;
    object-position: top;
  }
  .images {
    border-radius: inherit;
    overflow: hidden;
  }
  .images:has(+ .content, + .conflict) {
    border-bottom: 1px solid var(--border);
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }
  /* Two in a row. When there are three, the first one is wide. */
  .several {
    position: relative;
    /* A click belongs to the button below, which opens the note. */
    pointer-events: none;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px;
  }
  .several img {
    aspect-ratio: 1;
    object-position: center;
  }
  .several img:first-child:nth-last-child(3) {
    grid-column: span 2;
    aspect-ratio: 2;
  }
  .more {
    position: absolute;
    right: 8px;
    bottom: 8px;
    padding: 1px 8px;
    border-radius: var(--radius);
    background: var(--text);
    color: var(--surface);
    font-size: 14px;
    font-weight: 600;
  }
  .conflict {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 16px;
    background: var(--warning);
    font-size: 14px;
    font-weight: 600;
  }
  .conflict:first-of-type:not(.images + *) {
    border-radius: var(--radius) var(--radius) 0 0;
  }
  .content {
    display: grid;
    gap: 8px;
    padding: 14px 16px;
  }
  h2 {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
    font-size: 16px;
    line-height: 1.35;
  }
  .rest {
    margin-top: 4px;
    color: var(--text-muted);
  }
  .body {
    min-width: 0;
    font-size: 14px;
  }
  .body :global(a) {
    position: relative;
  }
  .body :global(input:enabled) {
    position: relative;
    cursor: pointer;
  }
  /* The box is small, the place to hit is not. */
  .body :global(input:enabled::before) {
    position: absolute;
    inset: -4px -8px;
    content: '';
  }
  .empty,
  .file {
    color: var(--text-muted);
    font-size: 14px;
  }
  .warning {
    display: flex;
    gap: 8px;
    color: var(--danger);
    font-size: 14px;
  }
  /* On a touch screen the buttons are only in the open note. */
  .actions {
    display: none;
  }
  @media (max-width: 599px) {
    /* One card must not fill the whole screen. */
    img {
      max-height: 60svh;
    }
    .content {
      padding: 12px;
    }
  }
  @media (pointer: coarse) {
    /* A long press selects the card, not a word on it. */
    article {
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
    }
    /* The whole row on the left belongs to the box, up to the edge of the card. */
    .body :global(input:enabled::before) {
      inset: -6px -10px -6px -12px;
    }
    .body :global(.tasks input) {
      width: 18px;
      height: 18px;
      margin-top: 6px;
    }
    .body :global(.tasks > li > div > p) {
      padding: 4.5px 0;
    }
  }
  /* With a mouse they hang below the card, so they take no space until they are needed. */
  @media (hover: hover) {
    article:is(:hover, :focus-within, .selecting) .select {
      display: grid;
    }
    .actions {
      display: block;
      position: absolute;
      top: 100%;
      right: -1px;
      left: -1px;
      padding: 0 8px 4px;
      border: 1px solid var(--border-strong);
      border-top: 0;
      border-radius: 0 0 var(--radius) var(--radius);
      background: var(--surface);
      opacity: 0;
      pointer-events: none;
    }
    /*
     * Only one card shows them, otherwise they would cover each other: the one with an open menu,
     * then the one under the mouse, then the one reached by keyboard. None while cards are selected.
     */
    article:not(.selecting):has(:global(:popover-open)),
    :global(.grid:not(:has(> article :popover-open))) > article:not(.selecting):hover,
    :global(.grid:not(:has(> article:hover, > article :popover-open)))
      > article:not(.selecting):has(:global(:focus-visible)) {
      z-index: 1;
      border-color: var(--border-strong);
      border-bottom-color: transparent;
      border-radius: var(--radius) var(--radius) 0 0;

      .actions {
        opacity: 1;
        pointer-events: auto;
      }
    }
  }
</style>
