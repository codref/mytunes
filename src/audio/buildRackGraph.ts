import type {
  DelayModule,
  FilterModule,
  MasterModule,
  ReverbModule,
  SpeakerMonitor,
  WidthModule,
} from '@/models/masterRack';

export interface RackGraph {
  input: GainNode;
  output: GainNode;
  analyser: AnalyserNode;
  apply: (chain: MasterModule[]) => void;
  dispose: () => void;
}

export interface BuildRackOptions {
  /** Live audition only. Offline renders pass 'off'. */
  includeMonitor?: SpeakerMonitor;
}

interface Stage {
  input: AudioNode;
  output: AudioNode;
  apply: (mod: MasterModule, immediate: boolean) => void;
}

/**
 * Serial rack for a live AudioContext or an OfflineAudioContext.
 * Disabled modules are left out. The monitor stage is not part of a render.
 */
export function buildRackGraph(
  ctx: BaseAudioContext,
  chain: MasterModule[],
  options: BuildRackOptions = {},
): RackGraph {
  const nodes: AudioNode[] = [];
  const track = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const input = track(ctx.createGain());
  input.gain.value = 1;

  const stages: Stage[] = [];
  let cursor: AudioNode = input;
  for (const mod of chain) {
    if (!mod.enabled) continue;
    const stage = buildModule(ctx, mod, track);
    cursor.connect(stage.input);
    cursor = stage.output;
    stages.push(stage);
  }

  const monitor = options.includeMonitor ?? 'off';
  if (monitor !== 'off') {
    const stage = buildMonitor(ctx, monitor, track);
    cursor.connect(stage.input);
    cursor = stage.output;
  }

  const analyser = track(ctx.createAnalyser());
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.65;
  const output = track(ctx.createGain());
  output.gain.value = 1;
  cursor.connect(analyser);
  analyser.connect(output);

  const applyChain = (next: MasterModule[], immediate: boolean) => {
    let index = 0;
    for (const mod of next) {
      if (!mod.enabled) continue;
      const stage = stages[index];
      if (!stage) return;
      stage.apply(mod, immediate);
      index += 1;
    }
  };
  applyChain(chain, true);

  return {
    input,
    output,
    analyser,
    apply: (next) => applyChain(next, false),
    dispose() {
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          /* already disconnected */
        }
      }
    },
  };
}

function buildModule(
  ctx: BaseAudioContext,
  mod: MasterModule,
  track: <T extends AudioNode>(node: T) => T,
): Stage {
  switch (mod.type) {
    case 'gain':
      return buildGain(ctx, track);
    case 'filter':
      return buildFilter(ctx, mod, track);
    case 'eq':
      return buildEq(ctx, track);
    case 'saturation':
      return buildSaturation(ctx, track);
    case 'delay':
      return buildDelay(ctx, mod, track);
    case 'reverb':
      return buildReverb(ctx, track);
    case 'width':
      return buildWidth(ctx, mod, track);
    case 'compressor':
      return buildCompressor(ctx, track);
    case 'limiter':
      return buildLimiter(ctx, track);
    default:
      return buildGain(ctx, track);
  }
}

function buildGain(ctx: BaseAudioContext, track: <T extends AudioNode>(node: T) => T): Stage {
  const gain = track(ctx.createGain());
  return {
    input: gain,
    output: gain,
    apply(mod, immediate) {
      if (mod.type !== 'gain') return;
      setParam(ctx, gain.gain, dbToGain(mod.gainDb), immediate);
    },
  };
}

function buildFilter(
  ctx: BaseAudioContext,
  mod: FilterModule,
  track: <T extends AudioNode>(node: T) => T,
): Stage {
  const filter = track(ctx.createBiquadFilter());
  filter.type = mod.mode;
  return {
    input: filter,
    output: filter,
    apply(next, immediate) {
      if (next.type !== 'filter') return;
      setParam(ctx, filter.frequency, Math.min(next.freq, nyquist(ctx)), immediate);
      setParam(ctx, filter.Q, next.q, immediate);
    },
  };
}

