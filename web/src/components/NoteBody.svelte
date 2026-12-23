<script lang="ts">
  import { cubicInOut } from 'svelte/easing'
  import { flip } from 'svelte/animate'
  import {
    isSafeUrl,
    parseMarkdown,
    type Block,
    type InlineNode,
    type ListItem,
  } from '../editor/markdown.ts'
  import { taskItems, taskText } from '../editor/tasks.ts'
  import { t } from '../i18n.ts'

  /** Read-only note text without images, a card shows the first one by itself. Built from parsed nodes, so no HTML from a note ever gets to the page. */
  interface Props {
    body: string
    /** Without it checklists are only for reading. Returns false when nothing changed. */
    ontoggle?: (index: number, text: string) => boolean
  }
  let { body, ontoggle }: Props = $props()

  const doc = $derived(parseMarkdown(body))
  const tasks = $derived(taskItems(doc))
  const move = {
    duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350,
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
  const has = (node: InlineNode, type: string) => node.marks?.some((mark) => mark.type === type)
  const href = (node: InlineNode) => {
    const url = node.marks?.find((mark) => mark.type === 'link')?.attrs?.href
    return url && isSafeUrl(url) ? url : null
  }
</script>

{#snippet styled(node: InlineNode)}
  <span class={{ bold: has(node, 'bold'), italic: has(node, 'italic') }}>{node.text}</span>
{/snippet}

{#snippet inline(nodes: InlineNode[] | undefined)}
  {#each nodes ?? [] as node, index (index)}{#if node.type === 'hardBreak'}<br
      />{:else if href(node)}<a href={href(node)} target="_blank" rel="noopener noreferrer">
        {@render styled(node)}
      </a>{:else}{@render styled(node)}{/if}{/each}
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
            if (ontoggle?.(tasks.indexOf(item), taskText(item))) return
            event.currentTarget.checked = item.attrs!.checked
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
    {:else if block.type !== 'image'}
      <ul class={{ tasks: block.type === 'taskList' }}>{@render items(block.content)}</ul>
    {/if}
  {/each}
{/snippet}

<div class="note-text">{@render blocks(doc.content)}</div>
