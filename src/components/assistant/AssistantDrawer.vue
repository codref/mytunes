<template>
  <q-drawer
    :model-value="true"
    side="right"
    bordered
    :overlay="overlayExpanded"
    :breakpoint="0"
    :width="drawerWidth"
    :mini="!open"
    :mini-width="56"
    behavior="desktop"
    class="assistant-drawer no-scroll"
    @update:model-value="onDrawerToggle"
  >
    <div
      v-if="open"
      class="assistant-resize"
      title="Drag to resize"
      @pointerdown="onResizeStart"
    />
    <button
      v-if="!open"
      type="button"
      class="assistant-rail"
      aria-label="Expand chat"
      @click="assistant.toggleOpen(true)"
    >
      <q-icon name="chat" size="sm" color="primary" />
      <span v-if="busy" class="assistant-rail__dot assistant-rail__dot--busy" />
      <span v-else-if="lastError" class="assistant-rail__dot assistant-rail__dot--error" />
      <span v-if="pendingPatchCount" class="assistant-rail__count">{{ pendingPatchCount }}</span>
      <span class="assistant-rail__title">{{ railTitle }}</span>
      <q-tooltip anchor="center left" self="center right" :delay="300">
        <div>{{ railTitle }}</div>
        <div v-if="busy">Working…</div>
        <div v-else-if="lastError">{{ lastError }}</div>
        <div v-if="pendingPatchCount">{{ pendingPatchCount }} pending</div>
      </q-tooltip>
    </button>
    <div v-else class="assistant-root">
      <div class="assistant-toolbar row items-center q-px-sm q-py-sm">
        <q-btn-dropdown
          flat
          dense
          class="col-grow assistant-session-btn"
          menu-anchor="bottom left"
          menu-self="top left"
          @hide="sessionQuery = ''"
        >
          <template #label>
            <div class="assistant-session-label ellipsis">{{ activeTitle }}</div>
            <q-tooltip v-if="activeTitle" :delay="400">{{ activeTitle }}</q-tooltip>
          </template>
          <div class="assistant-session-search q-pa-sm" @click.stop>
            <q-input
              v-model="sessionQuery"
              dense
              dark
              filled
              clearable
              placeholder="Search chats"
              autofocus
            >
              <template #prepend>
                <q-icon name="search" size="xs" />
              </template>
            </q-input>
          </div>
          <q-list dense dark class="assistant-session-list">
            <q-item
              v-for="c in filteredConversations"
              :key="c.id"
              clickable
              v-close-popup
              :active="c.id === activeId"
              @click="assistant.selectConversation(c.id)"
            >
              <q-item-section>
                <q-item-label class="ellipsis">{{ c.title }}</q-item-label>
                <q-item-label caption>{{ formatSessionDate(c.updatedAt) }}</q-item-label>
              </q-item-section>
            </q-item>
            <q-item v-if="!filteredConversations.length">
              <q-item-section class="text-grey-5">
                {{ conversations.length ? 'No matching chats' : 'No chats yet' }}
              </q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
        <q-btn flat dense icon="add" @click="assistant.newChat()">
          <q-tooltip>New chat</q-tooltip>
        </q-btn>
        <q-btn
          flat
          dense
          icon="delete_outline"
          :disable="!activeId"
          @click="assistant.deleteActive()"
        >
          <q-tooltip>Delete chat</q-tooltip>
        </q-btn>
        <q-btn flat dense icon="close" @click="assistant.toggleOpen(false)" />
      </div>

      <div class="assistant-context row items-center q-px-sm q-pb-sm">
        <q-chip
          dense
          outline
          color="primary"
          text-color="primary"
          class="assistant-pattern-chip"
          :label="patternChip"
        />
        <q-chip
          v-if="canUndoSoft"
          dense
          clickable
          outline
          color="grey-5"
          text-color="grey-4"
          label="Undo knobs"
          @click="assistant.undoSoft()"
        />
      </div>

      <AssistantThread
        :conversation-id="activeId"
        :messages="messages"
        @apply-hard="assistant.applyHardPatch"
        @reject-hard="assistant.rejectHardPatch"
      />

      <AssistantActions :chips="assistant.actionChips" @inject="assistant.injectChip" />

      <div v-if="lastError" class="text-caption text-negative q-px-sm q-pb-xs">{{ lastError }}</div>

      <AssistantComposer
        v-model="composerDraft"
        :busy="busy"
        :selected-model="selectedModel"
        :chat-models="chatModels"
        :models-loading="modelsLoading"
        :models-cached="modelsCached"
        @update:selected-model="onModelSelect"
        @send="onSend"
        @cancel="onCancel"
        @refresh-models="onRefreshModels"
      />
    </div>
  </q-drawer>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import AssistantActions from '@/components/assistant/AssistantActions.vue';
import AssistantComposer from '@/components/assistant/AssistantComposer.vue';
import AssistantThread from '@/components/assistant/AssistantThread.vue';
import { useAssistantStore } from '@/stores/assistant';
import { usePatternStore } from '@/stores/pattern';

const $q = useQuasar();
const assistant = useAssistantStore();
const patternStore = usePatternStore();

const {
  open,
  drawerWidth,
  conversations,
  activeId,
  busy,
  composerDraft,
  lastError,
  messages,
  canUndoSoft,
  activeConversation,
  pendingPatchCount,
  selectedModel,
  chatModels,
  modelsLoading,
  modelsCached,
} = storeToRefs(assistant);

const { pattern, mode } = storeToRefs(patternStore);

