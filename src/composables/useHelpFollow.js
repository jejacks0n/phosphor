import { onBeforeUnmount, onMounted, watch } from 'vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

// HELP follows what's in use while it shows and isn't pinned: a tool picked, or a pointer down on anything marked
// data-help="<article id>" outside the panel (the pointer still does its own work). An id the index lacks does nothing.
// Leaving the tab lets go of the pin.
export function useHelpFollow(index, panel) {
  const workspace = useWorkspaceStore();
  const follow = (id) => {
    if (!workspace.helpPinned && id && id !== workspace.helpArticle && index.value?.groups.some((g) => g.articles.some((a) => a.id === id))) workspace.helpArticle = id;
  };
  const onDown = (event) => {
    const el = event.target instanceof Element && !panel.value?.contains(event.target) && event.target.closest('[data-help]');
    if (el) follow(el.dataset.help);
  };
  watch(() => workspace.activeTool, follow);
  onMounted(() => document.addEventListener('pointerdown', onDown, true));
  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onDown, true);
    workspace.helpPinned = false;
  });
}
