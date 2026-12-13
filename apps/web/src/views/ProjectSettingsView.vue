<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ApiError } from '@/api/client';
import { projectsApi } from '@/api/projects';
import type { Invitation, Member, ProjectRole } from '@/api/types';
import BaseModal from '@/components/ui/BaseModal.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import ProjectTabs from '@/components/projects/ProjectTabs.vue';
import { errorMessage, useAsync } from '@/composables/useAsync';
import { useProject } from '@/composables/useProject';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toasts';

const props = defineProps<{ projectId: string }>();
const router = useRouter();
const auth = useAuthStore();
const toasts = useToastStore();

const projectId = computed(() => props.projectId);
const { project, loading, error, reload, isOwner } = useProject(projectId);

const members = useAsync((id: string) => projectsApi.members(id).then((r) => r.members));
const invitations = useAsync((id: string) =>
  projectsApi.invitations(id).then((r) => r.invitations),
);

watch(
  [projectId, isOwner],
  ([id, owner]) => {
    void members.run(id);
    if (owner) void invitations.run(id);
  },
  { immediate: true },
);

// ---- general settings ----
const details = reactive({ name: '', description: '' });
watch(project, (p) => {
  if (p) Object.assign(details, { name: p.name, description: p.description });
});
const savingDetails = ref(false);

async function saveDetails() {
  savingDetails.value = true;
  try {
    const { project: updated } = await projectsApi.update(props.projectId, details);
    project.value = updated;
    toasts.success('Project updated');
  } catch (err) {
    toasts.error(errorMessage(err));
  } finally {
    savingDetails.value = false;
  }
}

async function toggleArchive() {
  if (!project.value) return;
  const archived = !project.value.archivedAt;
  try {
    const { project: updated } = await projectsApi.update(props.projectId, { archived });
    project.value = updated;
    toasts.success(archived ? 'Project archived (read-only)' : 'Project restored');
  } catch (err) {
    toasts.error(errorMessage(err));
  }
}

const confirmDelete = ref(false);
const deleteConfirmText = ref('');
async function deleteProject() {
  try {
    await projectsApi.remove(props.projectId);
    toasts.success('Project deleted');
    await router.push({ name: 'projects' });
  } catch (err) {
    toasts.error(errorMessage(err));
  }
}

// ---- members ----
async function changeRole(member: Member, role: ProjectRole) {
  try {
    members.data.value = (
      await projectsApi.changeRole(props.projectId, member.userId, role)
    ).members;
    toasts.success(`${member.name} is now ${role.toLowerCase()}`);
    if (member.userId === auth.user?.id) void reload();
  } catch (err) {
    toasts.error(errorMessage(err));
    void members.retry();
  }
}

async function removeMember(member: Member) {
  const self = member.userId === auth.user?.id;
  if (!window.confirm(self ? 'Leave this project?' : `Remove ${member.name} from the project?`))
    return;
  try {
    await projectsApi.removeMember(props.projectId, member.userId);
    if (self) {
      toasts.info('You left the project');
      await router.push({ name: 'projects' });
      return;
    }
    members.data.value = members.data.value?.filter((m) => m.userId !== member.userId) ?? null;
    toasts.success(`${member.name} removed`);
  } catch (err) {
    toasts.error(errorMessage(err));
  }
}

// ---- invitations ----
const invite = reactive({ email: '', role: 'MEMBER' as 'MEMBER' | 'VIEWER' });
const inviteError = ref<string | null>(null);
const inviting = ref(false);

async function sendInvite() {
  inviteError.value = null;
  inviting.value = true;
  try {
    const { invitation } = await projectsApi.invite(
      props.projectId,
      invite.email.trim(),
      invite.role,
    );
    invitations.data.value = [invitation, ...(invitations.data.value ?? [])];
    toasts.success(`Invitation sent to ${invitation.invitee.name}`);
    invite.email = '';
  } catch (err) {
    inviteError.value =
      err instanceof ApiError && err.status === 404
        ? 'No registered user with this email'
        : errorMessage(err);
  } finally {
    inviting.value = false;
  }
}

async function revoke(invitation: Invitation) {
  try {
    await projectsApi.revokeInvitation(props.projectId, invitation.id);
    invitations.data.value = invitations.data.value?.filter((i) => i.id !== invitation.id) ?? null;
    toasts.success('Invitation revoked');
  } catch (err) {
    toasts.error(errorMessage(err));
  }
}

const roles: ProjectRole[] = ['OWNER', 'MEMBER', 'VIEWER'];
</script>

