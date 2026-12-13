import { defineStore } from 'pinia';
import { ref } from 'vue';

export type ToastKind = 'success' | 'error' | 'info';
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; run: () => void };
}

let nextId = 1;

export const useToastStore = defineStore('toasts', () => {
  const toasts = ref<Toast[]>([]);

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }

  function push(
    kind: ToastKind,
    message: string,
    options: { action?: Toast['action']; timeout?: number } = {},
  ) {
    const id = nextId++;
    toasts.value.push({ id, kind, message, action: options.action });
    const timeout = options.timeout ?? (kind === 'error' ? 6000 : 3500);
    if (timeout > 0) setTimeout(() => dismiss(id), timeout);
    return id;
  }

  return {
    toasts,
    dismiss,
    push,
    success: (m: string) => push('success', m),
    error: (m: string, options?: { action?: Toast['action']; timeout?: number }) =>
      push('error', m, options),
    info: (m: string) => push('info', m),
  };
});
