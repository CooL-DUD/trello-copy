import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

declare module 'vue-router' {
  interface RouteMeta {
    /** Page requires a signed-in user. */
    requiresAuth?: boolean;
    /** Page is only for anonymous users (login/register). */
    guestOnly?: boolean;
    title?: string;
  }
}

export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/projects' },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { guestOnly: true, title: 'Sign in' },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { guestOnly: true, title: 'Create account' },
  },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      {
        path: 'projects',
        name: 'projects',
        component: () => import('@/views/ProjectsView.vue'),
        meta: { title: 'Projects' },
      },
      {
        path: 'projects/:projectId',
        name: 'board',
        component: () => import('@/views/BoardView.vue'),
        props: true,
        meta: { title: 'Board' },
        children: [
          {
            path: 'tasks/:taskId',
            name: 'task',
            component: () => import('@/components/board/TaskModal.vue'),
            props: true,
            meta: { title: 'Task' },
          },
        ],
      },
      {
        path: 'projects/:projectId/stats',
        name: 'stats',
        component: () => import('@/views/StatsView.vue'),
        props: true,
        meta: { title: 'Statistics' },
      },
      {
        path: 'projects/:projectId/settings',
        name: 'project-settings',
        component: () => import('@/views/ProjectSettingsView.vue'),
        props: true,
        meta: { title: 'Project settings' },
      },
      {
        path: 'my-tasks',
        name: 'my-tasks',
        component: () => import('@/views/MyTasksView.vue'),
        meta: { title: 'My tasks' },
      },
      {
        path: 'invitations',
        name: 'invitations',
        component: () => import('@/views/InvitationsView.vue'),
        meta: { title: 'Invitations' },
      },
      {
        path: 'profile',
        name: 'profile',
        component: () => import('@/views/ProfileView.vue'),
        meta: { title: 'Profile' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: 'Not found' },
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

/** Auth guard: waits for session restore, then enforces requiresAuth / guestOnly. */
router.beforeEach(async (to) => {
  const auth = useAuthStore();
  await auth.init();
  if (to.matched.some((r) => r.meta.requiresAuth) && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }
  if (to.meta.guestOnly && auth.isAuthenticated) return { name: 'projects' };
  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Trello Copy` : 'Trello Copy';
});
