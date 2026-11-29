<template>
  <div class="lyric-decorated">
    <div class="lyric-decorated__bar">
      <div class="text-caption text-grey-5">
        Type / to inject a vocal, instrument, effect, pace, key, or intensity. The same part can be
        dropped again. Drag a chip to move it. Click it to edit the part it came from.
      </div>
      <FieldHistoryButton
        v-if="hasHistory"
        :field="FIELD_LYRICS"
        :current="modelValue"
        @restore="onRestore"
      />
    </div>
    <editor-content
      v-if="editor"
      :editor="editor"
      class="lyric-editor"
      :class="{ 'is-disabled': disabled }"
    />
    <teleport to="body">
      <div
        v-if="suggestion"
        class="lyric-slash"
        :style="{ top: `${suggestion.top}px`, left: `${suggestion.left}px` }"
        @mousedown.prevent
      >
        <template v-for="(item, index) in suggestion.items" :key="item.id">
          <div
            v-if="index === 0 || item.group !== suggestion.items[index - 1]?.group"
            class="lyric-slash__group"
          >
            {{ item.group }}
          </div>
          <button
            type="button"
            class="lyric-slash__item"
            :class="{ 'is-active': index === selectedIndex }"
            @mouseenter="selectedIndex = index"
            @mousedown.prevent="suggestion.command(item)"
          >
            <span>{{ item.label }}</span>
            <span class="lyric-slash__hint">{{ item.hint }}</span>
          </button>
        </template>
        <div v-if="!suggestion.items.length" class="lyric-slash__empty">No matches</div>
      </div>
    </teleport>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  getCurrentInstance,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  nextTick,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { Extension, type Editor as TiptapEditor } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import { PluginKey } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';
import { Editor, EditorContent } from '@tiptap/vue-3';
import { storeToRefs } from 'pinia';
import FieldHistoryButton from '@/components/FieldHistoryButton.vue';
import { LyricDecorationNode, lyricDecorActive } from '@/components/lyricDecor/lyricDecorationNode';
import { FIELD_LYRICS } from '@/models/fieldHistory';
import {
  NEW_EFFECT_COMMAND,
  decorationCommands,
  decorationFromCommand,
  decorationToAttrs,
  docToLyricText,
  filterDecorationCommands,
  lyricTextToDoc,
  type DecorationCommand,
  type LyricDecoration,
} from '@/models/lyricDecorations';
import { useFieldHistoryStore } from '@/stores/fieldHistory';
import { usePatternStore } from '@/stores/pattern';

const props = defineProps<{
  modelValue: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'user-input': [];
}>();

const patternStore = usePatternStore();
const { pattern } = storeToRefs(patternStore);
const history = useFieldHistoryStore();
const { fields } = storeToRefs(history);
const hasHistory = computed(() => (fields.value[FIELD_LYRICS]?.length ?? 0) > 0);

const suggestion = ref<{
  items: DecorationCommand[];
  command: (item: DecorationCommand) => void;
  top: number;
  left: number;
} | null>(null);
const selectedIndex = ref(0);

let lastEmitted = props.modelValue;
let focusValue = props.modelValue;

function showSuggestion(props: SuggestionProps<DecorationCommand>) {
  const rect = props.clientRect?.();
  suggestion.value = {
    items: props.items,
    command: (item) => props.command(item),
    top: (rect?.bottom ?? 0) + 4,
    left: rect?.left ?? 0,
  };
  if (selectedIndex.value >= props.items.length) selectedIndex.value = 0;
}

function onSlashKey(event: KeyboardEvent): boolean {
  const state = suggestion.value;
  if (!state?.items.length) return false;
  if (event.key === 'ArrowDown') {
    selectedIndex.value = (selectedIndex.value + 1) % state.items.length;
    return true;
  }
  if (event.key === 'ArrowUp') {
    selectedIndex.value = (selectedIndex.value + state.items.length - 1) % state.items.length;
    return true;
  }
  if (event.key === 'Enter' || event.key === 'Tab') {
    const item = state.items[selectedIndex.value];
    if (item) state.command(item);
    return true;
  }
  return false;
}

const slashDecorations = Extension.create({
  name: 'slashDecorations',
  addProseMirrorPlugins() {
    return [
      Suggestion<DecorationCommand>({
        editor: this.editor,
        char: '/',
        pluginKey: new PluginKey('lyricSlash'),
        allowedPrefixes: null,
        items: ({ query }) => filterDecorationCommands(decorationCommands(pattern.value), query),
        command: ({ editor, range, props: item }) => {
          const decoration = decorationForCommand(item);
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent([
              { type: 'lyricDecoration', attrs: decorationToAttrs(decoration) },
              { type: 'text', text: ' ' },
            ])
            .run();
        },
        render: () => ({
          onStart: showSuggestion,
          onUpdate: showSuggestion,
          onExit: () => {
            suggestion.value = null;
            selectedIndex.value = 0;
          },
          onKeyDown: ({ event }) => onSlashKey(event),
        }),
      }),
    ];
  },
});

const editor = shallowRef<Editor>();

