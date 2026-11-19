export type DiffKind = 'equal' | 'remove' | 'add';

export interface DiffToken {
  text: string;
  kind: DiffKind;
}

export type DiffLine =
  | { kind: 'equal'; tokens: DiffToken[] }
  | { kind: 'change'; tokens: DiffToken[] }
  | { kind: 'collapsed'; count: number };

export interface InlineDiffModel {
  multiline: boolean;
  tokens: DiffToken[];
  lines: DiffLine[];
}

interface DiffOp<T> {
  kind: DiffKind;
  value: T;
}

function tokenize(text: string): string[] {
  if (!text) return [];
  return text.split(/(\s+)/).filter((part) => part.length > 0);
}

/** Token LCS. Exact match, so case and spacing stay visible. */
function diffSequence<T>(left: T[], right: T[], same: (a: T, b: T) => boolean): DiffOp<T>[] {
  const n = left.length;
  const m = right.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    const row = dp[i]!;
    const next = dp[i + 1]!;
    for (let j = m - 1; j >= 0; j -= 1) {
      if (same(left[i]!, right[j]!)) row[j] = next[j + 1]! + 1;
      else row[j] = Math.max(next[j]!, row[j + 1]!);
    }
  }

  const ops: DiffOp<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (same(left[i]!, right[j]!)) {
      ops.push({ kind: 'equal', value: left[i]! });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      ops.push({ kind: 'remove', value: left[i]! });
      i += 1;
    } else {
      ops.push({ kind: 'add', value: right[j]! });
      j += 1;
    }
  }
  while (i < n) {
    ops.push({ kind: 'remove', value: left[i]! });
    i += 1;
  }
  while (j < m) {
    ops.push({ kind: 'add', value: right[j]! });
    j += 1;
  }
  return ops;
}

function wordDiff(previous: string, current: string): DiffToken[] {
  return diffSequence(tokenize(previous), tokenize(current), (a, b) => a === b).map((op) => ({
    text: op.value,
    kind: op.kind,
  }));
}

function lineDiff(previous: string, current: string): DiffLine[] {
  const ops = diffSequence(previous.split('\n'), current.split('\n'), (a, b) => a === b);
  const lines: DiffLine[] = [];
  let index = 0;
  while (index < ops.length) {
    if (ops[index]!.kind === 'equal') {
      const equals: string[] = [];
      while (index < ops.length && ops[index]!.kind === 'equal') {
        equals.push(ops[index]!.value);
        index += 1;
      }
      if (equals.length >= 2) {
        lines.push({ kind: 'collapsed', count: equals.length });
      } else {
        lines.push({
          kind: 'equal',
          tokens: [{ text: equals[0] ?? '', kind: 'equal' }],
        });
      }
      continue;
    }

    const removed: string[] = [];
    const added: string[] = [];
    while (index < ops.length && ops[index]!.kind !== 'equal') {
      if (ops[index]!.kind === 'remove') removed.push(ops[index]!.value);
      else added.push(ops[index]!.value);
      index += 1;
    }
    const pairs = Math.min(removed.length, added.length);
    for (let pair = 0; pair < pairs; pair += 1) {
      lines.push({ kind: 'change', tokens: wordDiff(removed[pair]!, added[pair]!) });
    }
    for (let pair = pairs; pair < removed.length; pair += 1) {
      lines.push({ kind: 'change', tokens: [{ text: removed[pair]!, kind: 'remove' }] });
    }
    for (let pair = pairs; pair < added.length; pair += 1) {
      lines.push({ kind: 'change', tokens: [{ text: added[pair]!, kind: 'add' }] });
    }
  }
  return lines;
}

/** Single-column diff of the previous text against the current value. */
export function buildInlineDiff(previous: string, current: string): InlineDiffModel {
  const multiline = previous.includes('\n') || current.includes('\n');
  if (!multiline) {
    return { multiline: false, tokens: wordDiff(previous, current), lines: [] };
  }
  return { multiline: true, tokens: [], lines: lineDiff(previous, current) };
}
