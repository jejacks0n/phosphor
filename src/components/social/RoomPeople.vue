<script setup>
import { ref, nextTick, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoomStore } from '@/store/RoomStore';
import { useDrawingStore } from '@/store/DrawingStore';
import UserName from './UserName.vue';
import DropdownMenu from '@/components/DropdownMenu.vue';
import ModalDialog from '@/components/ModalDialog.vue';
import ReportDialog from './ReportDialog.vue';
import MakeHostDialog from './MakeHostDialog.vue';
import { vMore } from '@/lib/vMore';

// Who is here, under the host's chat header: "N here" (those connected), folded or open for as long as
// the room lasts. The list is every watcher, one still connecting too. A member's ⋯ menu: Make artist (then
// Withdraw invitation, or Back to watching and, while connected, Make host (on desktop, once their own room service answered), which asks first), Remove for this
// session, Block from my rooms, which asks first (not on desktop), and Report (when you may report, and haven't reported them in this room). Cancel (or Escape) puts
// focus back on the ⋯ button the menu came from, or on the "N here" button when that member has left.
// A watcher's is a list of who to follow, when there's more than the host: Follow on each row (pressed for the one
// followed), and Show everyone and Show box under it. Nothing shows while the host is the only one to follow.
const DESKTOP = import.meta.env.VITE_DESKTOP === '1';   // no Block: Remove is all there is
const { t } = useI18n();
const room = useRoomStore(), drawing = useDrawingStore();

const menuTrigger = (event) => event.currentTarget.closest('.dropdown').querySelector('.dropdown-trigger');   // the ⋯ a menu item is under
const blocking = ref(null);   // { watcher, trigger }
const askToBlock = (watcher, event) => {
  blocking.value = { watcher, trigger: menuTrigger(event) };
};
const toggle = useTemplateRef('toggle');
// Focus goes back once the dialog's gone: while it's up, the rest can't take focus.
const focusBack = async (trigger) => {
  await nextTick();
  (trigger.isConnected ? trigger : toggle.value).focus();
};
const cancelBlock = () => {
  const { trigger } = blocking.value;
  blocking.value = null;
  focusBack(trigger);   // after: nextTick waits for the render that takes the dialog away
};
const reporting = ref(null);   // { name, sub, trigger }
const opened = ref(0);         // each Report opens a new dialog, even for the same person
const askToReport = (watcher, event) => {
  reporting.value = { name: watcher.name, sub: watcher.sub, trigger: menuTrigger(event) };
  opened.value++;
};
const handing = ref(null);     // { name, sub, trigger }
const askToMakeHost = (watcher, event) => {
  handing.value = { name: watcher.name, sub: watcher.sub, trigger: menuTrigger(event) };
};
const cancelMakeHost = () => {
  const { trigger } = handing.value;
  handing.value = null;
  focusBack(trigger);
};
const confirmMakeHost = () => {
  const { sub } = handing.value;
  handing.value = null;
  drawing.makeHost(sub);
};
const confirmBlock = async () => {
  const { watcher } = blocking.value;
  blocking.value = null;
  await room.block(watcher);
};
</script>

