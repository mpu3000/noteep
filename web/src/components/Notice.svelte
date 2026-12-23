<script lang="ts">
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import Icon from './Icon.svelte'
</script>

<div role="status">
  {#if session.notice}
    <p>{session.notice}</p>
    {#if session.noticeAction}
      <button
        class="action"
        onclick={() => {
          session.noticeAction!.run()
          session.notify('')
        }}
      >
        {session.noticeAction.label}
      </button>
    {/if}
    <button class="icon" aria-label={t('close')} onclick={() => session.notify('')}>
      <Icon name="close" />
    </button>
  {/if}
</div>

<style>
  div {
    position: fixed;
    right: 16px;
    bottom: var(--notice-bottom, 16px);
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
  .action {
    font-weight: 600;
    text-decoration: underline;
  }
  /* The colors are swapped here, so the usual ones would not be visible. */
  button:hover {
    background: color-mix(in srgb, var(--surface) 20%, transparent);
  }
  button:focus-visible {
    outline-color: var(--surface);
  }
</style>
