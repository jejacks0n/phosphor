import { computed, shallowRef } from 'vue';

// A touch's events go to the element it began on, and reach the art only while that element is in the page. So a chip a
// touch began on stays, unseen (gone: true), until that touch ends or is cancelled, though a stroke or a pan took it out
// of the list meanwhile; each finger by its identifier. The holds go with the component that made them.
// chips: a getter of the list drawn, each with a key. hold(chip, event) on touchstart, letGo(event) on touchend/cancel.
export function useTouchHold(chips) {
  const held = shallowRef(new Map()); // a touch's identifier -> the chip it began on
  function change(event, chip) {
    const next = new Map(held.value);
    for (const touch of event.changedTouches) chip ? next.set(touch.identifier, chip) : next.delete(touch.identifier);
    held.value = next;
  }
  const drawn = computed(() => {
    const list = chips();
    if (!held.value.size) return list;
    const keys = new Set(list.map((c) => c.key)), gone = new Map();
    for (const chip of held.value.values()) if (!keys.has(chip.key)) gone.set(chip.key, { ...chip, gone: true });
    return gone.size ? [...list, ...gone.values()] : list;
  });
  return { drawn, hold: (chip, event) => change(event, chip), letGo: (event) => change(event, null) };
}
