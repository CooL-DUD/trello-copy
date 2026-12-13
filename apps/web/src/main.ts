import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { onSessionExpired } from '@/api/client';
import { router } from '@/router';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toasts';
import App from './App.vue';
import './styles/main.css';

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);
app.use(router);

// Refresh token rejected → drop the session and go to the login page.
onSessionExpired(() => {
  const auth = useAuthStore(pinia);
  if (!auth.isAuthenticated) return;
  auth.clearSession();
  useToastStore(pinia).info('Your session has expired. Please sign in again.');
  void router.push({ name: 'login', query: { redirect: router.currentRoute.value.fullPath } });
});

app.mount('#app');