<template>
  <LoadingState v-if="loading && !project" label="Loading project…" />
  <ErrorState v-else-if="error" :message="error" @retry="reload" />
  <section v-else-if="project" class="settings">
    <ProjectTabs :project="project" />

    <div class="settings__grid">
      <section v-if="isOwner" class="card" aria-labelledby="general-title">
        <h2 id="general-title" class="card__title">General</h2>
        <form class="form" @submit.prevent="saveDetails">
          <label class="field">
            <span class="field__label">Name</span>
            <input
              v-model="details.name"
              required
              maxlength="100"
              :disabled="!!project.archivedAt"
            />
          </label>
          <label class="field">
            <span class="field__label">Description</span>
            <textarea
              v-model="details.description"
              maxlength="2000"
              rows="3"
              :disabled="!!project.archivedAt"
            />
          </label>
          <div class="row">
            <button
              type="submit"
              class="btn btn--primary"
              :disabled="savingDetails || !!project.archivedAt"
            >
              Save
            </button>
          </div>
        </form>
        <hr class="divider" />
        <div class="danger-zone">
          <button type="button" class="btn btn--secondary" @click="toggleArchive">
            {{ project.archivedAt ? 'Restore project' : 'Archive project' }}
          </button>
          <button type="button" class="btn btn--danger" @click="confirmDelete = true">
            Delete project
          </button>
        </div>
      </section>

      <section class="card" aria-labelledby="members-title">
        <h2 id="members-title" class="card__title">Members</h2>
        <LoadingState v-if="members.loading.value && !members.data.value" />
        <ErrorState
          v-else-if="members.error.value"
          :message="members.error.value"
          @retry="members.retry"
        />
        <ul v-else class="list" aria-label="Project members">
          <li v-for="member in members.data.value" :key="member.userId" class="list__item member">
            <div class="member__info">
              <span class="avatar" aria-hidden="true">{{
                member.name.charAt(0).toUpperCase()
              }}</span>
              <div>
                <div class="member__name">
                  {{ member.name }}
                  <span v-if="member.userId === auth.user?.id" class="muted">(you)</span>
                </div>
                <div class="muted small">{{ member.email }}</div>
              </div>
            </div>
            <div class="member__actions">
              <select
                v-if="isOwner"
                :value="member.role"
                :aria-label="`Role of ${member.name}`"
                @change="
                  changeRole(member, ($event.target as HTMLSelectElement).value as ProjectRole)
                "
              >
                <option v-for="r in roles" :key="r" :value="r">{{ r.toLowerCase() }}</option>
              </select>
              <span v-else class="badge">{{ member.role.toLowerCase() }}</span>
              <button
                v-if="isOwner || member.userId === auth.user?.id"
                type="button"
                class="btn btn--sm btn--secondary"
                @click="removeMember(member)"
              >
                {{ member.userId === auth.user?.id ? 'Leave' : 'Remove' }}
              </button>
            </div>
          </li>
        </ul>
      </section>

      <section v-if="isOwner" class="card" aria-labelledby="invite-title">
        <h2 id="invite-title" class="card__title">Invite people</h2>
        <p class="muted small">Only users who already have an account can be invited.</p>
        <form class="form form--inline" @submit.prevent="sendInvite">
          <label class="field grow">
            <span class="field__label">Email</span>
            <input
              v-model="invite.email"
              type="email"
              required
              placeholder="colleague@example.com"
            />
          </label>
          <label class="field">
            <span class="field__label">Role</span>
            <select v-model="invite.role">
              <option value="MEMBER">member</option>
              <option value="VIEWER">viewer</option>
            </select>
          </label>
          <button
            type="submit"
            class="btn btn--primary"
            :disabled="inviting || !invite.email || !!project.archivedAt"
          >
            Invite
          </button>
        </form>
        <p v-if="inviteError" class="form__error" role="alert">{{ inviteError }}</p>

        <h3 class="card__subtitle">Pending invitations</h3>
        <LoadingState v-if="invitations.loading.value && !invitations.data.value" />
        <ErrorState
          v-else-if="invitations.error.value"
          :message="invitations.error.value"
          @retry="invitations.retry"
        />
        <EmptyState v-else-if="!invitations.data.value?.length" title="No pending invitations" />
        <ul v-else class="list">
          <li v-for="inv in invitations.data.value" :key="inv.id" class="list__item member">
            <div>
              <div class="member__name">{{ inv.invitee.name }}</div>
              <div class="muted small">{{ inv.invitee.email }} · {{ inv.role.toLowerCase() }}</div>
            </div>
            <button type="button" class="btn btn--sm btn--secondary" @click="revoke(inv)">
              Revoke
            </button>
          </li>
        </ul>
      </section>
    </div>

    <BaseModal
      v-if="confirmDelete"
      title="Delete project?"
      size="sm"
      @close="confirmDelete = false"
    >
      <p>
        This permanently deletes <strong>{{ project.name }}</strong> with all columns, tasks and
        comments. Type the project name to confirm.
      </p>
      <label class="field">
        <span class="sr-only">Project name</span>
        <input v-model="deleteConfirmText" :placeholder="project.name" />
      </label>
      <template #footer>
        <button type="button" class="btn btn--secondary" @click="confirmDelete = false">
          Cancel
        </button>
        <button
          type="button"
          class="btn btn--danger"
          :disabled="deleteConfirmText !== project.name"
          @click="deleteProject"
        >
          Delete forever
        </button>
      </template>
    </BaseModal>
  </section>
</template>
