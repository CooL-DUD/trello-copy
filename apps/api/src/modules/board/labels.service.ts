import { prisma } from '../../db/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { conflict, notFound } from '../../lib/errors.js';
import { publish } from '../../lib/events.js';

const toDto = (l: { id: string; name: string; color: string }) => ({
  id: l.id,
  name: l.name,
  color: l.color,
});

function rethrowDuplicate(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    throw conflict('A label with this name already exists');
  }
  throw err;
}

export async function listLabels(projectId: string) {
  const labels = await prisma.label.findMany({ where: { projectId }, orderBy: { name: 'asc' } });
  return labels.map(toDto);
}

export async function createLabel(
  projectId: string,
  actorId: string,
  input: { name: string; color: string },
) {
  const label = await prisma.label
    .create({ data: { projectId, ...input } })
    .catch(rethrowDuplicate);
  const dto = toDto(label);
  publish({ room: { projectId }, event: 'label:created', data: dto, actorId });
  return dto;
}

export async function updateLabel(
  projectId: string,
  actorId: string,
  labelId: string,
  input: { name?: string; color?: string },
) {
  const existing = await prisma.label.findFirst({ where: { id: labelId, projectId } });
  if (!existing) throw notFound('Label not found');
  const label = await prisma.label
    .update({ where: { id: labelId }, data: input })
    .catch(rethrowDuplicate);
  const dto = toDto(label);
  publish({ room: { projectId }, event: 'label:updated', data: dto, actorId });
  return dto;
}

export async function deleteLabel(projectId: string, actorId: string, labelId: string) {
  const { count } = await prisma.label.deleteMany({ where: { id: labelId, projectId } });
  if (count === 0) throw notFound('Label not found');
  publish({ room: { projectId }, event: 'label:deleted', data: { labelId }, actorId });
}
