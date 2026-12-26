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

<div role="radiogroup" aria-label={label} class={{ fill, many: options.length > 4 }}>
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
  }
  /* As wide as the place it is in, with options of the same width. */
  .fill label {
    flex-basis: 0;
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
  /* In more rows, two in each. An odd one is alone at the beginning. */
  .many {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    overflow: hidden;
  }
  .many label {
    border-left: 0;
  }
  .many label:nth-last-child(odd) {
    border-left: 1px solid var(--border-strong);
  }
  .many label:first-child:nth-last-child(odd) {
    grid-column: 1 / 3;
    border-left: 0;
  }
  .many label:not(:first-child) {
    border-top: 1px solid var(--border-strong);
  }
  .many label:nth-child(2):nth-last-child(odd) {
    border-top: 0;
  }
  .many :is(label, span) {
    border-radius: 0;
  }
  /* A long name can take two lines, the one beside it is then as high. */
  .many span {
    height: 100%;
    align-content: center;
  }
  .many input:focus-visible + span {
    outline-offset: -2px;
  }
  label:hover {
    background: var(--hover);
  }
  input:checked + span {
    background: var(--pressed);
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
