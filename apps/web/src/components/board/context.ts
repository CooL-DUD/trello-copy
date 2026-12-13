import { inject, provide, type ComputedRef, type InjectionKey } from 'vue';

export interface BoardContext {
  projectId: ComputedRef<string>;
  canEdit: ComputedRef<boolean>;
}

const KEY: InjectionKey<BoardContext> = Symbol('board');

export const provideBoardContext = (ctx: BoardContext) => provide(KEY, ctx);

export function useBoardContext(): BoardContext {
  const ctx = inject(KEY);
  if (!ctx) throw new Error('Board context is not provided');
  return ctx;
}