<template>
  <section v-if="room.role === 'host'" data-help="hosting" class="people">
    <button ref="toggle" class="link here" :aria-expanded="room.peopleOpen" @click="room.peopleOpen = !room.peopleOpen">
      {{ t('social.people.hereCount', { count: room.hereNow }) }}
      <svg class="chevron" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" aria-hidden="true"><path d="M201.4 342.6c12.5 12.5 32.8 12.5 45.3 0l160-160c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L224 274.7 86.6 137.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l160 160z"/></svg>
    </button>
    <ul v-more v-if="room.peopleOpen" :aria-label="t('social.people.whoIsHereAria')">
      <li v-for="watcher in room.watchers" :key="watcher.peer">
        <UserName class="name" :name="watcher.name" :sub="watcher.sub" />
        <span v-if="watcher.guest" class="tag">{{ t('common.guest') }}</span>
        <span v-else-if="room.muted.includes(watcher.sub)" class="tag">{{ t('common.muted') }}</span>
        <span v-if="drawing.artists.includes(watcher.sub)" class="tag">{{ t('common.artist') }}</span>
        <span v-else-if="drawing.invited.includes(watcher.sub)" class="tag">{{ t('common.invited') }}</span>
        <span v-if="!watcher.connected || !drawing.artists.includes(watcher.sub)" class="what">{{ !watcher.connected ? t('social.people.connecting') : watcher.tracking ? t('social.people.tracking') : t('social.people.lookingAround') }}</span>
        <DropdownMenu v-if="watcher.guest && room.room?.allowGuests === false" :label="t('social.people.moreFor', { name: watcher.name })">
          <template #trigger><span aria-hidden="true">⋯</span></template>
          <button @click="room.remove(watcher.peer)">{{ t('social.people.kick') }}</button>
        </DropdownMenu>
        <DropdownMenu v-else-if="!watcher.guest" :label="t('social.people.moreFor', { name: watcher.name })">
          <template #trigger><span aria-hidden="true">⋯</span></template>
          <button v-if="drawing.artists.includes(watcher.sub) && watcher.connected && room.canBeHost(watcher.sub)" data-help="drawing-together" :disabled="drawing.paused" :title="drawing.paused ? t('social.people.notWhilePaused') : undefined" :data-off-reason="drawing.paused ? '' : undefined" @click="askToMakeHost(watcher, $event)">{{ t('social.people.makeHost') }}</button>
          <button v-if="drawing.artists.includes(watcher.sub)" data-help="drawing-together" @click="drawing.backToWatching(watcher.sub)">{{ t('social.people.backToWatching') }}</button>
          <button v-else-if="drawing.invited.includes(watcher.sub)" data-help="drawing-together" @click="drawing.withdraw(watcher.sub)">{{ t('social.people.withdrawInvitation') }}</button>
          <button v-else-if="watcher.connected" data-help="drawing-together" :disabled="!!drawing.artistsFull" :title="drawing.artistsFull ?? undefined" :data-off-reason="drawing.artistsFull ? '' : undefined" @click="drawing.invite(watcher.sub)">{{ t('social.people.makeArtist') }}</button>
          <button @click="room.remove(watcher.peer)">{{ t('social.people.kickSession') }}</button>
          <button v-if="room.muted.includes(watcher.sub)" @click="room.mute(watcher.sub, false)">{{ t('social.people.unmute') }}</button>
          <button v-else :title="t('social.people.muteTitle')" @click="room.mute(watcher.sub, true)">{{ t('social.people.mute') }}</button>
          <button v-if="!DESKTOP" data-help="blocking-reporting" @click="askToBlock(watcher, $event)">{{ t('social.people.blockFuture') }}</button>
          <button v-if="room.canReport && !room.reported.includes(watcher.sub)" data-help="blocking-reporting" @click="askToReport(watcher, $event)">{{ t('social.people.report') }}</button>
        </DropdownMenu>
      </li>
    </ul>

    <ModalDialog v-if="blocking" :title="t('social.people.blockTitle', { name: blocking.watcher.name })"
        :sub="t('social.people.blockSub')" @cancel="cancelBlock">
      <div data-help="blocking-reporting" class="actions">
        <button autofocus @click="cancelBlock">{{ t('common.cancel') }}</button>
        <button class="danger" @click="confirmBlock">{{ t('social.people.blockConfirm') }}</button>
      </div>
    </ModalDialog>
    <ReportDialog v-if="reporting" :key="opened" v-bind="reporting" @done="reporting = null" />
    <MakeHostDialog v-if="handing" :name="handing.name" @confirm="confirmMakeHost" @cancel="cancelMakeHost" />
  </section>
  <section v-else-if="room.canFollow" data-help="watching" class="people follow">
    <ul v-more :aria-label="t('social.people.whoToFollowAria')">
      <li v-for="person in room.followable" :key="person.sub">
        <UserName class="name" :name="person.name" :sub="person.sub" />
        <span v-if="person.host" class="tag">{{ t('common.host') }}</span>
        <button
            class="link follow-person"
            :aria-label="t('social.people.followAria', { name: person.name })"
            :aria-pressed="room.following === person.sub"
            @click="room.follow(person.sub)"
        >{{ room.following === person.sub ? t('social.people.following') : t('social.people.follow') }}</button>
      </li>
    </ul>
    <label><input type="checkbox" :checked="room.showEveryone" @change="room.setShowEveryone($event.target.checked)"> {{ t('social.people.showEveryone') }}</label>
    <label><input type="checkbox" :checked="room.showBox" @change="room.setShowBox($event.target.checked)"> {{ t('social.people.showBox') }}</label>
  </section>
</template>

<style scoped src="../dialogActions.css"></style>
<style scoped>
section.people {
  border-bottom: 1px solid var(--border);
}
button.here {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  width: 100%;
  text-align: left;
}
svg.chevron {   /* as the charset field's: down while folded, up once open */
  flex: none;
  width: 11px;
  height: 11px;
  fill: currentColor;
  transition: transform 0.15s ease;
}
button.here[aria-expanded='true'] svg.chevron {
  transform: rotate(180deg);
}
@media (prefers-reduced-motion: reduce) {
  svg.chevron {
    transition: none;
  }
}
ul {
  max-height: 160px;
  margin: 0;
  padding: 0 12px 6px;
  overflow-y: auto;
  list-style: none;
}
li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
}
span.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  color: var(--text);
}
span.tag {
  padding: 0 6px;
  border-radius: 10px;
  font-size: var(--ui-10, 10px);
  color: var(--text-muted);
  border: 1px solid var(--border-light);
}
button.follow-person[aria-pressed='true'] {
  color: var(--text-muted);
  cursor: default;
}
section.follow label {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 12px;
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
}
span.what {
  font-size: var(--ui-11, 11px);
  color: var(--text-faint);
  white-space: nowrap;
}
</style>
