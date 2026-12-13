export interface PresenceUser {
  id: string;
  name: string;
}

/**
 * Who is looking at which board. A user may have several tabs (sockets) open, so we
 * count sockets per user and only report a user as gone when the last one leaves.
 */
export class PresenceTracker {
  private readonly boards = new Map<
    string,
    Map<string, { user: PresenceUser; sockets: Set<string> }>
  >();

  join(projectId: string, socketId: string, user: PresenceUser): boolean {
    const board = this.boards.get(projectId) ?? new Map();
    this.boards.set(projectId, board);
    const entry = board.get(user.id) ?? { user, sockets: new Set<string>() };
    const isNew = entry.sockets.size === 0;
    entry.sockets.add(socketId);
    board.set(user.id, entry);
    return isNew;
  }

  /** Returns true if the user has no sockets left on that board. */
  leave(projectId: string, socketId: string, userId: string): boolean {
    const board = this.boards.get(projectId);
    const entry = board?.get(userId);
    if (!board || !entry) return false;
    entry.sockets.delete(socketId);
    if (entry.sockets.size > 0) return false;
    board.delete(userId);
    if (board.size === 0) this.boards.delete(projectId);
    return true;
  }

  /** Removes a socket from all boards; returns the boards where the user went offline. */
  leaveAll(socketId: string, userId: string): string[] {
    const left: string[] = [];
    for (const projectId of [...this.boards.keys()]) {
      if (
        this.boards.get(projectId)?.get(userId)?.sockets.has(socketId) &&
        this.leave(projectId, socketId, userId)
      ) {
        left.push(projectId);
      }
    }
    return left;
  }

  list(projectId: string): PresenceUser[] {
    return [...(this.boards.get(projectId)?.values() ?? [])]
      .map((e) => e.user)
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
