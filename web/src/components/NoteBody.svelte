<script lang="ts">
  import {
    isSafeUrl,
    parseMarkdown,
    type Block,
    type InlineNode,
    type ListItem,
  } from '../editor/markdown.ts'

  /** Read-only note text without images, a card shows the first one by itself. Built from parsed nodes, so no HTML from a note ever gets to the page. */
  let { body }: { body: string } = $props()

  const doc = $derived(parseMarkdown(body))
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
  {#each list as item, index (index)}
    <li class={{ checked: item.attrs?.checked }}>
      {#if item.attrs}
        <input type="checkbox" checked={item.attrs.checked} disabled />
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
