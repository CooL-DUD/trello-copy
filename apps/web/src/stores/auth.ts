import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { authApi } from '@/api/auth';
import type { User } from '@/api/types';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null);
  const initialized = ref(false);
  let initPromise: Promise<void> | null = null;

  const isAuthenticated = computed(() => user.value !== null);

  /** Restores the session from cookies once per page load. */
  function init(): Promise<void> {
    initPromise ??= authApi
      .me()
      .then((res) => {
        user.value = res.user;
      })
      .catch(() => {
        user.value = null;
      })
      .finally(() => {
        initialized.value = true;
      });
    return initPromise;
  }

  async function login(email: string, password: string) {
    user.value = (await authApi.login(email, password)).user;
  }

  async function register(data: { email: string; name: string; password: string }) {
    user.value = (await authApi.register(data)).user;
  }

  async function logout() {
    try {
      await authApi.logout();
    } finally {
      clearSession();
    }
  }

  async function updateProfile(name: string) {
    user.value = (await authApi.updateProfile(name)).user;
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    user.value = (await authApi.changePassword(currentPassword, newPassword)).user;
  }

  function clearSession() {
    user.value = null;
  }

  return {
    user,
    initialized,
    isAuthenticated,
    init,
    login,
    register,
    logout,
    updateProfile,
    changePassword,
    clearSession,
  };
});
