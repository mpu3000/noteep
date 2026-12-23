<script lang="ts">
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import Icon from './Icon.svelte'
</script>

<div role="status">
  {#if session.notice}
    <p>{session.notice}</p>
    <button class="icon" aria-label={t('close')} onclick={() => session.notify('')}>
      <Icon name="close" />
    </button>
  {/if}
</div>

<style>
  div {
    position: fixed;
    right: 16px;
    bottom: 16px;
    left: 16px;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: 480px;
    margin: 0 auto;
    padding: 10px 10px 10px 16px;
    border-radius: var(--radius);
    background: var(--text);
    color: var(--surface);
  }
  div:empty,
  div:not(:has(p)) {
    display: none;
  }
  p {
    flex: 1;
  }
</style>
