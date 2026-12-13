<script setup lang="ts">
import { reactive, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { errorMessage } from '@/composables/useAsync';
import { useAuthStore } from '@/stores/auth';
import AuthCard from './AuthCard.vue';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const form = reactive({ email: '', password: '' });
const error = ref<string | null>(null);
const submitting = ref(false);

async function submit() {
  error.value = null;
  submitting.value = true;
  try {
    await auth.login(form.email.trim(), form.password);
    const redirect =
      typeof route.query['redirect'] === 'string' ? route.query['redirect'] : '/projects';
    // Only allow in-app redirects (open-redirect protection).
    await router.push(
      redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/projects',
    );
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <AuthCard title="Sign in" subtitle="Welcome back! Manage your projects in real time.">
    <form class="form" novalidate @submit.prevent="submit">
      <p v-if="error" class="form__error" role="alert">{{ error }}</p>
      <label class="field">
        <span class="field__label">Email</span>
        <input
          v-model="form.email"
          type="email"
          name="email"
          autocomplete="email"
          required
          autofocus
        />
      </label>
      <label class="field">
        <span class="field__label">Password</span>
        <input
          v-model="form.password"
          type="password"
          name="password"
          autocomplete="current-password"
          required
        />
      </label>
      <button type="submit" class="btn btn--primary btn--block" :disabled="submitting">
        {{ submitting ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>
    <p class="auth-card__footer">
      No account yet? <RouterLink :to="{ name: 'register' }">Create one</RouterLink>
    </p>
  </AuthCard>
</template>