function buildEq(ctx: BaseAudioContext, track: <T extends AudioNode>(node: T) => T): Stage {
  const bands = [0, 1, 2, 3].map(() => track(ctx.createBiquadFilter()));
  for (let i = 0; i < bands.length - 1; i++) bands[i]!.connect(bands[i + 1]!);
  return {
    input: bands[0]!,
    output: bands[bands.length - 1]!,
    apply(mod, immediate) {
      if (mod.type !== 'eq') return;
      mod.bands.forEach((band, index) => {
        const filter = bands[index];
        if (!filter) return;
        filter.type = band.mode;
        setParam(ctx, filter.frequency, Math.min(band.freq, nyquist(ctx)), immediate);
        setParam(ctx, filter.Q, band.q, immediate);
        setParam(ctx, filter.gain, band.gainDb, immediate);
      });
    },
  };
}

function buildSaturation(ctx: BaseAudioContext, track: <T extends AudioNode>(node: T) => T): Stage {
  const input = track(ctx.createGain());
  const dry = track(ctx.createGain());
  const wet = track(ctx.createGain());
  const shaper = track(ctx.createWaveShaper());
  shaper.oversample = '2x';
  const output = track(ctx.createGain());
  input.connect(dry);
  input.connect(shaper);
  shaper.connect(wet);
  dry.connect(output);
  wet.connect(output);
  let driveKey = '';
  return {
    input,
    output,
    apply(mod, immediate) {
      if (mod.type !== 'saturation') return;
      const key = mod.drive.toFixed(2);
      if (key !== driveKey) {
        shaper.curve = saturationCurve(mod.drive);
        driveKey = key;
      }
      setMix(ctx, dry.gain, wet.gain, mod.mix, immediate);
    },
  };
}

function buildDelay(
  ctx: BaseAudioContext,
  mod: DelayModule,
  track: <T extends AudioNode>(node: T) => T,
): Stage {
  const input = track(ctx.createGain());
  const dry = track(ctx.createGain());
  const wet = track(ctx.createGain());
  const output = track(ctx.createGain());
  input.connect(dry);
  dry.connect(output);

  if (!mod.pingPong) {
    const delay = track(ctx.createDelay(2));
    const feedback = track(ctx.createGain());
    input.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(output);
    return {
      input,
      output,
      apply(next, immediate) {
        if (next.type !== 'delay' || next.pingPong) return;
        setParam(ctx, delay.delayTime, next.timeMs / 1000, immediate);
        setParam(ctx, feedback.gain, next.feedback, immediate);
        setMix(ctx, dry.gain, wet.gain, next.mix, immediate);
      },
    };
  }

  const mono = track(ctx.createGain());
  forceMono(mono);
  const delayL = track(ctx.createDelay(2));
  const delayR = track(ctx.createDelay(2));
  const feedbackL = track(ctx.createGain());
  const feedbackR = track(ctx.createGain());
  const merge = track(ctx.createChannelMerger(2));
  input.connect(mono);
  mono.connect(delayL);
  delayL.connect(feedbackL);
  feedbackL.connect(delayR);
  delayR.connect(feedbackR);
  feedbackR.connect(delayL);
  delayL.connect(merge, 0, 0);
  delayR.connect(merge, 0, 1);
  merge.connect(wet);
  wet.connect(output);
  return {
    input,
    output,
    apply(next, immediate) {
      if (next.type !== 'delay' || !next.pingPong) return;
      const seconds = next.timeMs / 1000;
      setParam(ctx, delayL.delayTime, seconds, immediate);
      setParam(ctx, delayR.delayTime, seconds, immediate);
      setParam(ctx, feedbackL.gain, next.feedback, immediate);
      setParam(ctx, feedbackR.gain, next.feedback, immediate);
      setMix(ctx, dry.gain, wet.gain, next.mix, immediate);
    },
  };
}

function buildReverb(ctx: BaseAudioContext, track: <T extends AudioNode>(node: T) => T): Stage {
  const input = track(ctx.createGain());
  const dry = track(ctx.createGain());
  const wet = track(ctx.createGain());
  const pre = track(ctx.createDelay(1));
  const convolver = track(ctx.createConvolver());
  convolver.normalize = false;
  const output = track(ctx.createGain());
  input.connect(dry);
  dry.connect(output);
  input.connect(pre);
  pre.connect(convolver);
  convolver.connect(wet);
  wet.connect(output);
  let irKey = '';
  return {
    input,
    output,
    apply(mod, immediate) {
      if (mod.type !== 'reverb') return;
      const key = `${mod.decay}|${mod.size}|${mod.damp}|${ctx.sampleRate}`;
      if (key !== irKey) {
        convolver.buffer = makeReverbImpulse(ctx, mod);
        irKey = key;
      }
      setParam(ctx, pre.delayTime, mod.preDelayMs / 1000, immediate);
      setMix(ctx, dry.gain, wet.gain, mod.mix, immediate);
    },
  };
}

