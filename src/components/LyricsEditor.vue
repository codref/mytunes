<template>
  <div class="mt-knob-row">
    <div class="row items-center justify-between q-col-gutter-sm">
      <div class="mt-label col-grow">Songwriting · {{ pattern.lyrics.source }}</div>
      <div class="row q-gutter-sm items-center">
        <q-btn
          outline
          dense
          color="primary"
          :loading="busy"
          :disable="pattern.song.instrumental || !pattern.lyrics.text.trim()"
          label="Check & fix"
          @click="onFix"
        >
          <q-tooltip>
            {{
              pattern.lyrics.text.trim()
                ? 'Revise for meter, tempo, structure, mood, and genre'
                : 'Add lyrics first'
            }}
          </q-tooltip>
        </q-btn>
        <q-btn
          color="primary"
          text-color="dark"
          unelevated
          dense
          :loading="busy"
          :disable="pattern.song.instrumental"
          label="Generate lyrics"
          @click="onGenerate"
        />
      </div>
    </div>
    <q-banner v-if="pattern.song.instrumental" dense class="bg-grey-9 text-grey-4">
      Instrumental mode is on — lyrics will not be sent to Lyria.
    </q-banner>
    <div>
      <q-toggle
        v-model="dynamicLyricComposition"
        color="primary"
        label="Dynamic lyric composition"
      />
      <div class="text-caption text-grey-5">
        Inject a vocal, instrument, effect, pace, key, or intensity. Defining it once updates every
        chip.
      </div>
    </div>
    <div v-if="dynamicLyricComposition" class="lyric-effects">
      <div class="row items-center justify-between">
        <div class="mt-label">Effects</div>
        <q-btn flat dense color="primary" icon="add" label="Add" @click="addEffect" />
      </div>
      <div v-if="!pattern.effects.length" class="text-caption text-grey-5">
        Register a sound once, then type / to drop it into the sheet.
      </div>
      <div v-for="effect in pattern.effects" :key="effect.id" class="lyric-effect">
        <div class="row items-start no-wrap q-gutter-xs">
          <q-input
            :model-value="effect.name"
            class="col"
            filled
            dark
            dense
            label="Name"
            @update:model-value="(v) => renameEffect(effect.id, String(v ?? ''))"
          />
          <q-btn
            flat
            dense
            round
            color="negative"
            icon="close"
            @click="removeEffect(effect.id)"
          >
            <q-tooltip>Remove this effect</q-tooltip>
          </q-btn>
        </div>
        <q-input
          :model-value="effect.description"
          filled
          dark
          dense
          autogrow
          type="textarea"
          label="What it does"
          hint="completely dry vocal, zero reverb, whispered in the ear"
          @update:model-value="(v) => describeEffect(effect.id, String(v ?? ''))"
        />
      </div>
    </div>
    <LyricDecoratedEditor
      v-if="dynamicLyricComposition"
      v-model="pattern.lyrics.text"
      :disabled="pattern.song.instrumental"
      @user-input="onManualEdit"
    />
    <HistoryInput
      v-else
      v-model="pattern.lyrics.text"
      :field="FIELD_LYRICS"
      class="lyrics-input"
      filled
      dark
      type="textarea"
      autogrow
      :input-style="{ minHeight: '180px', fontFamily: 'ui-monospace, monospace' }"
      label="Lyrics with [Verse] / [Chorus] / [Bridge]"
      :hint="lyricsHint"
      :disable="pattern.song.instrumental"
      @user-input="onManualEdit"
    />

    <LyricDiffView
      v-if="!pattern.song.instrumental && pendingProposal"
      class="q-mt-md"
      meta-title="Chat proposal"
      layout="unified"
      left-heading="Current"
      right-heading="Proposed"
      empty-text="No proposed lyrics."
      :clean-returned="false"
      :show-adopt="false"
      only-left-label="only in current"
      only-right-label="only in proposed"
      :source-text="pattern.lyrics.text"
      :returned-text="pendingProposal.text"
    >
      <template #actions>
        <q-btn
          dense
          unelevated
          color="primary"
          text-color="dark"
          size="sm"
          label="Apply"
          @click="onApplyProposal"
        />
        <q-btn dense flat color="grey-4" size="sm" label="Reject" @click="onRejectProposal" />
      </template>
    </LyricDiffView>

    <LyricDiffView
      v-if="!pattern.song.instrumental"
      :source-text="diffSource"
      :returned-text="returnedText"
      :overlap-score="overlapScore"
      @adopt="onAdopt"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import HistoryInput from '@/components/HistoryInput.vue';
