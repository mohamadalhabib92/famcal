import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { canInviteAs, canManageFamilyAs, findAuthorizedMember, pointOfViewBypassesRole } from '../domain/access.ts';
import { CLOUD_OTP_UNAVAILABLE, decideLoginSend, silentDemoFallback } from '../auth/loginFlow.ts';
import { mergeImportedEvent, mergeImportedEvents, type ImportableEvent } from '../calendar/importMerge.ts';
import { planDeviceWrite, rememberMirror, resolveWritableCalendarId } from '../calendar/writePlan.ts';
import { canWriteEvent } from '../domain/visibility.ts';

const hardening = readFileSync(new URL('../../supabase/migrations/20261219120000_familycal_rls_hardening.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../../supabase/rollback/20261219120000_familycal_rls_hardening.rollback.sql', import.meta.url), 'utf8');
const checks = readFileSync(new URL('../../supabase/checks/rls_hardening_integrity.sql', import.meta.url), 'utf8');
const login = readFileSync(new URL('../app/login.tsx', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../app/(tabs)/reglages.tsx', import.meta.url), 'utf8');
const device = readFileSync(new URL('../calendar/device.ts', import.meta.url), 'utf8');

function event(partial: Partial<ImportableEvent> & Pick<ImportableEvent, 'id' | 'title' | 'updatedAt'>): ImportableEvent {
  return {
    date: '2026-12-19',
    start: '09:00',
    durationMin: 60,
    memberIds: ['me'],
    createdBy: 'me',
    ...partial,
  };
}

describe('point de vue et rôle autorisé', () => {
  const membre = { id: 'yanis', role: 'membre' };
  const tuteur = { id: 'camille', role: 'tuteur' };
  const members = [membre, tuteur];

  it('le compte membre reste membre même si le point de vue est tuteur', () => {
    const authorized = findAuthorizedMember(members, 'yanis', 'camille');
    assert.equal(authorized?.id, 'yanis');
    assert.equal(canManageFamilyAs(authorized), false);
    assert.equal(canInviteAs(authorized), false);
    assert.equal(pointOfViewBypassesRole(membre, tuteur, 'manage-family'), true);
    assert.equal(canManageFamilyAs(tuteur), true);
  });

  it('un tuteur authentifié garde ses droits pendant un point de vue membre', () => {
    const authorized = findAuthorizedMember(members, 'camille', 'yanis');
    assert.equal(authorized?.role, 'tuteur');
    assert.equal(canManageFamilyAs(authorized), true);
    assert.equal(pointOfViewBypassesRole(tuteur, membre, 'manage-family'), false);
  });

  it('l’écriture d’événement suit le compte, pas le profil regardé', () => {
    const people = [
      { id: 'yanis', role: 'membre', managed: false },
      { id: 'camille', role: 'tuteur', managed: false },
    ];
    const familyEvent = { id: 'e', memberIds: ['camille'], createdBy: 'camille', visibility: 'family' as const };
    assert.equal(canWriteEvent(membre, familyEvent, people, []), false);
    assert.equal(canWriteEvent(findAuthorizedMember(people, 'yanis', 'camille'), familyEvent, people, []), false);
    assert.equal(canWriteEvent(tuteur, familyEvent, people, []), true);
  });

  it('les écrans de droits lisent actor() et le changement de vue passe par setPointOfView', () => {
    assert.match(settings, /setPointOfView/);
    assert.match(settings, /canManageFamily\(authorized\)/);
    assert.equal(settings.includes('store.set((x) => ({ ...x, meId: m.id }))'), false);
  });
});

describe('connexion sans repli démo silencieux', () => {
  it('un échec cloud renvoie une erreur et n’ouvre pas la démo', () => {
    const decision = decideLoginSend('unavailable');
    assert.equal(decision.next, 'error');
    if (decision.next === 'error') assert.equal(decision.message, CLOUD_OTP_UNAVAILABLE);
    assert.equal(silentDemoFallback('unavailable'), true);
    assert.equal(decideLoginSend('unavailable').next === 'local-demo', false);
  });

  it('la démo locale reste réservée à Supabase non configuré', () => {
    assert.deepEqual(decideLoginSend('unconfigured'), { next: 'local-demo' });
    assert.deepEqual(decideLoginSend('sent'), { next: 'cloud-pending' });
  });

  it('l’écran de connexion n’appelle plus requestOtp après un échec cloud', () => {
    assert.match(login, /decideLoginSend/);
    assert.match(login, /decision.next === 'error'/);
    assert.equal(/result === 'sent'[\s\S]*requestOtp\(email\)/.test(login), false);
  });
});

describe('import calendrier non destructif', () => {
  it('conserve une édition locale plus récente que l’import', () => {
    const local = event({ id: 'cal_home_abc', title: 'Dentiste (corrigé)', updatedAt: 200, importedAt: 100, source: 'device-calendar' });
    const incoming = event({ id: 'cal_home_abc', title: 'Dentiste', updatedAt: 300, source: 'device-calendar' });
    const merged = mergeImportedEvent(local, incoming, 300);
    assert.equal(merged.keptLocal, true);
    assert.equal(merged.winner.title, 'Dentiste (corrigé)');
    assert.equal(merged.retained?.title, 'Dentiste');
  });

  it('n’écrase pas une copie déjà présente sans tampon d’import', () => {
    const local = event({ id: 'cal_home_abc', title: 'Titre local', updatedAt: 50 });
    const incoming = event({ id: 'cal_home_abc', title: 'Titre téléphone', updatedAt: 999 });
    const merged = mergeImportedEvents([local], [incoming], 1000);
    assert.equal(merged.keptLocal, 1);
    assert.equal(merged.events[0]?.title, 'Titre local');
    assert.equal(merged.retained[0]?.title, 'Titre téléphone');
  });

  it('ajoute un événement nouveau sans toucher aux autres', () => {
    const local = event({ id: 'evt_local', title: 'Maison', updatedAt: 10 });
    const incoming = event({ id: 'cal_home_xyz', title: 'École', updatedAt: 20, source: 'device-calendar' });
    const merged = mergeImportedEvents([local], [incoming], 20);
    assert.equal(merged.events.length, 2);
    assert.equal(merged.events.some((row) => row.title === 'Maison'), true);
    assert.equal(merged.applied, 1);
  });
});

describe('écriture agenda default sans doublon', () => {
  const calendars = [
    { id: 'default', title: 'placeholder', allowsModifications: true },
    { id: 'cal-home', title: 'Maison', allowsModifications: true },
    { id: 'cal-ro', title: 'Fériés', allowsModifications: false },
  ];

  it('résout default vers un agenda réel autorisé', () => {
    assert.equal(resolveWritableCalendarId('default', calendars), 'cal-home');
    assert.equal(resolveWritableCalendarId(null, calendars), 'cal-home');
    assert.equal(resolveWritableCalendarId('cal-ro', calendars), 'cal-home');
  });

  it('met à jour l’événement déjà recopié au lieu d’en créer un second', () => {
    const first = planDeviceWrite(null, 'cal-home');
    assert.equal(first.action, 'create');
    const mirrors = rememberMirror({}, 'evt_1', { calendarId: 'cal-home', deviceEventId: 'dev_9' });
    const second = planDeviceWrite(mirrors.evt_1, 'cal-home');
    assert.equal(second.action, 'update');
    assert.equal(second.deviceEventId, 'dev_9');
  });

  it('mirrorToDevice résout default et mémorise l’identifiant appareil', () => {
    assert.match(device, /resolveWritableCalendarId/);
    assert.match(device, /planDeviceWrite/);
    assert.match(device, /updateEventAsync/);
    assert.match(device, /deviceEventMirrors/);
    assert.equal(device.includes("createEventAsync(calendarId"), false);
  });
});

describe('migration RLS réversible', () => {
  it('durcit les politiques sans DROP de table, colonne ou ligne', () => {
    assert.match(hardening, /is_verified_member/);
    assert.match(hardening, /members_update/);
    assert.match(hardening, /only a tuteur can change a role/);
    assert.match(hardening, /revoke select on table public.events from authenticated/);
    assert.match(hardening, /revisions_select/);
    assert.equal(/drop table/i.test(hardening), false);
    assert.equal(/drop column/i.test(hardening), false);
    assert.equal(/delete from/i.test(hardening), false);
    assert.equal(/truncate/i.test(hardening), false);
  });

  it('fournit un rollback et des contrôles d’intégrité avant/après', () => {
    assert.match(rollback, /create policy members_update/);
    assert.match(rollback, /shares_family\(family_id\)/);
    assert.match(checks, /count\(\*\)/);
    assert.match(checks, /AVANT|avant|Après|après|before|after/i);
    assert.match(hardening, /Contrôles AVANT/);
    assert.match(hardening, /Contrôles APRÈS/);
  });
});
