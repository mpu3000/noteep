<script lang="ts">
  import { t } from '../i18n.ts'
  import { hrefTo } from '../route.svelte.ts'
  import { session } from '../session.svelte.ts'
  import type { NotesStore } from '../store/notes.svelte.ts'
  import Icon from './Icon.svelte'
  import Popover from './Popover.svelte'
  import Preference from './Preference.svelte'

  interface Props {
    notes: NotesStore
    onusers: () => void
  }
  let { notes, onusers }: Props = $props()

  const { user } = $derived(notes)
</script>

<Popover icon="person" label={t('accountOf', { name: user.username })} text={user.username}>
  {#snippet children(close)}
    <div class="choices">
      {#each ['theme', 'accent', 'swipe'] as const as name (name)}
        <div class={name}>
          <p>{t(name)}</p>
          <Preference {name} {notes} fill />
        </div>
      {/each}
    </div>
    {#if user.isAdmin}
      <a
        class="item"
        href={hrefTo({ name: 'users' })}
        onclick={() => {
          close()
          onusers()
        }}
      >
        <Icon name="people" />
        {t('users')}
      </a>
    {/if}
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
    gap: 8px;
    margin-bottom: 4px;
    padding: 4px 4px 8px;
    border-bottom: 1px solid var(--border);
  }
  p {
    margin-bottom: 2px;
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
