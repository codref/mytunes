import { useQuasar } from 'quasar';
import { storeToRefs } from 'pinia';
import { useLibraryStore } from '@/stores/library';

/**
 * Confirm discarding unsaved pattern edits before navigating/opening another song.
 * Returns true if the caller may proceed.
 */
export function useConfirmDiscard() {
  const $q = useQuasar();
  const library = useLibraryStore();
  const { isDirty } = storeToRefs(library);

  async function confirmDiscard(opts?: {
    title?: string;
    message?: string;
    okLabel?: string;
  }): Promise<boolean> {
    if (!isDirty.value) return true;
    return new Promise((resolve) => {
      $q.dialog({
        title: opts?.title ?? 'Unsaved changes',
        message: opts?.message ?? 'Open another song without saving the current one?',
        cancel: { label: 'Cancel', flat: true },
        ok: { label: opts?.okLabel ?? 'Discard', color: 'negative' },
        persistent: true,
      })
        .onOk(() => resolve(true))
        .onCancel(() => resolve(false))
        .onDismiss(() => resolve(false));
    });
  }

  return { confirmDiscard, isDirty };
}
