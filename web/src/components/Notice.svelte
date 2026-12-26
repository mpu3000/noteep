<script lang="ts">
  import { fade, fly } from 'svelte/transition'
  import { t } from '../i18n.ts'
  import { duration } from '../motion.ts'
  import { session } from '../session.svelte.ts'
  import Icon from './Icon.svelte'
</script>

<div role="status">
  {#if session.notice}
    <div
      class="notice"
      in:fly={{ y: 12, duration: duration(150) }}
      out:fade={{ duration: duration(100) }}
    >
      <p>{session.notice}</p>
      {#if session.noticeAction}
        <button class="action" onclick={() => session.runNoticeAction()}>
          {session.noticeAction.label}
        </button>
      {/if}
      <button class="icon" aria-label={t('close')} onclick={() => session.notify('')}>
        <Icon name="close" />
      </button>
    </div>
  {/if}
</div>

<style>
  [role='status'] {
    position: fixed;
    right: 16px;
    bottom: calc(var(--covered, 0px) + var(--notice-bottom, 4px + var(--bottom)));
    left: 16px;
    z-index: 3;
    max-width: 480px;
    margin: 0 auto;
  }
  .notice {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 10px 10px 16px;
    border-radius: var(--radius);
    background: var(--text);
    color: var(--surface);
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
