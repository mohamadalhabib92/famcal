/**
 * Écriture vers l'agenda de l'appareil. « default » n'est pas un identifiant
 * réel : on résout un agenda autorisé, et un événement déjà recopié est mis
 * à jour au lieu d'être recréé.
 */

export type DeviceCalendarInfo = {
  id: string;
  title?: string;
  allowsModifications?: boolean;
};

export type DeviceMirror = {
  calendarId: string;
  deviceEventId: string;
};

export function resolveWritableCalendarId(requested: string | null | undefined, calendars: DeviceCalendarInfo[]): string | null {
  const writable = calendars.filter((calendar) => calendar.allowsModifications !== false && calendar.id && calendar.id !== 'default');
  if (requested && requested !== 'default') {
    const exact = calendars.find((calendar) => calendar.id === requested);
    if (exact && exact.allowsModifications !== false) return exact.id;
  }
  return writable[0]?.id ?? null;
}

export function planDeviceWrite(existing: DeviceMirror | null | undefined, calendarId: string | null): { action: 'create' | 'update' | 'skip'; calendarId: string | null; deviceEventId: string | null } {
  if (!calendarId) return { action: 'skip', calendarId: null, deviceEventId: null };
  if (existing?.deviceEventId && existing.calendarId === calendarId) {
    return { action: 'update', calendarId, deviceEventId: existing.deviceEventId };
  }
  return { action: 'create', calendarId, deviceEventId: null };
}

export function rememberMirror(
  mirrors: Record<string, DeviceMirror> | undefined,
  eventId: string,
  mirror: DeviceMirror,
): Record<string, DeviceMirror> {
  return { ...(mirrors ?? {}), [eventId]: mirror };
}
