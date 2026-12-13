import { ref, shallowRef, type Ref } from 'vue';
import { ApiError } from '@/api/client';

/**
 * Wraps an async loader into `data / loading / error` refs — the three UI states every
 * page renders (LoadingState, ErrorState, EmptyState).
 */
export function useAsync<T, A extends unknown[] = []>(loader: (...args: A) => Promise<T>) {
  const data = shallowRef<T | null>(null) as Ref<T | null>;
  const loading = ref(false);
  const error = ref<string | null>(null);
  let lastArgs: A | null = null;
  let token = 0;

  async function run(...args: A): Promise<T | null> {
    lastArgs = args;
    const current = ++token;
    loading.value = true;
    error.value = null;
    try {
      const result = await loader(...args);
      if (current === token) data.value = result;
      return result;
    } catch (err) {
      if (current === token) error.value = errorMessage(err);
      return null;
    } finally {
      if (current === token) loading.value = false;
    }
  }

  const retry = () => (lastArgs ? run(...lastArgs) : Promise.resolve(null));

  return { data, loading, error, run, retry };
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}
