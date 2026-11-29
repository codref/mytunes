import { ref } from 'vue';
import { mergeAttributes, Node, type NodeViewRendererProps } from '@tiptap/core';

/** Chips are rendered outside the tab tree, so they watch this instead of onDeactivated. */
export const lyricDecorActive = ref(true);
import { VueRenderer } from '@tiptap/vue-3';
import {
  attrsToDecoration,
  decorationLabel,
  decorationToAttrs,
  decorationToToken,
  parseLyricLine,
} from '@/models/lyricDecorations';
import DecorationChip from '@/components/lyricDecor/DecorationChip.vue';

const ATTR_KEYS = [
  'type',
  'ref',
  'name',
  'gender',
  'range',
  'timbre',
  'delivery',
  'language',
  'notes',
  'together',
  'bpm',
  'meter',
  'feel',
  'detail',
  'value',
  'description',
] as const;

export const LyricDecorationNode = Node.create({
  name: 'lyricDecoration',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return Object.fromEntries(
      ATTR_KEYS.map((key) => [key, { default: key === 'type' ? 'singer' : '' }]),
    );
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-lyric-decoration]',
        getAttrs: (element) => {
          if (!(element instanceof HTMLElement)) return false;
          const token = element.getAttribute('data-token') ?? '';
          const decoration = parseLyricLine(token).find((segment) => segment.kind === 'decoration');
          if (!decoration || decoration.kind !== 'decoration') return false;
          return decorationToAttrs(decoration.decoration);
        },
      },
    ];
  },

  renderHTML({ node }) {
    const decoration = attrsToDecoration(node.attrs);
    return [
      'span',
      mergeAttributes({
        'data-lyric-decoration': decoration.type,
        'data-token': decorationToToken(decoration),
        contenteditable: 'false',
      }),
      decorationLabel(decoration),
    ];
  },

  addNodeView() {
    return (props) => mountDecorationChip(props);
  },
});

/**
 * TipTap's VueNodeViewRenderer wraps the SFC in a component that drops the
 * compiled render function under Vue 3.5, so the chip never mounts.
 * VueRenderer renders the SFC directly.
 */
function mountDecorationChip({
  editor,
  node,
  getPos,
  decorations,
  innerDecorations,
  extension,
  HTMLAttributes,
  view,
}: NodeViewRendererProps) {
  let current = node;
  let renderer: VueRenderer;
  try {
    renderer = new VueRenderer(DecorationChip, {
    editor,
    props: {
      editor,
      node,
      decorations,
      innerDecorations,
      view,
      selected: false,
      extension,
      HTMLAttributes,
      getPos,
      updateAttributes: (attributes: Record<string, unknown>) => {
        if (view.isDestroyed) return;
        const pos = readPos(getPos);
        if (pos === undefined) return;
        const live = view.state.doc.nodeAt(pos);
        if (!live) return;
        view.dispatch(
          view.state.tr.setNodeMarkup(pos, undefined, {
            ...live.attrs,
            ...attributes,
          }),
        );
      },
      deleteNode: () => {
        if (view.isDestroyed) return;
        const pos = readPos(getPos);
        if (pos === undefined) return;
        const live = view.state.doc.nodeAt(pos);
        if (!live) return;
        view.dispatch(view.state.tr.delete(pos, pos + live.nodeSize));
      },
    },
  });
  } catch {
    return plainChip(node);
  }

  const dom = renderer.element;
  if (!(dom instanceof HTMLElement)) {
    renderer.destroy();
    return plainChip(node);
  }

  return {
    dom,
    update(updated: typeof node) {
      if (updated.type !== current.type) return false;
      current = updated;
      try {
        renderer.updateProps({ node: updated });
      } catch {
        return false;
      }
      return true;
    },
    selectNode() {
      try {
        renderer.updateProps({ selected: true });
      } catch {
        /* The tab panel is leaving. */
      }
    },
    deselectNode() {
      try {
        renderer.updateProps({ selected: false });
      } catch {
        /* The tab panel is leaving. */
      }
    },
    stopEvent(event: Event) {
      if (!(event.target instanceof Element) || !dom.contains(event.target)) return false;
      if (event.target.closest('[data-drag-handle]')) return false;
      if (event.type === 'drop' || event.type.startsWith('drag')) return false;
      return Boolean(event.target.closest('button, input, textarea, select'));
    },
    ignoreMutation() {
      return true;
    },
    destroy() {
      try {
        renderer.destroy();
      } catch {
        /* Quasar removes the panel while the chip menu is still open. */
      }
    },
  };
}

function plainChip(node: NodeViewRendererProps['node']) {
  const dom = document.createElement('span');
  dom.textContent = decorationLabel(attrsToDecoration(node.attrs));
  return { dom, ignoreMutation: () => true };
}

function readPos(getPos: NodeViewRendererProps['getPos']): number | undefined {
  try {
    const pos = getPos();
    return typeof pos === 'number' ? pos : undefined;
  } catch {
    return undefined;
  }
}
