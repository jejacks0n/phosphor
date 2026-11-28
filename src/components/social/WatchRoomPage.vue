<script setup>
import { ref, computed, nextTick, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoomStore } from '@/store/RoomStore';
import { ANSI_ZOOM_MAX, ANSI_ZOOM_MIN } from '@/lib/zoom';
import RoomArt from './RoomArt.vue';

// The room you watch: the host's art with the part they're looking at (tracked until you look around;
// the tag on the host's box tracks again). Following an artist instead (the chat panel's list is where to
// choose), it's their view and box. Its name, who hosts it, their welcome and Exit are at the top of the chat
// panel. Until the
// room's name comes from the host, the heading says how joining is going; once it's the name it's for
// screen readers only (the panel shows it). A status region always there says how joining is going for
// screen readers. A private room asks for its password here. With the host's art already on the page,
// waiting and connecting mean the host is coming back (a reload of theirs), and the art stays, dimmed.
const room = useRoomStore();
const { t } = useI18n();

const statusWords = computed(() => ({
  joining: t('social.watch.joining'),
  connecting: t('social.watch.joining'),
  asked: t('social.watch.waitingToBeLetIn'),   // desktop: every join waits for the host's yes
  waiting: t('social.watch.waiting'),
  password: t('social.watch.needsPassword'),
  failed: t('social.watch.failed'),
}));
const coming = computed(() => !!room.art && (room.status === 'waiting' || room.status === 'connecting'));
const said = computed(() => (coming.value ? t('social.watch.hostReconnecting') : statusWords.value[room.status] ?? null));
const name = computed(() => room.room?.name || null);

// A try takes the form (and the focused Join) away: focus waits on the heading, and goes back to the
// password, selected, if it was wrong.
const password = ref('');
const headingRef = useTemplateRef('heading'), passwordRef = useTemplateRef('passwordInput');
const join = () => {
  headingRef.value.focus();
  room.join(room.id, { password: password.value });
};
watch(() => room.status === 'password' && room.passwordWrong, async (wrong) => {
  if (!wrong) return;
  await nextTick();
  passwordRef.value?.focus();
  passwordRef.value?.select();
});
// Asked for its password, focus left with what was pressed (the link's Join) waits on the heading.
watch(() => room.status === 'password', async (asking) => {
  if (!asking) return;
  await nextTick();
  if (document.activeElement === document.body) headingRef.value?.focus();
}, { immediate: true });
const lookAround = () => { if (room.tracking) room.setTracking(false); };
// The zoom's buttons go by quarters, from wherever a pinch left it.
const zoomOut = () => room.setArtZoom((Math.ceil(room.artZoom * 4) - 1) / 4);
const zoomIn = () => room.setArtZoom((Math.floor(room.artZoom * 4) + 1) / 4);
</script>

<template>
  <div class="watch-room">
    <h2 ref="heading" tabindex="-1" :class="{ unseen: name }">{{ name ?? said }}</h2>
    <p class="status" :class="{ unseen: !name || !said }" role="status">{{ said }}</p>
    <form v-if="room.status === 'password'" @submit.prevent="join">
      <label>{{ t('social.watch.password') }} <input ref="passwordInput" v-model="password" type="password" autocomplete="off" required></label>
      <p v-if="room.passwordWrong" class="error" role="alert">{{ t('social.watch.wrongPassword') }}</p>
      <button class="primary" type="submit">{{ t('social.watch.join') }}</button>
    </form>
    <div v-if="room.art" class="art" :class="{ stale: coming }">
      <RoomArt :art="room.art" :host-view="room.followedView" :tracking="room.tracking" :zoom="room.artZoom" :host="room.followedName || null" :show-box="room.showBox" :others="room.otherBoxes" @zoom="room.setArtZoom" @fit="room.fitArt" @look-around="lookAround" @track="room.setTracking(true)" @looking-at="room.lookingAt = $event" />
      <div class="zoom" role="group" :aria-label="t('social.watch.zoomAria')">
        <button :aria-label="t('social.watch.zoomOutAria')" :disabled="room.artZoom <= ANSI_ZOOM_MIN" @click="zoomOut">−</button>
        <span>{{ Math.round(room.artZoom * 100) }}%</span>
        <button :aria-label="t('social.watch.zoomInAria')" :disabled="room.artZoom >= ANSI_ZOOM_MAX" @click="zoomIn">+</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
div.watch-room {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
  box-sizing: border-box;
  padding: 16px;
  font-size: var(--ui-12, 12px);
  color: var(--text-dim);
}

h2 {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--ui-16, 16px);
  font-weight: 600;
  color: var(--text);
}
p.status {
  margin: 0;
  color: var(--text-muted);
}
.unseen {   /* for screen readers only */
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 300px;
}
label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-weight: 500;
}
p.error {
  margin: 0;
  color: var(--danger);
}
form button {
  align-self: flex-start;
}

div.art {
  position: relative;
  user-select: none;
  -webkit-user-select: none;
  flex: 1;
  min-height: 0;
  border: 1px solid var(--border);
  border-radius: 6px;
  overflow: hidden;
}
div.art.stale {   /* the host's art as it was: nothing new until they're back */
  opacity: 0.5;
}
div.zoom {   /* past the art's scrollbars */
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-1);
  font: var(--ui-11, 11px) var(--ui-mono-font-family, "JetBrains Mono", monospace);
}
div.zoom span {
  width: 4ch;
  text-align: center;
}
div.zoom button {
  width: 22px;
  height: 22px;
  padding: 0;
}
</style>
