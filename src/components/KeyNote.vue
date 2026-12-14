<script setup>
import { useI18n } from 'vue-i18n';
import { keyLabel } from '@/lib/keymap';

// What a key pressed for a command came to (useKeyListening's note), under its row: the commands it's taken by, with Swap
// and Cancel, or why it was refused, with OK.
const props = defineProps({
  note: { type: Object, required: true },
  names: { type: Function, required: true },
  refusedWords: { type: Function, required: true },
});
const emit = defineEmits(['swap', 'dismiss']);
const { t } = useI18n();
</script>

<template>
  <div class="key-note" :class="{ clash: props.note.clashes }" role="alert">
    <i18n-t v-if="props.note.clashes" keypath="preferences.keys.clash" tag="span">
      <template #key><b>{{ keyLabel(props.note.key) }}</b></template>
      <template #command><b>{{ props.names(props.note.clashes) }}</b></template>
    </i18n-t>
    <span v-else>{{ props.refusedWords(props.note) }}</span>
    <span class="note-actions">
      <template v-if="props.note.clashes">
        <button type="button" class="primary" @click="emit('swap')">{{ t('preferences.keys.swap') }}</button>
        <button type="button" @click="emit('dismiss')">{{ t('common.cancel') }}</button>
      </template>
      <button v-else type="button" @click="emit('dismiss')">{{ t('preferences.keys.ok') }}</button>
    </span>
  </div>
</template>

<style scoped>
div.key-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 4px 0;
  padding: 8px 12px;
  border: 1px solid var(--danger, #e5484d);
  border-radius: 6px;
}
div.key-note.clash {
  border-color: var(--warning, #f5a524);
}
span.note-actions {
  display: flex;
  gap: 8px;
}
</style>
