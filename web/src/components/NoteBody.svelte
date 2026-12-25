<script lang="ts">
  import { attachmentUrl, parseAttachmentPath } from '../../../shared/attachments.ts'
  import { cubicInOut } from 'svelte/easing'
  import { flip } from 'svelte/animate'
  import { tick } from 'svelte'
  import {
    isSafeUrl,
    parseMarkdown,
    type Block,
    type Doc,
    type ImageBlock,
    type InlineNode,
    type ListItem,
  } from '../editor/markdown.ts'
  import { taskItems, taskText } from '../editor/tasks.ts'
  import { t } from '../i18n.ts'
  import { duration } from '../motion.ts'
  import { strike } from '../strike.ts'
  import { splitByMatches, type Part } from '../search.ts'
  import Highlight from './Highlight.svelte'

  /** Read-only note text. Built from parsed nodes, so no HTML from a note ever gets to the page. */
  interface Props {
    body: string | Doc
    /** A card shows the first image by itself, so there they are left out. */
    images?: boolean
    /** Words of a search to highlight, from `searchWords`. */
    words?: string[]
    /** Without it checklists are only for reading. Returns false when nothing changed. */
    ontoggle?: (index: number, text: string) => boolean
  }
  let { body, images = false, words = [], ontoggle }: Props = $props()

  const doc = $derived(typeof body === 'string' ? parseMarkdown(body) : body)
  const tasks = $derived(taskItems(doc))
  const move = {
    duration: () => duration(350),
    easing: cubicInOut,
  }
  /** Items are recognized by their content, so that a moved one slides to its new place. */
  const withKeys = (list: ListItem[]) => {
    const seen = new Map<string, number>()
    return list.map((item) => {
      const content = JSON.stringify(item.content)
      const count = seen.get(content) ?? 0
      seen.set(content, count + 1)
      return { item, key: `${count} ${content}` }
    })
  }
  const imageUrl = ({ attrs }: ImageBlock) => {
    const ref = parseAttachmentPath(attrs.src)
    return ref && attachmentUrl(ref)
  }
  const withParts = (nodes: InlineNode[]) => {
    const parts = splitByMatches(
      nodes.map((node) => node.text ?? '\n'),
      words,
    )
    return nodes.map((node, index) => ({ node, parts: parts[index]! }))
  }
  const has = (node: InlineNode, type: string) => node.marks?.some((mark) => mark.type === type)
  const href = (node: InlineNode) => {
    const url = node.marks?.find((mark) => mark.type === 'link')?.attrs?.href
    return url && isSafeUrl(url) ? url : null
  }
</script>

{#snippet styled(node: InlineNode, parts: Part[])}
  <span class={{ bold: has(node, 'bold'), italic: has(node, 'italic') }}>
    <Highlight {parts} />
  </span>
{/snippet}

{#snippet inline(nodes: InlineNode[] | undefined)}
  {#each withParts(nodes ?? []) as { node, parts }, index (index)}{#if node.type === 'hardBreak'}<br
      />{:else if href(node)}<a href={href(node)} target="_blank" rel="noopener noreferrer">
        {@render styled(node, parts)}
      </a>{:else}{@render styled(node, parts)}{/if}{/each}
{/snippet}

{#snippet items(list: ListItem[])}
  {#each withKeys(list) as { item, key } (key)}
    <li class={{ checked: item.attrs?.checked }} animate:flip={move}>
      {#if item.attrs}
        <input
          type="checkbox"
          aria-label={taskText(item) || t('taskList')}
          checked={item.attrs.checked}
          disabled={!ontoggle}
          onchange={(event) => {
            const box = event.currentTarget
            if (!ontoggle?.(tasks.indexOf(item), taskText(item))) {
              box.checked = item.attrs!.checked
            } else if (box.checked) {
              void tick().then(() => strike(box.nextElementSibling?.firstElementChild))
            }
          }}
        />
      {/if}
      <div>{@render blocks(item.content)}</div>
    </li>
  {/each}
{/snippet}

{#snippet blocks(list: Block[])}
  {#each list as block, index (index)}
    {#if block.type === 'paragraph'}
      <p>{@render inline(block.content)}</p>
    {:else if block.type === 'orderedList'}
      <ol start={block.attrs?.start}>{@render items(block.content)}</ol>
    {:else if block.type === 'image'}
      {#if images}<img src={imageUrl(block)} alt={block.attrs.alt || t('image')} />{/if}
    {:else}
      <ul class={{ tasks: block.type === 'taskList' }}>{@render items(block.content)}</ul>
    {/if}
  {/each}
{/snippet}

<div class="note-text">{@render blocks(doc.content)}</div>
