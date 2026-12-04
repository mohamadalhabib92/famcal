import { isConfigured } from '../kit/config';
import { foldRemote, type Snap } from './snapshot';
import type { SyncRecord } from './merge';

/** Vrai seulement si l’URL et la clé anon sont renseignées, hors placeholder YOUR_*. */
export function liveSyncConfigured(url: string | undefined, key: string | undefined): boolean {
  return isConfigured(url) && isConfigured(key);
}

/**
 * L’appareil B applique l’événement écrit par A, par la même fusion que la synchro.
 * Aucune requête : l’appel réseau reste dans le script, et seulement si Supabase est configuré.
 */
export function deliverToDeviceB(deviceB: Snap, fromA: SyncRecord): Snap {
  return foldRemote(deviceB, [fromA]);
}

export function deviceBSees(deviceB: Snap, eventId: string, title: string): boolean {
  return deviceB.events.some((event) => String(event.id) === eventId && event.title === title);
}
