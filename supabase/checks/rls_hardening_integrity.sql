-- Familycal — contrôles d'intégrité avant / après le durcissement RLS.
-- Lecture seule. N'écrit rien, n'applique aucune migration.
-- Exécuter une fois AVANT 20261219120000_familycal_rls_hardening.sql,
-- puis une fois APRÈS, et comparer les comptes. Ils doivent être identiques.
-- Ne pas lancer ceci contre la production sans accord du propriétaire.

-- 1. Comptes de lignes (zéro perte : aucun DELETE / DROP TABLE / DROP COLUMN).
select 'families' as rel, count(*) as n from public.families
union all select 'members', count(*) from public.members
union all select 'guardian_links', count(*) from public.guardian_links
union all select 'events', count(*) from public.events
union all select 'invites', count(*) from public.invites
union all select 'revisions', count(*) from public.revisions
order by rel;

-- 2. Colonnes toujours présentes (le durcissement ne DROP aucune colonne).
select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and table_name in ('families', 'members', 'guardian_links', 'events', 'invites', 'revisions')
order by table_name, ordinal_position;

-- 3. RLS forcé sur chaque table métier.
select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('families', 'members', 'guardian_links', 'events', 'invites', 'revisions')
order by c.relname;

-- 4. Politiques en place.
select tablename, polname, cmd, roles
from pg_policies
where schemaname = 'public'
order by tablename, polname;

-- 5. Aucune politique USING (true) / WITH CHECK (true), aucun rôle anon.
select polname, tablename
from pg_policies
where schemaname = 'public'
  and (
    qual = 'true'
    or with_check = 'true'
    or 'anon' = any (roles)
  );

-- 6. Après durcissement uniquement : authenticated ne lit plus events.doc en direct.
select has_column_privilege('authenticated', 'public.events', 'doc', 'select') as authenticated_can_select_event_doc;
select has_table_privilege('authenticated', 'public.events_for_me', 'select') as authenticated_can_select_events_for_me;

-- 7. Après durcissement uniquement : members_update n'est plus ouvert à tout membre.
select polname, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'members'
  and cmd = 'UPDATE';
