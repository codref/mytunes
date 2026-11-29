import { onBeforeUnmount, watch, type Ref } from 'vue';
import { storeToRefs } from 'pinia';
import { buildRackGraph, type RackGraph } from '@/audio/buildRackGraph';
import { masterBypass, masterLevel, masterPreview } from '@/audio/masterSession';
import type { MasterModule, SpeakerMonitor } from '@/models/masterRack';
import { normalizeChain } from '@/models/masterRack';
import { useLibraryStore } from '@/stores/library';
import { useUiStore } from '@/stores/ui';

const sources = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();

/**
 * Routes the bottom-player element through the take's rack when any module is active.
 * An empty rack leaves the element on its normal output.
 */
export function usePlayerRack(audioEl: Ref<HTMLAudioElement | null>) {
  const library = useLibraryStore();
  const ui = useUiStore();
  const { currentGeneration } = storeToRefs(library);
  const { masterRackOpen } = storeToRefs(ui);

  let ctx: AudioContext | null = null;
  let boundEl: HTMLAudioElement | null = null;
  let graph: RackGraph | null = null;
  let topology = '';
  let meter = 0;
  const bins = new Uint8Array(256);

  function resume(): void {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  }

  function ensureCtx(): AudioContext {
    resume();
    if (!ctx) ctx = new AudioContext();
    return ctx;
  }

  function stopMeter(): void {
    if (meter) cancelAnimationFrame(meter);
    meter = 0;
    masterLevel.value = 0;
  }

  function startMeter(): void {
    if (meter) return;
    const loop = () => {
      meter = requestAnimationFrame(loop);
      if (!graph) return;
      graph.analyser.getByteTimeDomainData(bins);
      let sum = 0;
      for (let i = 0; i < bins.length; i++) {
        const sample = ((bins[i] ?? 128) - 128) / 128;
        sum += sample * sample;
      }
      masterLevel.value = Math.min(1, Math.sqrt(sum / bins.length) * 4);
    };
    meter = requestAnimationFrame(loop);
  }

  function teardownGraph(): void {
    const el = boundEl;
    const source = el ? sources.get(el) : undefined;
    try {
      source?.disconnect();
    } catch {
      /* element already gone */
    }
    graph?.dispose();
    graph = null;
    topology = '';
  }

  function connectDry(): void {
    if (graph) teardownGraph();
    stopMeter();
    const source = boundEl ? sources.get(boundEl) : undefined;
    if (source && ctx) routeSource(source, ctx.destination);
  }

  function sync(): void {
    const el = audioEl.value;
    if (boundEl && boundEl !== el) {
      teardownGraph();
      boundEl = null;
    }
    if (!el) {
      stopMeter();
      return;
    }

    const id = currentGeneration.value?.id ?? '';
    const preview = masterPreview.value;
    const live = preview && preview.id === id ? preview : null;
    const chain = normalizeChain(
      live ? live.chain : (currentGeneration.value?.master?.chain ?? []),
    );
    const monitor: SpeakerMonitor = masterRackOpen.value
      ? (live?.monitor ?? currentGeneration.value?.master?.monitor ?? 'off')
      : 'off';
    const bypass = masterBypass.value;
    const audible = !bypass && chain.some((mod) => mod.enabled);
    const needsGraph = audible || monitor !== 'off' || (bypass && chain.length > 0);

    if (!needsGraph) {
      if (sources.has(el)) {
        boundEl = el;
        if (graph) connectDry();
      }
      return;
    }

    const audioCtx = ensureCtx();
    boundEl = el;
    // Creating the source while the element is playing leaves the clock running
    // and the speakers silent. Pause first, then start again once it is routed.
    const captured = takeSource(el, audioCtx);

    const nextTopology = topologyKey(chain, monitor, bypass);
    if (!graph || nextTopology !== topology) {
      teardownGraph();
      try {
        graph = buildRackGraph(audioCtx, bypass ? [] : chain, { includeMonitor: monitor });
        routeSource(captured.source, graph.input);
        graph.output.connect(audioCtx.destination);
        topology = nextTopology;
        startMeter();
      } catch (error) {
        console.error(error);
        graph?.dispose();
        graph = null;
        topology = '';
        routeSource(captured.source, audioCtx.destination);
        stopMeter();
      }
      resumeElement(el, captured.resumeAt);
      return;
    }
    if (!bypass) graph.apply(chain);
    resumeElement(el, captured.resumeAt);
  }

  watch(
    () => [
      currentGeneration.value?.id ?? '',
      currentGeneration.value?.master,
      masterPreview.value,
      masterRackOpen.value,
      masterBypass.value,
      audioEl.value,
    ],
    () => sync(),
    { immediate: true },
  );

  onBeforeUnmount(() => {
    stopMeter();
    teardownGraph();
    void ctx?.close();
    ctx = null;
    boundEl = null;
  });

  return { resume };
}

function takeSource(
  el: HTMLAudioElement,
  audioCtx: AudioContext,
): { source: MediaElementAudioSourceNode; resumeAt: number | null } {
  const existing = sources.get(el);
  if (existing) return { source: existing, resumeAt: null };
  const resumeAt = el.paused ? null : el.currentTime;
  if (resumeAt != null) el.pause();
  const source = audioCtx.createMediaElementSource(el);
  sources.set(el, source);
  return { source, resumeAt };
}

function routeSource(source: MediaElementAudioSourceNode, dest: AudioNode): void {
  try {
    source.disconnect();
  } catch {
    /* not connected yet */
  }
  source.connect(dest);
}

function resumeElement(el: HTMLAudioElement, at: number | null): void {
  if (at == null) return;
  if (Number.isFinite(at)) {
    try {
      el.currentTime = at;
    } catch {
      /* metadata not ready */
    }
  }
  void el.play().catch(() => {
    /* the play button in the rack starts it on the next click */
  });
}

function topologyKey(chain: MasterModule[], monitor: SpeakerMonitor, bypass: boolean): string {
  if (bypass) return `bypass|${monitor}`;
  const parts = chain.map((mod) => {
    if (!mod.enabled) return `${mod.id}:off`;
    if (mod.type === 'delay') return `${mod.id}:delay:${mod.pingPong ? 1 : 0}`;
    if (mod.type === 'width') return `${mod.id}:width:${mod.bassMonoHz >= 20 ? 1 : 0}`;
    if (mod.type === 'filter') return `${mod.id}:filter:${mod.mode}`;
    return `${mod.id}:${mod.type}`;
  });
  return `${parts.join(',')}|${monitor}`;
}
