import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/kit/theme';
import { Badge, Banner, Button, Card, Chip, Field, ListItem, Row, Screen, Section, T, ToggleRow, useToast } from '@/kit/ui';
import { fmtDateTime, isoDay } from '@/kit/format';
import { exportText } from '@/kit/files';
import { useOnline } from '@/kit/net';
import { TabHeader } from '@/components/common';
import { cloudReady, smsReady } from '@/config';
import { isDevBuild, registerHiddenTap, useConfigAccess } from '@/lib/devAccess';
import { useOptionalUnavailable } from '@/lib/optional';
import { calendarPermissionCopy, importDeviceCalendars } from '@/calendar/device';
import { strings } from '@/locales';
import { parseRange, rowsInRange, toRangeICS, toRangePdf, type SourceEvent } from '@/export/custody';
import { actor, addDays, canManageFamily, eraseLocalData, eventVisibility, me, memberById, mutate, realtimeLocal, replaceWithDemo, roleLabel, setPointOfView, setPrefs, signOut, store, toICS, type Appearance, type State } from '@/state';

function custodySources(s: State): SourceEvent[] {
  const viewer = me(s);
  return s.events.map((event) => {
    const level = eventVisibility(s, viewer, event);
    const full = level === 'full';
    return {
      id: event.id,
      title: full ? event.title : 'Occupé',
      date: event.date,
      start: event.start,
      durationMin: event.durationMin,
      repeat: event.repeat,
      until: event.until,
      who: full ? event.memberIds.map((id) => memberById(s, id)?.name ?? '?').join(', ') : '',
      place: full ? (event.location ?? '') : '',
      updatedAt: event.updatedAt,
      include: level !== 'hidden',
    };
  });
}