function buildWidth(
  ctx: BaseAudioContext,
  mod: WidthModule,
  track: <T extends AudioNode>(node: T) => T,
): Stage {
  const input = track(ctx.createGain());
  forceStereo(input);
  const split = track(ctx.createChannelSplitter(2));
  input.connect(split);

  const midL = track(ctx.createGain());
  const midR = track(ctx.createGain());
  midL.gain.value = 0.5;
  midR.gain.value = 0.5;
  split.connect(midL, 0);
  split.connect(midR, 1);
  const mid = track(ctx.createGain());
  forceMono(mid);
  midL.connect(mid);
  midR.connect(mid);

  const sideL = track(ctx.createGain());
  const sideR = track(ctx.createGain());
  sideL.gain.value = 0.5;
  sideR.gain.value = -0.5;
  split.connect(sideL, 0);
  split.connect(sideR, 1);
  const side = track(ctx.createGain());
  forceMono(side);
  sideL.connect(side);
  sideR.connect(side);

  const sideGain = track(ctx.createGain());
  forceMono(sideGain);
  const sideNeg = track(ctx.createGain());
  sideNeg.gain.value = -1;
  forceMono(sideNeg);
  const merge = track(ctx.createChannelMerger(2));

  if (mod.bassMonoHz >= 20) {
    const midLow = track(ctx.createBiquadFilter());
    const midHigh = track(ctx.createBiquadFilter());
    const sideHp = track(ctx.createBiquadFilter());
    midLow.type = 'lowpass';
    midHigh.type = 'highpass';
    sideHp.type = 'highpass';
    midLow.Q.value = 0.707;
    midHigh.Q.value = 0.707;
    sideHp.Q.value = 0.707;
    forceMono(midLow);
    forceMono(midHigh);
    forceMono(sideHp);
    mid.connect(midLow);
    mid.connect(midHigh);
    side.connect(sideHp);
    sideHp.connect(sideGain);
    midLow.connect(merge, 0, 0);
    midLow.connect(merge, 0, 1);
    midHigh.connect(merge, 0, 0);
    midHigh.connect(merge, 0, 1);
    sideGain.connect(merge, 0, 0);
    sideGain.connect(sideNeg);
    sideNeg.connect(merge, 0, 1);
    return {
      input,
      output: merge,
      apply(next, immediate) {
        if (next.type !== 'width') return;
        setParam(ctx, sideGain.gain, next.width, immediate);
        const hz = Math.min(Math.max(20, next.bassMonoHz), nyquist(ctx));
        setParam(ctx, midLow.frequency, hz, immediate);
        setParam(ctx, midHigh.frequency, hz, immediate);
        setParam(ctx, sideHp.frequency, hz, immediate);
      },
    };
  }

  side.connect(sideGain);
  mid.connect(merge, 0, 0);
  mid.connect(merge, 0, 1);
  sideGain.connect(merge, 0, 0);
  sideGain.connect(sideNeg);
  sideNeg.connect(merge, 0, 1);
  return {
    input,
    output: merge,
    apply(next, immediate) {
      if (next.type !== 'width') return;
      setParam(ctx, sideGain.gain, next.width, immediate);
    },
  };
}

function buildCompressor(ctx: BaseAudioContext, track: <T extends AudioNode>(node: T) => T): Stage {
  const comp = track(ctx.createDynamicsCompressor());
  comp.knee.value = 6;
  const makeup = track(ctx.createGain());
  comp.connect(makeup);
  return {
    input: comp,
    output: makeup,
    apply(mod, immediate) {
      if (mod.type !== 'compressor') return;
      setParam(ctx, comp.threshold, mod.thresholdDb, immediate);
      setParam(ctx, comp.ratio, mod.ratio, immediate);
      setParam(ctx, comp.attack, mod.attack, immediate);
      setParam(ctx, comp.release, mod.release, immediate);
      setParam(ctx, makeup.gain, dbToGain(mod.makeupDb), immediate);
    },
  };
}

