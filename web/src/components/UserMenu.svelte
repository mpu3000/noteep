<script lang="ts">
  import { t } from '../i18n.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'
  import Popover from './Popover.svelte'
  import Preference from './Preference.svelte'

  let { notes }: { notes: NotesStore } = $props()

  const { user } = $derived(notes)
</script>

<Popover icon="person" label={t('accountOf', { name: user.username })} text={user.username}>
  {#snippet children(close)}
    <div class="choices">
      {#each ['theme', 'swipe'] as const as name (name)}
        <div class={name}>
          <p>{t(name)}</p>
          <Preference {name} {notes} fill />
        </div>
      {/each}
    </div>
    <button
      class="item"
      onclick={() => {
        close()
        void session.signOut()
      }}
    >
      <Icon name="signOut" />
      {t('logout')}
    </button>
  {/snippet}
</Popover>

<style>
  .choices {
    display: grid;
    gap: 16px;
    min-width: 240px;
    margin-bottom: 4px;
    /* The same edge as the icon below. */
    padding: 8px 8px 14px;
    border-bottom: 1px solid var(--border);
  }
  p {
    margin-bottom: 8px;
    color: var(--text-muted);
    font-size: 13px;
  }
  /* Cards are pulled only by a finger. */
  @media not (pointer: coarse) {
    .swipe {
      display: none;
    }
  }
</style>
