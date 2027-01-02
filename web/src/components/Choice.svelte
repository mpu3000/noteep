<script lang="ts" generics="T extends string">
  interface Props {
    label: string
    options: { value: T; text: string }[]
    value: T
    fill?: boolean
  }
  let { label, options, value = $bindable(), fill = false }: Props = $props()

  // The same choice can be on the page twice, in the menu and in the settings.
  const name = $props.id()
</script>

<div role="radiogroup" aria-label={label} class={{ fill }}>
  {#each options as option (option.value)}
    <label>
      <input type="radio" {name} value={option.value} bind:group={value} />
      <span>{option.text}</span>
    </label>
  {/each}
</div>

<style>
  div {
    display: flex;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  label {
    position: relative;
    flex: 1;
    cursor: pointer;
  }
  label + label {
    border-left: 1px solid var(--border-strong);
  }
  input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  span {
    display: block;
    padding: 7px 14px;
    text-align: center;
    white-space: nowrap;
  }
  /* As wide as the place it is in, with options of the same width. */
  .fill label {
    flex-basis: 0;
  }
  @media (max-width: 599px) {
    span {
      padding-inline: 4px;
    }
  }
  .fill span {
    padding-inline: 0;
    font-size: 14px;
    line-height: 24px;
  }
  /* Follows the rounded border around. */
  label:first-child,
  label:first-child span {
    border-radius: calc(var(--radius) - 1px) 0 0 calc(var(--radius) - 1px);
  }
  label:last-child,
  label:last-child span {
    border-radius: 0 calc(var(--radius) - 1px) calc(var(--radius) - 1px) 0;
  }
  label:hover {
    background: var(--hover);
  }
  input:checked + span {
    background: var(--current);
    color: var(--on-current);
    font-weight: 600;
  }
  input:focus-visible + span {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  @media (pointer: coarse) {
    span {
      padding-block: 10px;
    }
  }
</style>