import LyricDecoratedEditor from '@/components/lyricDecor/LyricDecoratedEditor.vue';
import LyricDiffView from '@/components/LyricDiffView.vue';
import { FIELD_LYRICS } from '@/models/fieldHistory';
import { useAssistantStore } from '@/stores/assistant';
import { useFieldHistoryStore } from '@/stores/fieldHistory';
import { useBudgetStore } from '@/stores/budget';
import { useLibraryStore } from '@/stores/library';
import { usePatternStore } from '@/stores/pattern';

const $q = useQuasar();
const patternStore = usePatternStore();
const fieldHistory = useFieldHistoryStore();
const assistantStore = useAssistantStore();
const budgetStore = useBudgetStore();
const library = useLibraryStore();
const { pattern, busy, dynamicLyricComposition } = storeToRefs(patternStore);
const { latestPendingLyricPatch } = storeToRefs(assistantStore);
const { currentGeneration } = storeToRefs(library);

const pendingProposal = computed(() => latestPendingLyricPatch.value);

/** Prefer the sheet that was actually sent with the take. */
const diffSource = computed(() => {
  const snap = currentGeneration.value?.patternSnapshot?.lyrics?.text;
  if (snap?.trim()) return snap;
  return pattern.value.lyrics.text;
});

const returnedText = computed(() => currentGeneration.value?.lyricsText ?? '');

const overlapScore = computed(() => currentGeneration.value?.lyricsMatchScore ?? null);

const lyricsHint =
  'Source lyrics + song theme go to Lyria; it may adapt wording slightly. Tag singers with [Voice: Lead] (names match the Vocals tab). Put long (stage directions) in parentheses.';

function onManualEdit() {
  pattern.value.lyrics.source = 'manual';
}

function addEffect() {
  patternStore.addLyricEffect();
}

function renameEffect(id: string, name: string) {
  patternStore.updateLyricEffect(id, { name });
}

function describeEffect(id: string, description: string) {
  patternStore.updateLyricEffect(id, { description });
}

function removeEffect(id: string) {
  patternStore.removeLyricEffect(id);
}

function onAdopt(text: string) {
  fieldHistory.record(FIELD_LYRICS, pattern.value.lyrics.text, text, 'edit');
  pattern.value.lyrics = { text, source: 'generated' };
  $q.notify({ type: 'positive', message: 'Adopted returned lyrics.' });
}

function onApplyProposal() {
  const proposal = pendingProposal.value;
  if (!proposal) return;
  assistantStore.applyHardPatch(proposal.messageId, proposal.patchId);
  $q.notify({ type: 'positive', message: 'Applied lyric proposal.' });
}

function onRejectProposal() {
  const proposal = pendingProposal.value;
  if (!proposal) return;
  assistantStore.rejectHardPatch(proposal.messageId, proposal.patchId);
}

async function onGenerate() {
  try {
    const result = await patternStore.writeLyrics();
    budgetStore.applyBudget(result.budget);
    $q.notify({ type: 'positive', message: `Lyrics generated (≈$${result.costUsd.toFixed(4)})` });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}

async function onFix() {
  try {
    const result = await patternStore.fixLyrics();
    budgetStore.applyBudget(result.budget);
    $q.notify({
      type: 'positive',
      message: `Lyrics checked & fixed (≈$${result.costUsd.toFixed(4)})`,
    });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}
</script>

<style scoped>
.lyrics-input {
  min-width: 0;
  max-width: 100%;
}

.lyric-effects {
  display: grid;
  gap: 0.65rem;
}

.lyric-effect {
  display: grid;
  gap: 0.45rem;
  padding: 0.65rem;
  border: 1px solid var(--mt-line);
  border-radius: 6px;
  background: #1d1d1d;
}

.lyrics-input :deep(.q-field__control),
.lyrics-input :deep(.q-field__native),
.lyrics-input :deep(textarea) {
  max-width: 100%;
  overflow-x: hidden !important;
  overflow-wrap: anywhere;
  word-break: break-word;
  white-space: pre-wrap;
}
</style>
