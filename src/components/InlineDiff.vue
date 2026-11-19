<template>
  <div class="inline-diff">
    <template v-if="!model.multiline">
      <span v-for="(token, index) in model.tokens" :key="index" :class="tokenClass(token)">{{
        token.text
      }}</span>
    </template>
    <template v-else>
      <div v-for="(line, index) in model.lines" :key="index" class="inline-diff__line">
        <span v-if="line.kind === 'collapsed'" class="inline-diff__collapsed">
          {{ line.count }} lines unchanged
        </span>
        <template v-else>
          <span
            v-for="(token, tokenIndex) in line.tokens"
            :key="tokenIndex"
            :class="tokenClass(token)"
            >{{ token.text }}</span
          >
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { buildInlineDiff, type DiffToken } from '@/models/inlineDiff';

const props = defineProps<{
  previous: string;
  current: string;
}>();

const model = computed(() => buildInlineDiff(props.previous, props.current));

function tokenClass(token: DiffToken): string | undefined {
  if (token.kind === 'equal' || !token.text.trim()) return undefined;
  return token.kind === 'remove' ? 'inline-diff__remove' : 'inline-diff__add';
}
</script>

<style scoped>
.inline-diff {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 0.82rem;
  line-height: 1.45;
  margin-top: 0.2rem;
}

.inline-diff__line + .inline-diff__line {
  margin-top: 0.1rem;
}

.inline-diff__remove {
  color: #e0a097;
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}

.inline-diff__add {
  background: rgba(106, 154, 91, 0.35);
  border-radius: 2px;
}

.inline-diff__collapsed {
  color: var(--mt-muted);
  font-style: italic;
  font-size: 0.75rem;
}
</style>