export default function Reglages() {
  const t = useTheme();
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const s = store.use();
  const viewer = me(s);
  const authorized = actor(s);
  const diagnostic = useConfigAccess();
  const optionalDown = useOptionalUnavailable();
  const [fam, setFam] = useState(s.family?.name ?? '');
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoPhrase, setDemoPhrase] = useState('');
  const [eraseOpen, setEraseOpen] = useState(false);
  const [erasePhrase, setErasePhrase] = useState('');
  const [fromDay, setFromDay] = useState(() => isoDay(new Date()));
  const [toDay, setToDay] = useState(() => addDays(isoDay(new Date()), 13));
  const unavailable = <Badge label="Service optionnel indisponible" color={t.textMuted} icon="cloud-offline" />;

  return (
    <Screen header={<TabHeader title="Réglages" />}>
      <Section title="Compte">
        <Card>
          <T v="label">{s.session?.email}</T>
          <T v="small" muted>
            Connexion {s.session?.method === 'lien' ? 'par lien magique' : 'par code'} (simulée — démo) · {s.session ? fmtDateTime(s.session.at) : ''}
          </T>
          <T v="small" muted>
            Vous êtes : {authorized?.name} · {authorized ? roleLabel(authorized.role) : ''}
            {viewer && authorized && viewer.id !== authorized.id ? ` · point de vue : ${viewer.name}` : ''}
          </T>
        </Card>
        <T v="label" muted>
          Point de vue (démo mono-appareil)
        </T>
        <Row wrap gap={6}>
          {s.members
            .filter((m) => !m.managed)
            .map((m) => (
              <Chip key={m.id} label={`${m.name} · ${roleLabel(m.role)}`} color={m.color} selected={m.id === s.meId} onPress={() => (setPointOfView(m.id), toast(`Point de vue : ${m.name}`, 'info'))} />
            ))}
        </Row>
        <T v="small" muted>
          Change seulement l’affichage et la confidentialité. Les droits d’écriture restent ceux du compte ({authorized ? roleLabel(authorized.role) : '—'}). En mode cloud, chacun se connecte avec son propre e-mail.
        </T>
      </Section>

      {canManageFamily(authorized) ? (
        <Section title="Famille">
          <Field label="Nom de la famille" value={fam} onChangeText={setFam} onBlur={() => fam.trim() && canManageFamily(actor(store.get())) && mutate((x) => (x.family ? { ...x, family: { ...x.family, name: fam.trim() } } : x))} />
        </Section>
      ) : null}

      <Section title="Synchronisation & services">
        <Card>
          <ListItem icon={online ? 'wifi' : 'cloud-offline'} title={online ? 'En ligne' : 'Hors ligne — données en cache'} sub={`Dernière modification locale : ${fmtDateTime(s.updatedAt)}`} />
          <ListItem icon="albums" title="Temps réel entre onglets" sub={realtimeLocal() ? 'Actif : les autres onglets de ce navigateur se mettent à jour.' : 'Non disponible sur cette plateforme.'} />
          <ListItem
            icon="cloud"
            title="Sync familiale (Supabase)"
            sub={cloudReady() ? `Configurée · ${(s.outbox ?? []).length} en file` : 'Non configurée — tout reste sur cet appareil'}
            right={!cloudReady() || optionalDown ? unavailable : undefined}
            onPress={diagnostic ? () => router.push('/config') : undefined}
          />
          <ListItem icon="chatbubble-ellipses" title="SMS" sub="Phase 2, via serveur Twilio" right={smsReady() ? undefined : <Badge label="SMS non configuré" color={t.textMuted} />} />
          <ListItem icon="notifications" title="Rappels" sub={strings.reminderDefault} />
          <ToggleRow label="Résumé du matin" sub={strings.digest} value={s.prefs.digest !== false} onChange={(value) => setPrefs({ digest: value })} />
          <Row wrap gap={6}>
            {[6, 7, 8, 9].map((hour) => (
              <Chip key={hour} label={`${hour} h`} selected={(s.prefs.digestHour ?? 7) === hour} onPress={() => setPrefs({ digestHour: hour })} />
            ))}
          </Row>
        </Card>
      </Section>

      <Section title="Apparence">
        <Row wrap gap={6}>
          {(
            [
              ['system', 'Système'],
              ['light', 'Clair'],
              ['dark', 'Sombre'],
            ] as [Appearance, string][]
          ).map(([key, label]) => (
            <Chip key={key} label={label} selected={(s.prefs.appearance ?? 'system') === key} onPress={() => setPrefs({ appearance: key })} />
          ))}
        </Row>
        <ToggleRow label="Retour tactile" sub="Vibration courte sur les actions importantes. Inactive dans le navigateur." value={s.prefs.haptics !== false} onChange={(value) => setPrefs({ haptics: value })} />
      </Section>

      <Section title="Calendrier du téléphone">
        <Card>
          <T v="small">{calendarPermissionCopy}</T>
          <Button
            title="Importer les agendas choisis"
            icon="phone-portrait"
            kind="secondary"
            onPress={() => {
              void importDeviceCalendars().then((result) => toast(result.message, result.status === 'imported' ? 'success' : 'info'));
            }}
          />
          <ToggleRow label="Écrire aussi dans l’agenda de l’appareil" sub="Uniquement si vous l’activez, après autorisation." value={!!s.prefs.writeToDeviceCalendar} onChange={(value) => setPrefs({ writeToDeviceCalendar: value, deviceCalendarId: value ? s.prefs.deviceCalendarId ?? 'default' : null })} />
        </Card>
      </Section>

      <Section title="Données">
        <Row wrap gap={8}>
          <Button
            title="Exporter (.ics)"
            icon="download"
            kind="secondary"
            onPress={() => exportText(`familycal-${(s.family?.name ?? 'famille').replace(/\W+/g, '-').toLowerCase()}.ics`, toICS(s), 'text/calendar').then(() => toast('Calendrier exporté', 'success'))}
          />
          <Button
            title="Période (.ics)"
            icon="calendar"
            kind="secondary"
            onPress={() => {
              const period = parseRange(fromDay.trim(), toDay.trim());
              if (!period) return toast('Indiquez deux dates AAAA-MM-JJ, sur un an au plus.', 'error');
              void exportText(`familycal-garde-${period.from}-${period.to}.ics`, toRangeICS(rowsInRange(custodySources(s), period)), 'text/calendar').then(() => toast('Période exportée (.ics)', 'success'));
            }}
          />
          <Button
            title="Période (PDF)"
            icon="document-text"
            kind="secondary"
            onPress={() => {
              const period = parseRange(fromDay.trim(), toDay.trim());
              if (!period) return toast('Indiquez deux dates AAAA-MM-JJ, sur un an au plus.', 'error');
              void exportText(`familycal-garde-${period.from}-${period.to}.pdf`, toRangePdf(s.family?.name ?? 'Famille', period, rowsInRange(custodySources(s), period)), 'application/pdf').then(() => toast('Période exportée (PDF)', 'success'));
            }}
          />
          {!s.isDemo ? (
            <Button title="Charger l’exemple (Démo)" icon="flask" kind="ghost" onPress={() => setDemoOpen(true)} />
          ) : null}
        </Row>
        {demoOpen && !s.isDemo ? (
          <Card>
            <T v="small">
              Remplacer le calendrier lisible de cet appareil par la famille d’exemple. Écrivez EXEMPLE. Une confirmation automatique ne suffit pas. Si la copie est en quarantaine, elle n’est pas écrasée.
            </T>
            <Field label="Confirmation" value={demoPhrase} onChangeText={setDemoPhrase} autoCapitalize="characters" autoCorrect={false} placeholder="EXEMPLE" />
            <Button
              title="Remplacer par l’exemple"
              kind="secondary"
              onPress={() => {
                const result = replaceWithDemo(demoPhrase.trim());
                if (result === 'refused') {
                  toast('Remplacement refusé. Les données locales sont inchangées.', 'error');
                  return;
                }
                toast('Famille d’exemple chargée', 'info');
                setDemoOpen(false);
              }}
            />
          </Card>
        ) : null}
        <Card>
          <T v="small">Organisation de garde : une période, sans modifier les données de cet appareil.</T>
          <Field label="Du" value={fromDay} onChangeText={setFromDay} autoCapitalize="none" autoCorrect={false} placeholder="2026-12-01" />
          <Field label="Au" value={toDay} onChangeText={setToDay} autoCapitalize="none" autoCorrect={false} placeholder="2026-12-14" />
        </Card>
        <T v="small" muted>
          L’export respecte la confidentialité : les événements privés d’un mineur apparaissent comme « Occupé ». L’export complet (.ics) reste disponible.
        </T>
      </Section>

      <Section title="Confidentialité des mineurs">
        <Card>
          <T v="small">• Profils gérés : prénom et année de naissance facultative uniquement — ni e-mail, ni téléphone, ni photo.</T>
          <T v="small">• Sans le consentement de tous les tuteurs d’un enfant, les autres membres ne voient que « Occupé ». Le rôle Tuteur, les tuteurs liés et les participants voient le détail.</T>
          <T v="small">• Aucune donnée n’est envoyée à un serveur tant que la synchronisation n’est pas configurée.</T>
          <T v="small">• Aucun traceur publicitaire, aucune fonctionnalité de suivi d’activité physique.</T>
        </Card>
      </Section>

      <View style={{ gap: 8 }}>
        <Button
          title="Se déconnecter"
          icon="log-out"
          kind="secondary"
          onPress={() => {
            signOut().then(() => router.replace('/login'));
          }}
        />
        <T v="small" muted>
          La déconnexion retire seulement la session. Le calendrier local n’est pas effacé, y compris sur iPhone et Android.
        </T>
        <Button title="Effacer les données de cet appareil" icon="trash" kind="danger" onPress={() => setEraseOpen((open) => !open)} />
        {eraseOpen ? (
          <Card>
            <T v="small">
              Action distincte de la déconnexion. Elle supprime le calendrier de cet appareil, y compris une copie en quarantaine. Écrivez EFFACER. Cela ne restaure rien.
            </T>
            <Field label="Confirmation" value={erasePhrase} onChangeText={setErasePhrase} autoCapitalize="characters" autoCorrect={false} placeholder="EFFACER" />
            <Button
              title="Effacer définitivement"
              kind="danger"
              onPress={() => {
                eraseLocalData(erasePhrase.trim()).then((result) => {
                  if (result !== 'erased') {
                    toast('Effacement non effectué. Les données locales sont inchangées.', 'error');
                    return;
                  }
                  toast('Données locales effacées de cet appareil.', 'info');
                  router.replace('/login');
                });
              }}
            />
          </Card>
        ) : null}
        <Pressable
          accessibilityRole="text"
          accessibilityLabel={`${strings.appName} 1.0.0, ${s.isDemo ? 'démo' : 'vos données'}`}
          onPress={() => {
            if (registerHiddenTap()) {
              toast('Diagnostic technique ouvert', 'info');
              router.push('/config');
            }
          }}
        >
          <T v="caption" muted center>
            {strings.appName} 1.0.0 · données locales · {s.isDemo ? 'Démo / Échantillon' : 'vos données'}
          </T>
        </Pressable>
        {isDevBuild() ? <Button title="Diagnostic technique" kind="ghost" icon="construct" onPress={() => router.push('/config')} /> : null}
      </View>
      {s.isDemo ? <Banner kind="demo" title="Démo / Échantillon" text="La famille d’exemple (Camille, Karim, Yanis, Léa, Mamie Odette) est fictive." /> : null}
    </Screen>
  );
}
