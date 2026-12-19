/**
 * Autorisation : le rôle qui compte est celui du compte connecté,
 * pas le profil affiché par le point de vue démo.
 */

export type AccessActor = {
  id: string;
  role: string;
  managed?: boolean;
};

export function authorizedMemberId(accountId: string | null | undefined, viewedId: string | null | undefined): string | null {
  if (accountId) return accountId;
  return viewedId ?? null;
}

export function findAuthorizedMember<T extends { id: string }>(
  members: T[],
  accountId: string | null | undefined,
  viewedId: string | null | undefined,
): T | null {
  const id = authorizedMemberId(accountId, viewedId);
  if (!id) return null;
  return members.find((member) => member.id === id) ?? null;
}

export function canManageFamilyAs(account: AccessActor | null): boolean {
  return account?.role === 'tuteur';
}

export function canInviteAs(account: AccessActor | null): boolean {
  return account?.role === 'tuteur' || account?.role === 'parent';
}

export function pointOfViewBypassesRole(account: AccessActor | null, viewed: AccessActor | null, action: 'manage-family' | 'invite' | 'edit-others'): boolean {
  if (!account || !viewed) return false;
  if (account.id === viewed.id) return false;
  if (action === 'manage-family') return canManageFamilyAs(viewed) && !canManageFamilyAs(account);
  if (action === 'invite') return canInviteAs(viewed) && !canInviteAs(account);
  return viewed.role === 'tuteur' && account.role !== 'tuteur';
}
