<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ApiError } from '@/api/client';
import { errorMessage } from '@/composables/useAsync';
import { useAuthStore } from '@/stores/auth';
import AuthCard from './AuthCard.vue';

const auth = useAuthStore();
const router = useRouter();

const form = reactive({ name: '', email: '', password: '', confirm: '' });
const error = ref<string | null>(null);
const fieldErrors = ref<Record<string, string>>({});
const submitting = ref(false);

/** Mirrors the server-side password policy for instant feedback. */
const passwordHint = computed(() => {
  const p = form.password;
  if (!p) return '';
  if (p.length < 8) return 'At least 8 characters';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Use letters and digits';
  return '';
});
const mismatch = computed(() => form.confirm !== '' && form.confirm !== form.password);

async function submit() {
  error.value = null;
  fieldErrors.value = {};
  if (passwordHint.value || mismatch.value) return;
  submitting.value = true;
  try {
    await auth.register({
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
    });
    await router.push('/projects');
  } catch (err) {
    error.value = errorMessage(err);
    if (err instanceof ApiError) fieldErrors.value = err.fieldErrors;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <AuthCard title="Create account" subtitle="Start organising your team’s work.">
    <form class="form" novalidate @submit.prevent="submit">
      <p v-if="error" class="form__error" role="alert">{{ error }}</p>
      <label class="field">
        <span class="field__label">Name</span>
        <input
          v-model="form.name"
          name="name"
          autocomplete="name"
          required
          maxlength="100"
          autofocus
        />
        <span v-if="fieldErrors.name" class="field__error">{{ fieldErrors.name }}</span>
      </label>
      <label class="field">
        <span class="field__label">Email</span>
        <input v-model="form.email" type="email" name="email" autocomplete="email" required />
        <span v-if="fieldErrors.email" class="field__error">{{ fieldErrors.email }}</span>
      </label>
      <div class="field">
        <label class="field__label" for="register-password">Password</label>
        <input
          id="register-password"
          v-model="form.password"
          type="password"
          name="password"
          autocomplete="new-password"
          required
          aria-describedby="password-hint"
        />
        <span id="password-hint" class="field__hint" :class="{ field__error: passwordHint }">
          {{ passwordHint || fieldErrors.password || '8+ characters, letters and digits' }}
        </span>
      </div>
      <label class="field">
        <span class="field__label">Confirm password</span>
        <input
          v-model="form.confirm"
          type="password"
          name="confirm"
          autocomplete="new-password"
          required
        />
        <span v-if="mismatch" class="field__error">Passwords do not match</span>
      </label>
      <button type="submit" class="btn btn--primary btn--block" :disabled="submitting">
        {{ submitting ? 'Creating account…' : 'Create account' }}
      </button>
    </form>
    <p class="auth-card__footer">
      Already have an account? <RouterLink :to="{ name: 'login' }">Sign in</RouterLink>
    </p>
  </AuthCard>
</template>
