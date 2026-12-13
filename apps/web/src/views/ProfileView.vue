<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { errorMessage } from '@/composables/useAsync';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toasts';

const auth = useAuthStore();
const toasts = useToastStore();

const name = ref(auth.user?.name ?? '');
const savingName = ref(false);
async function saveName() {
  savingName.value = true;
  try {
    await auth.updateProfile(name.value);
    toasts.success('Profile updated');
  } catch (err) {
    toasts.error(errorMessage(err));
  } finally {
    savingName.value = false;
  }
}

const pw = reactive({ current: '', next: '', confirm: '' });
const pwError = ref<string | null>(null);
const savingPw = ref(false);
const pwHint = computed(() => {
  if (!pw.next) return '';
  if (pw.next.length < 8) return 'At least 8 characters';
  if (!/[A-Za-z]/.test(pw.next) || !/\d/.test(pw.next)) return 'Use letters and digits';
  if (pw.confirm && pw.confirm !== pw.next) return 'Passwords do not match';
  return '';
});

async function changePassword() {
  pwError.value = null;
  if (pwHint.value) return;
  savingPw.value = true;
  try {
    await auth.changePassword(pw.current, pw.next);
    Object.assign(pw, { current: '', next: '', confirm: '' });
    toasts.success('Password changed. Other sessions were signed out.');
  } catch (err) {
    pwError.value = errorMessage(err);
  } finally {
    savingPw.value = false;
  }
}
</script>

<template>
  <section class="profile">
    <div class="page__header">
      <h1 class="page__title">Profile</h1>
    </div>
    <div class="settings__grid">
      <section class="card" aria-labelledby="profile-title">
        <h2 id="profile-title" class="card__title">Your details</h2>
        <form class="form" @submit.prevent="saveName">
          <label class="field">
            <span class="field__label">Email</span>
            <input :value="auth.user?.email" disabled />
          </label>
          <label class="field">
            <span class="field__label">Name</span>
            <input v-model="name" required maxlength="100" autocomplete="name" />
          </label>
          <div class="row">
            <button type="submit" class="btn btn--primary" :disabled="savingName || !name.trim()">
              Save
            </button>
          </div>
        </form>
      </section>

      <section class="card" aria-labelledby="password-title">
        <h2 id="password-title" class="card__title">Change password</h2>
        <form class="form" @submit.prevent="changePassword">
          <p v-if="pwError" class="form__error" role="alert">{{ pwError }}</p>
          <label class="field">
            <span class="field__label">Current password</span>
            <input v-model="pw.current" type="password" required autocomplete="current-password" />
          </label>
          <label class="field">
            <span class="field__label">New password</span>
            <input
              v-model="pw.next"
              type="password"
              required
              autocomplete="new-password"
              aria-describedby="pw-hint"
            />
          </label>
          <label class="field">
            <span class="field__label">Confirm new password</span>
            <input
              v-model="pw.confirm"
              type="password"
              required
              autocomplete="new-password"
              aria-describedby="pw-hint"
            />
          </label>
          <span id="pw-hint" class="field__hint" :class="{ field__error: pwHint }">
            {{ pwHint || '8+ characters with letters and digits' }}
          </span>
          <div class="row">
            <button
              type="submit"
              class="btn btn--primary"
              :disabled="savingPw || !pw.current || !pw.next || !!pwHint"
            >
              Change password
            </button>
          </div>
        </form>
      </section>
    </div>
  </section>
</template>
