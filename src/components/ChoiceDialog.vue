<script setup>
import { useI18n } from 'vue-i18n';
import ModalDialog from '@/components/ModalDialog.vue';
import { arrowsBetween } from '@/lib/focus';

// A choice in a centered confirm box (Merge down: exactly or into the picture; Bake under CGA/VGA:
// keep full color or lock to the palette). choices: [{ id, title, text?, note?, costs? }]: note a warning under the choice
// (opening over unsaved changes), costs what the choice gives up, one line each, listed under "You give up:". The first
// is focused, the second accented as the alternative; choosing emits its id. Up and Down move between the choices and
// Cancel. help: the Help article its buttons lead to (data-help), as ModalDialog's Teleport passes no attributes on.
const props = defineProps({
  title: { type: String, required: true },
  sub: { type: String, required: true },
  choices: { type: Array, required: true },
  cancel: { type: String, default: null }, // Cancel's words, when not Cancel
  help: { type: String, default: null },
});
const emit = defineEmits(['choose', 'cancel']);
const { t } = useI18n();
const arrows = (event) => arrowsBetween(event, event.currentTarget.closest('dialog').querySelectorAll('button'));
</script>

<template>
  <ModalDialog :title="props.title" :sub="props.sub" @cancel="emit('cancel')">
    <button
        v-for="(choice, i) in props.choices"
        :key="choice.id"
        class="choice"
        :class="{ alternative: i === 1 }"
        :data-help="props.help"
        @click="emit('choose', choice.id)"
        @keydown="arrows"
    >
      <b>{{ choice.title }}</b>
      <span v-if="choice.text">{{ choice.text }}</span>
      <span v-if="choice.note" class="warn">{{ choice.note }}</span>
      <span v-if="choice.costs?.length" class="warn">
        {{ t('common.youGiveUp') }}
        <span v-for="cost in choice.costs" :key="cost" class="cost">{{ cost }}</span>
      </span>
    </button>
    <div class="actions">
      <button class="cancel" :data-help="props.help" @click="emit('cancel')" @keydown="arrows">{{ props.cancel ?? t('common.cancel') }}</button>
    </div>
  </ModalDialog>
</template>

<style scoped src="./dialogActions.css"></style>
<style scoped>
button.choice {
  display: block;
  width: 100%;
  margin: 0 0 10px;
  padding: 12px 14px;
  text-align: left;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  line-height: 1.4;
}

button.choice:hover,
button.choice:focus-visible {
  border-color: var(--accent);
}

button.choice b {
  display: block;
  margin-bottom: 2px;
  font-size: var(--ui-15, 15px);
}

button.choice span {
  color: var(--text-muted);
  font-size: var(--ui-13, 13px);
}

button.choice.alternative {
  border-color: var(--accent);
}

button.choice.alternative b {
  color: var(--accent-hot);
}

span.warn {
  display: block;
  margin-top: 6px;
  color: #ffcf6e !important;
  font-size: var(--ui-12, 12px) !important;
}

span.cost {
  display: list-item; /* a list in a button, which can't hold a <ul> */
  margin-left: 16px;
  color: inherit !important;
  font-size: inherit !important;
}
</style>
