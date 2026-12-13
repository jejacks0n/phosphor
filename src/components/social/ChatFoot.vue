<script setup>
import { ref, computed, watch, nextTick, useTemplateRef, onMounted, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoomStore } from '@/store/RoomStore';
import { useSocialStore } from '@/store/SocialStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { MOST_CHARS, silencedWords } from '@/social/chat';
import UserName from './UserName.vue';
import DropdownMenu from '@/components/DropdownMenu.vue';

// The foot of the chat panel: one bordered box with the message in it and a round send arrow at its
// bottom-right (gray with nothing to send, purple with text). Enter sends, Shift+Enter is a new line,
// and the box grows to 5 lines, then scrolls. A guest is asked to sign in, and a member who hasn't
// confirmed their email to do that; neither can send. While the pass is being swapped (who you are isn't
// known) it holds a blank line's space, so the panel doesn't jump and "Confirm your email" doesn't flash.
// A silenced person gets a notice of until when in place of the box, and the box back (its text kept) when the
// silence ends: a minute-by-minute clock, as a silence can be longer than a timeout can wait.
const DESKTOP = import.meta.env.VITE_DESKTOP === '1';   // no account: your name is changed on the start page, out of a room
const { t } = useI18n();
const room = useRoomStore(), social = useSocialStore(), workspace = useWorkspaceStore();

const text = ref('');
const field = useTemplateRef('field');
const hasText = computed(() => text.value.trim() !== '');
const now = ref(Date.now());
const silenced = computed(() => room.canChat && room.silencedUntil > now.value);
let tick = null;
onMounted(() => { tick = setInterval(() => { now.value = Date.now(); }, 60_000); });
onBeforeUnmount(() => clearInterval(tick));
watch(silenced, async () => {   // the box is back: as tall as its text
  await nextTick();
  grow();
});
const refused = computed(() => (room.chatRefused === 'too-fast' ? t('social.chat.slowDown') : ''));

// As tall as the text, up to the box's own limit (CSS).
const grow = () => {
  const el = field.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
};
const typed = () => {
  room.chatRefused = null;
  grow();
};

// The text stays until the room has taken it (a refusal keeps it to send again).
let sending = false;
async function send() {
  if (sending || !hasText.value) return;
  sending = true;
  const sent = text.value;
  try {
    if (await room.say(sent) && text.value === sent) {   // what was typed meanwhile stays
      text.value = '';
      await nextTick();
      grow();
    }
  } finally {
    sending = false;
  }
  const at = document.activeElement;
  if (!at || at === document.body || field.value?.form?.contains(at)) field.value?.focus();   // not if Escape went back meanwhile
}

// Escape (not an IME's) goes back where Alt+T came from, the art if it didn't (workspace.leaveChat), shutting a narrow
// screen's panel too: one press for both. Alt+T there is the table's (commands.js), as it is everywhere else.
function onKeyDown(event) {
  if (event.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    workspace.leaveChat();
    return;
  }
  if (event.key !== 'Enter' || event.shiftKey) return;
  event.preventDefault();
  send();
}

// The sign-in page opens over the room.
function signIn() {
  social.page = 'sign-in';
}

function editAccount() { social.page = 'account'; }
function signOut() { social.signOut(); }
</script>

<template>
  <footer data-help="chat">
    <p v-if="silenced" class="silenced" role="status">{{ silencedWords(room.silencedUntil, now) }}</p>
    <form v-else-if="room.canChat" @submit.prevent="send">
      <div class="box">
        <span class="who-am-i">
          [ <UserName :name="social.myName" :sub="social.claims?.sub" /> ]
          <DropdownMenu v-if="!DESKTOP" class="account-menu" :label="t('common.actions')" :trigger-label="t('common.actions')" align="left" up>
            <template #trigger>…</template>
            <button @click="editAccount">{{ t('social.lobby.editAccount') }}</button>
            <button @click="signOut">{{ t('social.lobby.signOut') }}</button>
          </DropdownMenu>
        </span>
        <textarea ref="field" v-model="text" :aria-label="t('social.chat.messageAria')" :maxlength="MOST_CHARS" rows="1" @input="typed" @keydown="onKeyDown"></textarea>
        <button type="submit" class="send" :class="{ ready: hasText }" :aria-label="t('social.chat.sendAria')">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" fill="currentColor"/></svg>
        </button>
      </div>
      <p class="refused" role="status">{{ refused }}</p>
    </form>
    <p v-else-if="!social.claims" class="confirm" aria-hidden="true">&nbsp;</p>
    <button v-else-if="social.claims.guest" data-help="accounts" class="sign-in" @click="signIn">{{ t('social.chat.signInToChat') }}</button>
    <p v-else class="confirm">{{ t('social.chat.confirmToChat') }}</p>
  </footer>
</template>

<style scoped>
footer {
  padding: 0;
}

form {
  display: flex;
  flex-direction: column;
  margin-top: 4px;   /* room for the name, half of it above the box's border */
}
div.box {
  position: relative;
  display: flex;
  align-items: flex-end;
  gap: 6px;
  padding: 6px 6px 6px 10px;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--surface-0);
}
span.who-am-i {   /* on the box's top border and hiding it: each half the color of the side it's on */
  position: absolute;
  top: -8px;
  left: 8px;
  display: flex;
  gap: 4px;
  max-width: calc(100% - 16px);
  padding: 0 4px;
  background: linear-gradient(var(--surface-1) 50%, var(--surface-0) 50%);
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  font-size: var(--ui-10, 10px);
  line-height: 14px;
  white-space: nowrap;
  color: var(--text-muted);
}
span.who-am-i > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--ui-12, 12px);
}
span.who-am-i :deep(article.dropdown) {
  display: flex;
  align-items: center;
}
span.who-am-i :deep(.dropdown-trigger) {
  padding: 0 2px;
  height: auto;
  min-height: 0;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  font-size: var(--ui-10, 10px);
  line-height: 14px;
  box-shadow: none;
  font-weight: normal;
}
span.who-am-i :deep(.dropdown-trigger):hover {
  color: var(--text);
  background: transparent;
}
div.box:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}
div.box textarea,
div.box textarea:hover,
div.box textarea:focus {
  flex: 1;
  min-width: 0;
  height: auto;
  max-height: calc(5 * 18px + 8px);   /* 5 lines (the line-height below) and the padding */
  margin: 0;
  padding: 4px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  font-size: var(--ui-13, 13px);
  line-height: 18px;
  resize: none;
}
div.box button.send,
div.box button.send:hover {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;   /* a button only once there's something to send */
  color: var(--text-muted);
  box-shadow: none;
  transform: none;
}
div.box button.send.ready,
div.box button.send.ready:hover {
  background: var(--accent);
  color: var(--text-on-accent);
}

p.refused {
  margin: 0;
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
}
p.refused:not(:empty) {
  margin-top: 4px;
}
button.sign-in {
  width: 100%;
}
p.confirm,
p.silenced {
  margin: 0;
  font-size: var(--ui-12, 12px);
  text-align: center;
  color: var(--text-muted);
}
</style>
