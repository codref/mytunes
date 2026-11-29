import { ref } from 'vue';
import { defineStore } from 'pinia';

export type LeftDrawerMode = 'library' | 'versions';

const LEFT_MODE_KEY = 'mytunes.leftMode';

function readLeftMode(): LeftDrawerMode {
  try {
    const raw = localStorage.getItem(LEFT_MODE_KEY);
    if (raw === 'library' || raw === 'versions') return raw;
  } catch {
    /* ignore */
  }
  return 'versions';
}

export const useUiStore = defineStore('ui', () => {
  const settingsOpen = ref(false);
  /** Left library/versions sidebar: open panel vs thin rail. */
  const leftOpen = ref(true);
  const leftMode = ref<LeftDrawerMode>(readLeftMode());
  const masterRackOpen = ref(false);

  /** @deprecated Prefer leftOpen — kept as alias for gradual migration. */
  const versionsOpen = leftOpen;

  function openSettings(): void {
    settingsOpen.value = true;
  }

  function toggleLeft(force?: boolean): void {
    leftOpen.value = force ?? !leftOpen.value;
  }

  /** @deprecated Prefer toggleLeft */
  function toggleVersions(force?: boolean): void {
    toggleLeft(force);
  }

  function setLeftMode(mode: LeftDrawerMode): void {
    leftMode.value = mode;
    try {
      localStorage.setItem(LEFT_MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }

  function showLibrary(): void {
    setLeftMode('library');
    leftOpen.value = true;
  }

  function showVersions(): void {
    setLeftMode('versions');
    leftOpen.value = true;
  }

  function openMasterRack(): void {
    masterRackOpen.value = true;
  }

  return {
    settingsOpen,
    leftOpen,
    leftMode,
    versionsOpen,
    masterRackOpen,
    openSettings,
    toggleLeft,
    toggleVersions,
    setLeftMode,
    showLibrary,
    showVersions,
    openMasterRack,
  };
});
