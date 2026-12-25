<script lang="ts">
  import type { User } from '../../../shared/types.ts'
  import { t } from '../i18n.ts'
  import { hrefTo } from '../route.svelte.ts'
  import { session } from '../session.svelte.ts'
  import Icon from './Icon.svelte'
  import Popover from './Popover.svelte'
  import ThemePicker from './ThemePicker.svelte'

  interface Props {
    user: User
    onusers: () => void
  }
  let { user, onusers }: Props = $props()
</script>

<Popover icon="person" label={t('accountOf', { name: user.username })} text={user.username}>
  {#snippet children(close)}
    <div class="theme"><ThemePicker /></div>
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
  /* All three have the same width, so they need no space around the text. */
  .theme :global(label) {
    flex-basis: 0;
  }
  .theme :global(label span) {
    padding-inline: 0;
  }
  .theme {
    margin-bottom: 4px;
  }
</style>
