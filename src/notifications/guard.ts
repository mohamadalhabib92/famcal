/**
 * Décide quels appels natifs de notification sont permis.
 * Le jeton push n’est jamais demandé : `registerForRemoteNotifications`
 * est une méthode void qui lève une NSException sans entitlement aps-environment.
 */

/** Ces deux appels void enregistrent le push. Sans aps-environment, iOS lève une NSException : signal 6. */
export const LAUNCH_ABORT_CALLS = ['registerForRemoteNotifications', 'getDevicePushTokenAsync'] as const;

export type NotificationStep = 'read-permission' | 'request-permission' | 'schedule';

export function planNotificationWork(input: {
  platform: string;
  tv: boolean;
  appActive: boolean;
  available: boolean;
  permission: 'granted' | 'denied' | 'undetermined' | null;
  asked: boolean;
}): NotificationStep[] {
  if (input.tv || input.platform === 'web' || !input.available || !input.appActive) return [];
  if (input.permission === null) return ['read-permission'];
  if (input.permission === 'granted') return ['read-permission', 'schedule'];
  if (input.permission === 'undetermined' && !input.asked) return ['read-permission', 'request-permission'];
  return ['read-permission'];
}

/** Ce que le démarrage iPhone appelle vraiment : jamais le jeton push. */
export function startupCallList(): string[] {
  const boot = planNotificationWork({ platform: 'ios', tv: false, appActive: false, available: true, permission: null, asked: false });
  const firstActive = planNotificationWork({ platform: 'ios', tv: false, appActive: true, available: true, permission: null, asked: false });
  return [...boot, ...firstActive];
}

export function startupAborts(calls: readonly string[]): boolean {
  return calls.some((call) => (LAUNCH_ABORT_CALLS as readonly string[]).includes(call));
}