const sessionQuery = ref('');

const activeTitle = computed(() => activeConversation.value?.title ?? 'Assistant');
const railTitle = computed(() => activeConversation.value?.title || 'Chat');
const overlayExpanded = computed(() => open.value && $q.screen.width < 800);

function onDrawerToggle(value: boolean): void {
  if (!value) void assistant.toggleOpen(false);
}

let resizing = false;
let resizeStartX = 0;
let resizeStartWidth = 0;

function onResizeStart(event: PointerEvent): void {
  if (event.button !== 0) return;
  resizing = true;
  resizeStartX = event.clientX;
  resizeStartWidth = drawerWidth.value;
  document.body.classList.add('assistant-resizing');
  window.addEventListener('pointermove', onResizeMove);
  window.addEventListener('pointerup', onResizeEnd);
  window.addEventListener('pointercancel', onResizeEnd);
  event.preventDefault();
}

function onResizeMove(event: PointerEvent): void {
  if (!resizing) return;
  // Right drawer: drag left (negative dx) widens.
  const next = resizeStartWidth + (resizeStartX - event.clientX);
  assistant.setDrawerWidth(next);
}

function onResizeEnd(): void {
  if (!resizing) return;
  resizing = false;
  document.body.classList.remove('assistant-resizing');
  window.removeEventListener('pointermove', onResizeMove);
  window.removeEventListener('pointerup', onResizeEnd);
  window.removeEventListener('pointercancel', onResizeEnd);
}

onBeforeUnmount(() => {
  onResizeEnd();
});

const patternChip = computed(() => `${pattern.value.name} · ${mode.value}`);

const filteredConversations = computed(() => {
  const q = sessionQuery.value.trim().toLowerCase();
  const list = conversations.value;
  if (!q) return list;
  return list.filter((c) => c.title.toLowerCase().includes(q));
});

onMounted(() => {
  void assistant.bootstrapModel();
});

function formatSessionDate(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfThat = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayDiff = Math.round((startOfToday.getTime() - startOfThat.getTime()) / 86_400_000);
    const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    if (dayDiff === 0) return `Today · ${time}`;
    if (dayDiff === 1) return `Yesterday · ${time}`;
    if (dayDiff > 1 && dayDiff < 7) {
      return `${d.toLocaleDateString(undefined, { weekday: 'short' })} · ${time}`;
    }
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
    });
  } catch {
    return iso;
  }
}

function onSend(): void {
  void assistant.sendMessage();
}

function onCancel(): void {
  void assistant.cancel();
}

function onModelSelect(id: string): void {
  void assistant.setSelectedModel(id);
}

function onRefreshModels(): void {
  void assistant.refreshChatModels(true);
}
</script>

<style scoped>
.assistant-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0.75rem 0.15rem;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
}

.assistant-rail__title {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  flex: 1 1 auto;
  min-height: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  color: var(--mt-muted);
}

.assistant-rail__dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex: 0 0 auto;
}

.assistant-rail__dot--busy {
  background: var(--mt-accent);
  animation: assistant-rail-pulse 1.2s ease-in-out infinite;
}

.assistant-rail__dot--error {
  background: var(--mt-danger);
}

.assistant-rail__count {
  min-width: 1.1rem;
  padding: 0 0.25rem;
  border-radius: 999px;
  background: var(--mt-accent);
  color: var(--mt-accent-ink);
  font-size: 0.68rem;
  font-weight: 650;
  line-height: 1.15rem;
  text-align: center;
}

@keyframes assistant-rail-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}

.assistant-resize {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 5;
  width: 6px;
  height: 100%;
  cursor: col-resize;
  touch-action: none;
}

.assistant-resize:hover,
.assistant-resize:active {
  background: rgba(232, 160, 69, 0.35);
}

.assistant-root {
  /* Fill the drawer content box (already inset above the footer by Quasar). */
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  flex-wrap: nowrap;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  overflow: hidden;
}

.assistant-toolbar {
  flex-shrink: 0;
  border-bottom: 1px solid var(--mt-line);
  gap: 0.15rem;
  max-width: 100%;
  min-width: 0;
}

.assistant-session-btn {
  min-width: 0;
  max-width: 100%;
}

.assistant-session-btn :deep(.q-btn__content) {
  min-width: 0;
  width: 100%;
  justify-content: flex-start;
  flex-wrap: nowrap;
}

.assistant-session-btn :deep(.q-btn-dropdown__arrow) {
  flex-shrink: 0;
}

.assistant-session-label {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.assistant-session-search {
  min-width: 280px;
}

.assistant-session-list {
  max-height: min(60vh, 360px);
  overflow-y: auto;
}

.assistant-context {
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: 0.35rem;
  max-width: 100%;
}

.assistant-pattern-chip {
  max-width: 100%;
}

.assistant-pattern-chip :deep(.q-chip__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: block;
  max-width: 100%;
}
</style>

<style>
/*
 * `class` on q-drawer is applied to `.q-drawer__content`, not a local root —
 * so these rules must be unscoped. Quasar always adds `.scroll` (overflow:auto).
 */
.q-drawer__content.assistant-drawer {
  position: relative;
  background: linear-gradient(180deg, rgba(36, 31, 25, 0.98), rgba(18, 15, 12, 0.98));
  border-left: 1px solid var(--mt-line);
  overflow: hidden !important;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

body.assistant-resizing {
  cursor: col-resize !important;
  user-select: none !important;
}

body.assistant-resizing iframe {
  pointer-events: none !important;
}
</style>
