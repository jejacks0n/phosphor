<script setup>
import { ref, computed, nextTick, onUnmounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoomStore } from '@/store/RoomStore';
import { useSocialStore } from '@/store/SocialStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { REASONS } from '@/social/chat';
import ModalDialog from '@/components/ModalDialog.vue';

// Report a person, for a message (messageId) or from the host's N here, or with `room` the room itself, from
// inside it (beside Exit) or from its lobby card: one reason, required. Sent, the
// dialog gives way to "Reported" for a few seconds (in a status line that's there from the start, so it's
// read out); one that can't be sent leaves the dialog as it is.
// Cancel, Escape and the backdrop send nothing; while a room report makes its picture, they wait. Focus goes back to `trigger`, or (that gone, as a message's
// Report is once you've reported them) to `back`, else the "N here" button or the messages.
const { t } = useI18n();
const props = defineProps({
  name: { type: String, default: null },
  sub: { type: String, default: null },
  messageId: { type: String, default: null },
  room: { type: Object, default: null },   // { id, from: 'inside' | 'lobby' }: a report of the room
  trigger: { default: null },   // the element that opened it
  back: { default: null },      // where focus goes when the trigger has gone
});
const emit = defineEmits(['done']);
const roomStore = useRoomStore(), social = useSocialStore(), workspace = useWorkspaceStore();

// A legal page closing gives focus back to its link.
let opener = null;
function read(page, event) {
  opener = event.currentTarget;
  workspace.legalPage = page;
}
watch(() => workspace.legalPage, (page) => { if (!page) opener?.focus(); }, { flush: 'post' }); // the legal page gone: while it's up, what's under it can't take focus
const SHOWN_MS = 4000;

const title = computed(() => (props.room ? t('social.report.titleRoom') : t('social.report.titlePerson', { name: props.name })));
const says = computed(() => (!props.room ? t('social.report.subMessage')
  : props.room.from === 'inside' ? t('social.report.subRoomInside')
    : t('social.report.subRoomLobby')));

const reason = ref(null);
const sent = ref(false);
const sending = ref(false);
let timer = null;
onUnmounted(() => clearTimeout(timer));

// Once the dialog's gone (done takes it away): while it's up, the rest can't take focus.
const focusBack = () => nextTick(() => (props.trigger?.isConnected ? props.trigger : props.back ?? document.querySelector('.chat button.here, .chat [role=log]'))?.focus());
const cancel = () => {
  if (sending.value) return;
  emit('done');
  focusBack();   // after: nextTick waits for the render that done asks for
};
const send = () => (!props.room ? roomStore.report({ sub: props.sub, messageId: props.messageId, reason: reason.value })
  : props.room.from === 'inside' ? roomStore.reportRoom(reason.value)
    : social.reportRoom(props.room.id, reason.value));
function reported(ok) {
  if (!ok) return;
  sent.value = true;
  nextTick(focusBack);   // once the Report it came from is gone (you reported them)
  timer = setTimeout(() => emit('done'), SHOWN_MS);
}
function report() {
  if (sent.value || sending.value) return;
  const result = send();
  if (!(result instanceof Promise)) return reported(result);
  sending.value = true;   // reportRoom from inside waits for its picture
  result.then((ok) => {
    sending.value = false;
    reported(ok);
  });
}
</script>

<template>
  <Teleport to="body">
    <p class="reported" role="status">{{ sent ? t('social.report.thanks') : '' }}</p>
  </Teleport>
  <ModalDialog v-if="!sent" :title="title" :sub="says" @cancel="cancel">
    <i18n-t keypath="social.report.rules" tag="p" class="rules" data-help="blocking-reporting">
      <template #guidelines>
        <button type="button" class="link inline" @click="read('guidelines', $event)">{{ t('legal.titles.guidelines') }}</button>
      </template>
    </i18n-t>
    <fieldset data-help="blocking-reporting">
      <legend>{{ t('social.report.whatsWrong') }}</legend>
      <label v-for="r in REASONS" :key="r.id"><input v-model="reason" type="radio" name="report-reason" :value="r.id"> {{ r.label }}</label>
    </fieldset>
    <div data-help="blocking-reporting" class="actions">
      <button :disabled="sending" @click="cancel">{{ t('common.cancel') }}</button>
      <button class="danger" :disabled="!reason || sending" @click="report">{{ sending ? t('social.report.reporting') : t('social.report.submit') }}</button>
    </div>
  </ModalDialog>
</template>

<style scoped src="../dialogActions.css"></style>
<style scoped>
p.rules {
  margin: 0 0 12px;
  font-size: var(--ui-13, 13px);
}
button.link.inline {
  padding: 0;
  font: inherit;
  letter-spacing: normal;
  color: var(--accent);
  text-decoration: underline;
}
fieldset {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 14px;
  padding: 0;
  border: 0;
  font-size: var(--ui-13, 13px);
}
legend {
  margin-bottom: 6px;
  padding: 0;
  font-weight: 600;
}
label {
  display: flex;
  align-items: center;
  gap: 8px;
}
p.reported {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 1000;
  margin: 0;
  padding: 12px 18px;
  transform: translate(-50%, -50%);
  background: var(--surface-0);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  color: var(--text);
  font-size: var(--ui-13, 13px);
  box-shadow: 0 20px 40px color-mix(in srgb, var(--shadow) 60%, transparent);
}
p.reported:empty {   /* waiting for its words: there for screen readers, not seen */
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
