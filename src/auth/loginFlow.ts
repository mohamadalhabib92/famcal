/**
 * Décision de connexion. Un échec cloud ne bascule jamais vers la démo.
 * La connexion simulée n'existe que si Supabase n'est pas configuré.
 */

export type CloudOtpSendResult = 'sent' | 'unavailable' | 'unconfigured';

export type LoginSendDecision =
  | { next: 'cloud-pending' }
  | { next: 'local-demo' }
  | { next: 'error'; message: string };

export const CLOUD_OTP_UNAVAILABLE =
  'La connexion n’a pas abouti. Aucun compte démo n’a été ouvert. Réessayez, ou vérifiez le réseau.';

export function decideLoginSend(result: CloudOtpSendResult): LoginSendDecision {
  if (result === 'sent') return { next: 'cloud-pending' };
  if (result === 'unconfigured') return { next: 'local-demo' };
  return { next: 'error', message: CLOUD_OTP_UNAVAILABLE };
}

export function silentDemoFallback(result: CloudOtpSendResult): boolean {
  return result === 'unavailable';
}
