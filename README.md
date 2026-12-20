# Familycal

Agenda familial : chaque personne a son agenda, le foyer partage les plans. Membres, **profils gérés** (enfants, proches accompagnés), rôles **tuteur / parent / membre / enfant**, événements, conflits, invitations par code ou lien. Pas de fonctionnalités sportives (Familycal ≠ FamilyFit).

Le nom affiché est **Familycal**. L’identifiant d’installation ne change pas : slug `famcal`, bundle iOS `ch.mohamadba.famcal`, paquet Android `ch.mohamadba.famcal`, projet Expo `8518b478-6bf6-4096-95b0-2b2d392c13f5`, clé locale `famcal@v1`. Un agenda déjà enregistré sous ce nom de clé est relu tel quel.

Recréée from scratch en **Expo (React Native + expo-router + TypeScript)** à partir de la spécification (`vibecode-deploy-prompts/07-famcal.md`), car le code source Vibecode d’origine n’était pas disponible. Elle tourne sur iOS, Android et le web, et s’exporte en **PWA installable** qui marche hors ligne.

> ℹ️ La famille d’exemple (Camille, Karim, Yanis, Léa, Mamie Odette) est **Démo / Échantillon** : elle est fictive et signalée comme telle dans l’interface. Elle n’est chargée que si vous la choisissez.

## Fonctionnalités (100 % locales, hors ligne)

| Domaine | Contenu |
|---|---|
| Connexion | E-mail uniquement, par code à 6 chiffres ou lien magique. Elle est **simulée** : aucun e-mail n’est envoyé et le code s’affiche à l’écran, avec le libellé « Démo ». Le SMS est affiché désactivé (« SMS non configuré », Phase 2). |
| Onboarding < 2 min | 1. Créer la famille. 2. Inviter (code) et ajouter un enfant. 3. Créer un premier événement. On peut aussi rejoindre avec un code ou explorer l’exemple. |
| Agenda | Vues **Jour / Semaine / Mois**. Navigation par période et retour à aujourd’hui. **Filtres colorés par membre**. Événements sur une journée entière et répétition hebdomadaire. États vides utiles. |
| Création rapide | **≤ 3 gestes** : bouton « + », saisie du titre, « Ajouter à l’agenda ». Par défaut : jour affiché, prochaine demi-heure, vous comme participant. |
| Conflits | Deux événements qui se chevauchent pour une même personne sont signalés : badge « Conflit », bandeau par période, alerte dès la saisie et case rouge en vue mois. |
| Membres & tutelle | Adultes avec rôle, profils gérés sans compte, liens de tutelle (`guardian_links`). Une famille garde toujours au moins un tuteur, et un profil géré au moins un tuteur. |
| Permissions | **Tuteur** : tout. **Parent** : lui-même et ses pupilles, et il peut inviter. **Membre** : ses propres événements uniquement. L’interface explique tout refus (🔒, lecture seule). |
| Confidentialité des mineurs | Minimisation : prénom et éventuellement l’année de naissance. Sans **consentement de tous les tuteurs**, les autres membres ne voient que « Occupé ». La règle vaut aussi pour l’export. |
| Invitations | Code `XXXX-XXXX` valable 7 jours, avec un lien `famcal://join?code=…` (ou l’URL web). Le partage passe par la feuille de partage du système. **L’acceptation est explicite**. L’invitation peut être révoquée et son statut est suivi. |
| Temps réel | Sur le web, les onglets du même appareil se synchronisent (BroadcastChannel). Entre appareils, Supabase Realtime si l’URL et la clé anon sont renseignées. Sinon, la file reste sur l’appareil. |
| Robustesse | Démarrage borné à 8 s (squelettes, puis « Réessayer » / « Continuer hors ligne »). Aucun appel réseau au boot. **Aucune écriture du stockage local avant une lecture réussie** (`famcal@v1`), pour ne pas écraser la famille enregistrée par un état vide. Un JSON illisible, une forme incompatible ou un `schemaVersion` différent de 1 est mis en quarantaine : la clé et les octets d’origine ne sont ni migrés ni effacés. « Se déconnecter » ne supprime aucun document, lisible ou non. L’effacement volontaire demande la phrase `EFFACER`. Un bandeau permet d’exporter les octets d’origine sans les réécrire. `exportPreservationEnvelope()` recopie ces octets dans un JSON valide. **Ce n’est pas une sauvegarde restaurée** et cela ne remplace pas une répétition snapshot/restore sur un projet isolé. Badge « Hors ligne — données en cache ». Bandeau Mode local. Badge « Service optionnel indisponible » si un service payant échoue (y compris HTTP 402) — il ne bloque pas l’agenda. Error boundary : pas d’écran blanc. |
| Export | Fichier iCalendar `.ics`, importable dans Google Agenda, Apple Calendrier ou Outlook. |
| Point de vue (démo) | Comme un seul appareil sert à tout le monde, on peut « voir l’app comme » un autre adulte. Cela permet de tester les rôles et la confidentialité. |

## Lancer en local

```bash
npm install
npx expo start          # i = iOS, a = Android, w = web
npm run typecheck       # tsc --noEmit
```

## Build web / PWA

```bash
npm run build:web       # expo export -p web + manifest, service worker, icônes
npm run serve:web       # http://localhost:8080/famcal/
```