onMounted(() => {
  lyricDecorActive.value = true;
  const vueInstance = getCurrentInstance();
  const created = new Editor({
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    editable: !props.disabled,
    extensions: [
      StarterKit.configure({
        blockquote: false,
        bold: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        dropcursor: false,
        heading: false,
        horizontalRule: false,
        italic: false,
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        underline: false,
        hardBreak: false,
        trailingNode: false,
      }),
      Placeholder.configure({
        placeholder: 'Lyrics. Type / to decorate a line.',
      }),
      LyricDecorationNode,
      slashDecorations,
    ],
    editorProps: {
      attributes: {
        class: 'lyric-sheet',
        spellcheck: 'true',
      },
    },
    onFocus: ({ editor: instance }) => {
      const next = readEditorText(instance);
      if (next !== null) focusValue = next;
    },
    onBlur: ({ editor: instance }) => {
      const next = readEditorText(instance);
      if (next === null) return;
      history.record(FIELD_LYRICS, focusValue, next, 'edit');
      focusValue = next;
    },
    onUpdate: ({ editor: instance }) => {
      const next = readEditorText(instance);
      if (next === null || next === lastEmitted) return;
      lastEmitted = next;
      emit('update:modelValue', next);
      emit('user-input');
    },
  });
  if (vueInstance) created.appContext = vueInstance.appContext;
  editor.value = created;
  const sheet = props.modelValue;
  // EditorContent attaches Quasar on the next tick. Chips need that before they mount.
  void nextTick(() => {
    void nextTick(() => {
      if (created.isDestroyed) return;
      lastEmitted = sheet;
      try {
        created.commands.setContent(lyricTextToDoc(sheet), { emitUpdate: false });
      } catch {
        /* Keep the empty sheet editable if a chip cannot mount. */
      }
    });
  });
});

function decorationForCommand(item: DecorationCommand): LyricDecoration {
  if (item.id !== NEW_EFFECT_COMMAND) return decorationFromCommand(item);
  const effect = patternStore.addLyricEffect();
  return { type: 'effect', ref: effect.id, name: effect.name, description: '' };
}

function readEditorText(instance: TiptapEditor): string | null {
  if (instance.isDestroyed) return null;
  try {
    return docToLyricText(instance.getJSON());
  } catch {
    return null;
  }
}

function leaveSheet() {
  lyricDecorActive.value = false;
  suggestion.value = null;
}

onActivated(() => {
  lyricDecorActive.value = true;
});

onDeactivated(leaveSheet);

onBeforeUnmount(() => {
  leaveSheet();
  editor.value?.destroy();
});

watch(
  () => props.modelValue,
  (value) => {
    const instance = editor.value;
    if (!instance || instance.isDestroyed || value === lastEmitted) return;
    lastEmitted = value;
    try {
      instance.commands.setContent(lyricTextToDoc(value), { emitUpdate: false });
    } catch {
      /* The panel is closing. */
    }
  },
);

watch(
  () => props.disabled,
  (disabled) => {
    editor.value?.setEditable(!disabled);
  },
);

function onRestore(text: string) {
  history.record(FIELD_LYRICS, props.modelValue, text, 'edit');
  lastEmitted = text;
  focusValue = text;
  emit('update:modelValue', text);
  editor.value?.commands.setContent(lyricTextToDoc(text), { emitUpdate: false });
}
</script>

<style scoped>
.lyric-decorated {
  display: grid;
  gap: 0.35rem;
  min-width: 0;
  max-width: 100%;
}

.lyric-decorated__bar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.lyric-editor {
  min-height: 180px;
  max-width: 100%;
  padding: 0.65rem 0.75rem;
  border-radius: 4px;
  background: #1d1d1d;
  border: 1px solid transparent;
}

.lyric-editor:focus-within {
  border-color: var(--mt-accent);
}

.lyric-editor.is-disabled {
  opacity: 0.55;
}

.lyric-editor :deep(.lyric-sheet) {
  min-height: 160px;
  outline: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.92rem;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.lyric-editor :deep(.lyric-sheet p) {
  margin: 0;
}

.lyric-editor :deep(.lyric-sheet p.is-empty::before) {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  pointer-events: none;
  color: var(--mt-muted);
}

.lyric-slash {
  position: fixed;
  z-index: 7000;
  min-width: 16rem;
  max-width: 22rem;
  padding: 0.25rem;
  border: 1px solid var(--mt-line);
  border-radius: 6px;
  background: var(--mt-panel);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
}

.lyric-slash__item {
  display: flex;
  width: 100%;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  border: 0;
  background: transparent;
  color: var(--mt-text);
  text-align: left;
  padding: 0.4rem 0.55rem;
  border-radius: 4px;
  cursor: pointer;
}

.lyric-slash__item.is-active,
.lyric-slash__item:hover {
  background: rgba(232, 160, 69, 0.16);
}

.lyric-slash__group {
  padding: 0.35rem 0.55rem 0.1rem;
  color: var(--mt-muted);
  font-size: 0.68rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.lyric-slash__hint,
.lyric-slash__empty {
  color: var(--mt-muted);
  font-size: 0.75rem;
}

.lyric-slash__empty {
  padding: 0.4rem 0.55rem;
}
</style>