function buildLimiter(ctx: BaseAudioContext, track: <T extends AudioNode>(node: T) => T): Stage {
  const comp = track(ctx.createDynamicsCompressor());
  comp.ratio.value = 20;
  comp.knee.value = 0;
  comp.attack.value = 0.003;
  const shaper = track(ctx.createWaveShaper());
  comp.connect(shaper);
  let ceilingKey = '';
  return {
    input: comp,
    output: shaper,
    apply(mod, immediate) {
      if (mod.type !== 'limiter') return;
      setParam(ctx, comp.threshold, mod.ceilingDb, immediate);
      setParam(ctx, comp.release, mod.release, immediate);
      const key = mod.ceilingDb.toFixed(1);
      if (key !== ceilingKey) {
        shaper.curve = ceilingCurve(mod.ceilingDb);
        ceilingKey = key;
      }
    },
  };
}

function buildMonitor(
  ctx: BaseAudioContext,
  mode: Exclude<SpeakerMonitor, 'off'>,
  track: <T extends AudioNode>(node: T) => T,
): { input: AudioNode; output: AudioNode } {
  const input = track(ctx.createGain());
  forceStereo(input);
  const split = track(ctx.createChannelSplitter(2));
  input.connect(split);
  const left = track(ctx.createGain());
  const right = track(ctx.createGain());
  left.gain.value = 0.5;
  right.gain.value = 0.5;
  split.connect(left, 0);
  split.connect(right, 1);
  const sum = track(ctx.createGain());
  forceMono(sum);
  left.connect(sum);
  right.connect(sum);
  let cursor: AudioNode = sum;
  if (mode === 'small-speaker') {
    const highpass = track(ctx.createBiquadFilter());
    const lowpass = track(ctx.createBiquadFilter());
    highpass.type = 'highpass';
    lowpass.type = 'lowpass';
    highpass.frequency.value = 150;
    lowpass.frequency.value = 6000;
    highpass.Q.value = 0.707;
    lowpass.Q.value = 0.707;
    forceMono(highpass);
    forceMono(lowpass);
    sum.connect(highpass);
    highpass.connect(lowpass);
    cursor = lowpass;
  }
  const merge = track(ctx.createChannelMerger(2));
  cursor.connect(merge, 0, 0);
  cursor.connect(merge, 0, 1);
  return { input, output: merge };
}

function makeReverbImpulse(ctx: BaseAudioContext, mod: ReverbModule): AudioBuffer {
  const seconds = Math.min(6, Math.max(0.2, mod.decay * (0.35 + mod.size)));
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const damp = mod.damp;
  const coeff = 1 - damp * 0.85;
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env =
        Math.pow(1 - t, 1.5 + damp * 3) * Math.exp((-3 * t) / Math.max(0.25, mod.decay / 2));
      const noise = Math.random() * 2 - 1;
      low += coeff * (noise - low);
      data[i] = low * env * 0.6;
    }
  }
  return buffer;
}

function saturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const amount = 1 + Math.min(1, Math.max(0, drive)) * 48;
  const norm = Math.tanh(amount);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(amount * x) / norm;
  }
  return curve;
}

function ceilingCurve(ceilingDb: number): Float32Array<ArrayBuffer> {
  const ceiling = Math.max(0.05, dbToGain(ceilingDb));
  const samples = 1024;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x / ceiling) * ceiling;
  }
  return curve;
}

function setMix(
  ctx: BaseAudioContext,
  dry: AudioParam,
  wet: AudioParam,
  mix: number,
  immediate: boolean,
) {
  const wetness = Math.min(1, Math.max(0, mix));
  setParam(ctx, dry, Math.cos((wetness * Math.PI) / 2), immediate);
  setParam(ctx, wet, Math.sin((wetness * Math.PI) / 2), immediate);
}

function setParam(ctx: BaseAudioContext, param: AudioParam, value: number, immediate: boolean) {
  if (immediate || ctx instanceof OfflineAudioContext) {
    param.setValueAtTime(value, ctx instanceof OfflineAudioContext ? 0 : ctx.currentTime);
    return;
  }
  param.setTargetAtTime(value, ctx.currentTime, 0.02);
}

function forceStereo(node: AudioNode) {
  node.channelCount = 2;
  node.channelCountMode = 'explicit';
  node.channelInterpretation = 'speakers';
}

function forceMono(node: AudioNode) {
  node.channelCount = 1;
  node.channelCountMode = 'explicit';
  node.channelInterpretation = 'speakers';
}

function nyquist(ctx: BaseAudioContext): number {
  return Math.max(40, ctx.sampleRate / 2 - 20);
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}
