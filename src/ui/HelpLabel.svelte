<script lang="ts">
  import type { HelpTopic } from '../i18n';
  import HelpButton from './HelpButton.svelte';

  /** A form label with its `?` beside it, so a select or input row needs one line, not five. */
  let { for: forId, label, topic }: { for: string; label: string; topic: HelpTopic } = $props();
</script>

<div class="flex items-center gap-2">
  <label for={forId} class="text-sm text-(--color-ink-soft)">{label}</label>
  <HelpButton {topic} {label} />
</div>
