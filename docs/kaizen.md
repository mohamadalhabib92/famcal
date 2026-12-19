# Kaizen

Petites améliorations sur `release/next`. `main` n’est pas fusionné : il déploie le site.

## 2026-11-23

Les builds TestFlight 3 et 5 se terminaient par `SIGNAL 6`, exception native non rattrapée dans `performVoidMethodInvocation` (une méthode void du pont React Native). Les builds 7 et 8 n’ont pas encore ce signal. La piste au lancement est l’import du baril `expo-notifications` : son effet de bord `DevicePushTokenAutoRegistration` peut appeler `registerForRemoteNotifications`, une méthode void, alors que l’entitlement `aps-environment` est retiré.

### 1. Rappels et calendrier natifs

**Avant.** Cinq cents millisecondes après le premier rendu, `rescheduleNotifications` importait `expo-notifications` en entier, puis lisait ou demandait la permission et annulait les rappels programmés. L’import du calendrier du téléphone (`requestCalendarPermissionsAsync`) n’était pas entouré : une exception native fermait l’app.

**Après.** Les rappels n’importent que la permission et la programmation locales, jamais le jeton push. Rien n’est appelé tant que l’app n’est pas active, le module absent est ignoré, la permission est lue avant d’être demandée, et la programmation n’a lieu que si elle est accordée. Chaque appel est dans un `try/catch`. Le même filet entoure la lecture du calendrier du téléphone. Les rappels locaux restent en place. Aucune clé de stockage ne change.

**Fichiers.** `src/notifications/guard.ts`, `src/notifications/run.ts`, `src/calendar/device.ts`, `src/components/FamilyServices.tsx`.

**Tests.** `src/notifications/guard.test.ts`.

### 2. Un événement vu sur le second appareil

**Avant.** La synchro temps réel n’écoutait qu’une fois. Si le canal se fermait, le drapeau restait levé et le second téléphone gardait l’ancien agenda jusqu’à un geste qui réécrivait l’état local.

**Après.** Revenir au premier plan, ouvrir l’onglet Agenda, ou tirer l’agenda vers le bas rappelle `runBackgroundSync`. Un canal en erreur est retiré pour que la fois suivante puisse se réabonner. Sans Supabase configuré, l’appel ne contacte personne et n’écrit pas le document local.

**Fichiers.** `src/sync/backend.ts`, `src/components/FamilyServices.tsx`, `src/app/(tabs)/agenda.tsx`, `src/kit/ui.tsx`.

**Tests.** Le typecheck couvre les nouveaux paramètres. La synchro existante reste couverte par `src/sync/sync.test.ts`. Aucune migration hébergée.

### 3. Premier écran

**Avant.** La phrase « les agendas restent sur cet appareil » n’apparaissait qu’après la connexion, dans le bandeau.

**Après.** La connexion l’affiche sous le titre, avec le texte déjà traduit `localMode`. Le parcours, les données et la clé `famcal@v1` sont les mêmes.

**Fichiers.** `src/app/login.tsx`.

**Tests.** Aucun texte persisté. `npx tsc --noEmit` et `npm test`.

## 2026-12-04

### 1. Fumée de démarrage

**Avant.** Le garde du 23 novembre évitait le baril `expo-notifications`, sans preuve que la liste d’appels du lancement reste vide de `registerForRemoteNotifications`.

**Après.** `startupCallList` décrit le démarrage iPhone : inactif, puis actif sans permission connue. Le seul appel est la lecture de permission. Un pont simulé lève le signal 6 si un appel void de push est tenté. Le test vérifie aussi que `_layout`, `FamilyServices` et `run.ts` n’importent pas ce baril.

**Fichiers.** `src/notifications/guard.ts`, `src/notifications/startup.smoke.test.ts`.

**Tests.** `src/notifications/startup.smoke.test.ts`.

### 2. Preuve appareil A vers B

**Avant.** La fusion était testée ligne à ligne. Rien ne montrait qu’un événement créé sur A est lu sur B, ni que l’absence de Supabase n’ouvre pas le réseau.

**Après.** `deliverToDeviceB` applique l’événement de A avec `foldRemote`, la même fonction que la synchro. B voit le titre. `scripts/sync-ab-proof.mjs` s’arrête sans réseau si l’URL ou la clé est absente ou `YOUR_*`. S’ils sont renseignés et qu’une session existe, il lit une ligne et n’écrit rien.

**Fichiers.** `src/sync/deviceProof.ts`, `src/sync/deviceProof.test.ts`, `scripts/sync-ab-proof.mjs`.

**Tests.** `src/sync/deviceProof.test.ts`. Le script : `node scripts/sync-ab-proof.mjs`.

### 3. Export de période (garde)

**Avant.** L’ICS couvrait tout l’agenda. Pas de PDF, pas de dates choisies.

**Après.** Deux dates (un an au plus) produisent un ICS d’occurrences et un PDF « Organisation de la garde ». Le privé hors foyer reste « Occupé » ou absent. L’export ICS complet reste. Rien n’est écrit dans `famcal@v1`.

**Fichiers.** `src/export/custody.ts`, `src/app/(tabs)/reglages.tsx`.

**Tests.** `src/export/custody.test.ts`.

## 2026-12-19

Durcissement semaine 1, code seulement. Aucune migration hébergée, rien fusionné dans `main`.

- RLS : `supabase/migrations/20261219120000_familycal_rls_hardening.sql` restreint lecture/écriture aux membres vérifiés, bloque l’élévation de rôle, masque `events.doc` en SELECT direct. Rollback et contrôles d’intégrité dans `supabase/rollback/` et `supabase/checks/`.
- Point de vue : `accountId` porte le rôle autorisé. Changer `meId` ne donne plus les droits tuteur/parent.
- Connexion : un échec OTP cloud affiche une erreur. La démo locale ne s’ouvre que si Supabase n’est pas configuré.
- Calendrier téléphone : l’import conserve les éditions locales ; `default` est résolu vers un agenda réel ; une recopie déjà faite est mise à jour.

**Tests.** `src/security/week1.test.ts`.
