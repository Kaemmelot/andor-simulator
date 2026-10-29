<script lang="ts">
  import { m } from '../i18n';

  /**
   * The two notices history owns (spec §13.7): the persistent *Viewing «name»* banner with its
   * read-only and dropped-field messages, and the version-mismatch notice. The latter keys off
   * the version that COMPUTED the numbers (spec §14.5), names both versions, and is informational —
   * it never says the stored numbers are wrong.
   */
  let {
    viewingName,
    viewingVersion,
    readOnly,
    warnings,
    statsVersion,
    appVersion,
    onReturnToLive,
    onRerun,
  }: {
    /** `null` when the live battle is on screen. */
    viewingName: string | null;
    viewingVersion: string;
    readOnly: boolean;
    warnings: readonly string[];
    /** `aggregate.appVersion`, or `null` when there are no numbers. */
    statsVersion: string | null;
    appVersion: string;
    onReturnToLive: () => void;
    onRerun: () => void;
  } = $props();
</script>

{#if viewingName !== null}
  <div role="status" class="notice flex flex-col gap-1">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <strong>{m.viewing_banner({ name: viewingName })}</strong>
      <button type="button" class="selector-tab" onclick={onReturnToLive}>
        {m.viewing_back_to_live()}
      </button>
    </div>
    {#if readOnly}
      <p>{m.viewing_read_only({ version: viewingVersion })}</p>
    {/if}
    {#if warnings.length > 0}
      <p>{m.viewing_dropped({ what: warnings.join('; ') })}</p>
    {/if}
  </div>
{/if}

{#if statsVersion !== null && statsVersion !== appVersion}
  <div role="note" class="notice flex flex-wrap items-center justify-between gap-2">
    <p>{m.version_notice({ stored: statsVersion, current: appVersion })}</p>
    <button type="button" class="selector-tab" onclick={onRerun}>{m.version_notice_rerun()}</button>
  </div>
{/if}

<style>
  .notice {
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel-2);
    padding: 0.5rem;
    font-size: var(--text-sm);
  }
</style>
