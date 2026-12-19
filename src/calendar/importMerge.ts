/**
 * Import du calendrier du téléphone : les éditions locales ne sont jamais
 * écrasées. La version appareil écartée est conservée pour relecture.
 */

export type ImportableEvent = {
  id: string;
  title: string;
  date: string;
  start: string | null;
  durationMin: number;
  memberIds: string[];
  location?: string;
  notes?: string;
  visibility?: string;
  visibleMemberIds?: string[];
  reminderMinutes?: number[];
  createdBy: string;
  updatedAt: number;
  importedAt?: number;
  source?: string;
  deviceCalendarId?: string;
  deviceEventId?: string;
  repeat?: string;
  familyId?: string;
};

export type ImportMergeResult<T extends ImportableEvent> = {
  winner: T;
  keptLocal: boolean;
  retained: T | null;
};

function localWasEdited<T extends ImportableEvent>(local: T): boolean {
  if (typeof local.importedAt === 'number') return local.updatedAt > local.importedAt;
  // Copie déjà présente sans tampon d'import : on la conserve.
  return true;
}

export function mergeImportedEvent<T extends ImportableEvent>(local: T | null, incoming: T, importedAt: number): ImportMergeResult<T> {
  if (!local) {
    return {
      winner: { ...incoming, importedAt, updatedAt: incoming.updatedAt || importedAt },
      keptLocal: false,
      retained: null,
    };
  }

  const edited = localWasEdited(local);
  if (edited) {
    return { winner: local, keptLocal: true, retained: incoming };
  }

  const winner: T = {
    ...incoming,
    memberIds: local.memberIds.length > 0 ? local.memberIds : incoming.memberIds,
    visibility: local.visibility ?? incoming.visibility,
    visibleMemberIds: local.visibleMemberIds ?? incoming.visibleMemberIds,
    reminderMinutes: local.reminderMinutes ?? incoming.reminderMinutes,
    createdBy: local.createdBy || incoming.createdBy,
    importedAt,
    updatedAt: importedAt,
  };
  const same =
    local.title === winner.title &&
    local.date === winner.date &&
    local.start === winner.start &&
    local.durationMin === winner.durationMin &&
    (local.location ?? '') === (winner.location ?? '') &&
    (local.notes ?? '') === (winner.notes ?? '');
  return { winner: same ? local : winner, keptLocal: false, retained: same ? null : local };
}

export function mergeImportedEvents<T extends ImportableEvent>(
  localEvents: T[],
  incoming: T[],
  importedAt: number,
): { events: T[]; keptLocal: number; applied: number; retained: T[] } {
  const events = [...localEvents];
  const retained: T[] = [];
  let keptLocal = 0;
  let applied = 0;
  for (const event of incoming) {
    const index = events.findIndex((row) => row.id === event.id);
    const local = index >= 0 ? events[index]! : null;
    const merged = mergeImportedEvent(local, event, importedAt);
    if (merged.keptLocal) keptLocal += 1;
    else applied += 1;
    if (merged.retained) retained.push(merged.retained);
    if (index >= 0) events[index] = merged.winner;
    else events.push(merged.winner);
  }
  return { events, keptLocal, applied, retained };
}