Le dossier `dist/` contient :
- `manifest.webmanifest` ;
- `sw.js`, qui pré-cache l’app pour un usage hors ligne ;
- les icônes 192/512/maskable ;
- `404.html` pour le routage SPA ;
- `.nojekyll` ;
- le site vitrine `/site/` (FR) et `/site/en/` (EN) ;
- les pages légales `/privacy/`, `/support/`, `/terms/`, et leurs versions anglaises `/en/privacy/`, `/en/support/`, `/en/terms/`.

`npm run check:site` vérifie que ces fichiers sont présents et qu’aucun lien relatif n’est cassé.

## GitHub Pages

Le workflow `.github/workflows/pages.yml` construit `dist/` et le publie à chaque push sur `main`. Il faut activer **Settings → Pages → Source : GitHub Actions**.

Dans `app.json`, `expo.experiments.baseUrl` vaut `/famcal`. **Le dépôt doit donc s’appeler `famcal`** ; sinon, ajustez cette valeur.

Une fois publié, le site est organisé ainsi (l’app web reste à la racine du projet Pages) :

| Chemin | Contenu |
|---|---|
| `/famcal/` | Application web / PWA |
| `/famcal/site/` | Site vitrine (français) |
| `/famcal/site/en/` | Site vitrine (anglais) |
| `/famcal/privacy/` | Confidentialité (FR, URL inchangée) |
| `/famcal/support/` | Assistance (FR, URL inchangée) |
| `/famcal/terms/` | Conditions d’utilisation (FR) |
| `/famcal/en/privacy/` | Privacy (EN) |
| `/famcal/en/support/` | Support (EN) |
| `/famcal/en/terms/` | Terms (EN) |

## Configuration (placeholders)

Copiez `.env.example` en `.env`. Sans configuration, l’app reste entièrement utilisable en local.

| Variable | Usage | Où |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` = `YOUR_SUPABASE_URL` | sync cloud, e-mail OTP réel | app (public) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` = `YOUR_SUPABASE_ANON_KEY` | clé « anon », protégée par RLS | app (public) |
| `EXPO_PUBLIC_SENTRY_DSN` = `YOUR_SENTRY_DSN` | journal de crash, **désactivé** si placeholder | app (public) |
| `TWILIO_ACCOUNT_SID` = `YOUR_TWILIO_ACCOUNT_SID` | SMS (Phase 2) | **serveur uniquement** |
| `TWILIO_AUTH_TOKEN` = `YOUR_TWILIO_AUTH_TOKEN` | SMS (Phase 2) | **serveur uniquement** |
| `TWILIO_FROM_NUMBER` = `YOUR_TWILIO_FROM_NUMBER` | SMS (Phase 2) | **serveur uniquement** |
| `OPENAI_API_KEY` = `YOUR_OPENAI_API_KEY` | reformulation (Phase 2) | **serveur uniquement** |

`EXPO_PUBLIC_EXAMPLE_ENV_VAR` est supprimée. Aucun secret ne doit être placé dans une variable `EXPO_PUBLIC_*` : elle est embarquée dans l’app.

Sans clés réelles, l’app démarre en **Mode local** (bandeau « Vos données restent sur cet appareil — synchronisation bientôt disponible »). La famille d’exemple reste optionnelle et étiquetée **Démo**.

Le diagnostic des variables n’est pas un écran de l’app. Il s’ouvre en build de développement, ou par le geste caché : **5 touches en moins de 2,5 s** sur le titre « Familycal » (connexion) ou sur la ligne de version (Réglages). L’accès retombe au rechargement.

## Modèle de données

Il est prévu pour Supabase. Chaque table porte `family_id`, ce qui permet une RLS stricte par famille.

- `families(id, name)`
- `members(id, family_id, name, color, role, managed, kind, birth_year, email?)`
- `guardian_links(id, family_id, guardian_id, ward_id, consent_share)`
- `events(id, family_id, title, date, start, duration_min, member_ids, location, notes, repeat, until, created_by, updated_at)`
- `invites(code, family_id, role, created_by, expires_at, accepted_by, revoked)`

Voir `src/state.ts`. Les règles de permission (`canActFor`, `canEditEvent`, `eventVisibility`) devront être **dupliquées en politiques RLS côté serveur**. Côté client, elles ne constituent pas une sécurité.

## Limites connues

- **Pas de backend** : les données restent sur l’appareil. La déconnexion ne les efface pas. L’effacement est une action à part, qui exige la saisie de `EFFACER`. Un export d’octets n’est pas une restauration.
- **Connexion simulée** : l’e-mail OTP réel demande Supabase Auth. Le SMS est en Phase 2 et passe par un serveur.
- **Invitations mono-appareil** : sans sync cloud, un code ne peut être accepté que sur l’appareil qui l’a créé.
- **Rappels** : 1 jour et 1 heure avant, par événement, plus un résumé le matin. Ils partent de l’appareil (expo-notifications). Sans le module natif, l’agenda continue.
- **Récurrence** : une fois, chaque jour ou chaque semaine. On ne peut pas modifier une seule occurrence.
- **Calendrier du téléphone** : import des agendas choisis et, si on l’active, copie d’un événement Familycal vers un agenda de l’appareil. L’autorisation est demandée au moment du geste.
- **Sync** : dernier écrivain selon `updated_at`. La version qui ne gagne pas est gardée dans `retained`. Les migrations `supabase/migrations/20261115120000_familycal_sync.sql` et `supabase/migrations/20261219120000_familycal_rls_hardening.sql` sont dans le dépôt seulement : elles ne sont pas appliquées à un projet hébergé. Rollback : `supabase/rollback/20261219120000_familycal_rls_hardening.rollback.sql`.
