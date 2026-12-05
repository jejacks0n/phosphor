import { ref } from 'vue';
import { useLocalStorage } from '@vueuse/core';

// One app-wide toast: a short message at the bottom of the screen (AppToast shows it), for the seconds Settings says (ten
// unless the person chose otherwise) or until it's clicked. One that stays has no timer; one with an action has a button ({ label, run }) that runs it and closes,
// and a second ({ label, run }) is another beside it.
export const toastMessage = ref(null);
export const toastAction = ref(null);
export const toastSecond = ref(null);
let timer = null;
let current = 0; // the id of the message showing

export const TOAST_MS = 10_000;
// Settings > General's Toasts stay for: 5, 10 or 20 seconds, or 0 for until clicked; anything else read is the default.
export const TOAST_TIMES = [5, 10, 20, 0];
const readTime = (raw) => (TOAST_TIMES.includes(Number(raw)) && raw !== '' ? Number(raw) : TOAST_MS / 1000);
export const toastTime = useLocalStorage('phosphor.toastTime', TOAST_MS / 1000, {
  serializer: { read: readTime, write: String },
  writeDefaults: false,
  onError: () => {}, // storage blocked: the choice lasts the visit
});

// Closes the message showing; with an id, only when it's still that message.
export function closeToast(id) {
  if (id !== undefined && id !== current) return;
  clearTimeout(timer);
  toastMessage.value = null;
  toastAction.value = null;
  toastSecond.value = null;
}

// Shows a message in place of any other; its id, for closeToast.
export function toast(message, { action = null, second = null, stay = false } = {}) {
  clearTimeout(timer);
  toastMessage.value = message;
  toastAction.value = action;
  toastSecond.value = second;
  if (!stay && toastTime.value) timer = setTimeout(() => closeToast(), toastTime.value * 1000);
  return ++current;
}
