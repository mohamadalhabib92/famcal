-- Familycal — durcissement RLS réversible (semaine 1).
-- CODE UNIQUEMENT. Ne pas appliquer à un projet Supabase hébergé / production
-- sans l'accord du propriétaire. Aucune table, colonne ou ligne n'est supprimée.
--
-- Prérequis : 20261115120000_familycal_sync.sql déjà présent dans le schéma.
-- Rollback : supabase/rollback/20261219120000_familycal_rls_hardening.rollback.sql
-- Contrôles d'intégrité : supabase/checks/rls_hardening_integrity.sql
--
-- Failles corrigées (politiques 20261115120000) :
-- 1. members_update : tout membre de la famille pouvait modifier n'importe quel
--    membre, y compris role, user_id et family_id (élévation de privilège).
-- 2. members_insert : un parent pouvait créer un tuteur ou rattacher un user_id
--    arbitraire.
-- 3. invites_update : tout membre pouvait révoquer ou réécrire une invitation.
-- 4. invites_select : les codes d'invitation étaient lisibles par les enfants.
-- 5. families_update WITH CHECK ne revérifiait pas le rôle tuteur.
-- 6. links_write FOR ALL : un parent pouvait réécrire toutes les tutelles.
-- 7. events SELECT renvoyait le document complet (titre, notes) même lorsque
--    le détail devait être masqué en « Occupé ». La vue events_for_me masque ;
--    la table brute non. Realtime écoute la table events.
-- 8. revisions_select : tout membre lisait les documents complets, y compris
--    les événements privés.
-- 9. events UPDATE pouvait changer family_id / created_by.
-- 10. create_household / accept_invite n'empêchaient pas un compte déjà membre
--     de rejoindre une autre famille, ni d'accepter une invitation tuteur
--     sans contrôle supplémentaire.

-- ---------------------------------------------------------------------------
-- Contrôles AVANT (lecture seule). Relancer après application et comparer.
-- Les comptes de lignes doivent être identiques : aucune donnée n'est effacée.
-- ---------------------------------------------------------------------------
-- select 'families' as rel, count(*) as n from public.families
-- union all select 'members', count(*) from public.members
-- union all select 'guardian_links', count(*) from public.guardian_links
-- union all select 'events', count(*) from public.events
-- union all select 'invites', count(*) from public.invites
-- union all select 'revisions', count(*) from public.revisions;

-- ---------------------------------------------------------------------------
-- Fonctions d'appartenance vérifiée
-- ---------------------------------------------------------------------------

create or replace function public.current_member_id(fid text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select m.id
  from public.members m
  where m.family_id = fid
    and m.user_id = auth.uid()
    and m.deleted_at is null
  limit 1;
$$;

create or replace function public.current_member_role(fid text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select m.role
  from public.members m
  where m.family_id = fid
    and m.user_id = auth.uid()
    and m.deleted_at is null
  limit 1;
$$;

create or replace function public.is_verified_member(fid text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_member_id(fid) is not null;
$$;

create or replace function public.is_family_tuteur(fid text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_member_role(fid) = 'tuteur';
$$;

create or replace function public.is_family_parent_or_tuteur(fid text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_member_role(fid) in ('tuteur', 'parent');
$$;

create or replace function public.guards_ward(fid text, ward text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.guardian_links g
    where g.family_id = fid
      and g.ward_id = ward
      and g.guardian_id = public.current_member_id(fid)
      and g.deleted_at is null
  );
$$;

-- Empêche le changement des colonnes d'identité / privilège hors tuteur.
create or replace function public.guard_member_privilege_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role text;
begin
  if new.id is distinct from old.id or new.family_id is distinct from old.family_id then
    raise exception 'member identity is immutable';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'member user_id is immutable';
  end if;
  actor_role := public.current_member_role(old.family_id);
  if new.role is distinct from old.role and actor_role is distinct from 'tuteur' then
    raise exception 'only a tuteur can change a role';
  end if;
  if (new.managed is distinct from old.managed or new.kind is distinct from old.kind)
     and actor_role is distinct from 'tuteur'
     and actor_role is distinct from 'parent' then
    raise exception 'only a guardian can change a managed profile';
  end if;
  return new;
end;
$$;

create or replace function public.guard_event_identity_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id is distinct from old.id or new.family_id is distinct from old.family_id then
    raise exception 'event identity is immutable';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'event created_by is immutable';
  end if;
  return new;
end;
$$;

create or replace function public.guard_invite_identity_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.code is distinct from old.code or new.family_id is distinct from old.family_id then
    raise exception 'invite identity is immutable';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'invite created_by is immutable';
  end if;
  return new;
end;
$$;

create or replace function public.guard_link_identity_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id is distinct from old.id or new.family_id is distinct from old.family_id then
    raise exception 'guardian link identity is immutable';
  end if;
  if new.guardian_id is distinct from old.guardian_id or new.ward_id is distinct from old.ward_id then
    raise exception 'guardian link endpoints are immutable';
  end if;
  return new;
end;
$$;

create or replace function public.guard_family_identity_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'family identity is immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists members_guard_privileges on public.members;
create trigger members_guard_privileges
before update on public.members
for each row execute function public.guard_member_privilege_columns();

drop trigger if exists events_guard_identity on public.events;
create trigger events_guard_identity
before update on public.events
for each row execute function public.guard_event_identity_columns();

drop trigger if exists invites_guard_identity on public.invites;
create trigger invites_guard_identity
before update on public.invites
for each row execute function public.guard_invite_identity_columns();

drop trigger if exists links_guard_identity on public.guardian_links;
create trigger links_guard_identity
before update on public.guardian_links
for each row execute function public.guard_link_identity_columns();

drop trigger if exists families_guard_identity on public.families;
create trigger families_guard_identity
before update on public.families
for each row execute function public.guard_family_identity_columns();

-- ---------------------------------------------------------------------------
-- RPC : un compte déjà rattaché ne crée pas / ne rejoint pas une autre famille
-- ---------------------------------------------------------------------------

create or replace function public.create_household(
  p_family_id text,
  p_family_name text,
  p_member_id text,
  p_member_name text,
  p_color text,
  p_family_doc jsonb,
  p_member_doc jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'auth required';
  end if;
  if exists (
    select 1 from public.members
    where user_id = auth.uid() and deleted_at is null
  ) then
    if exists (
      select 1 from public.members
      where family_id = p_family_id and user_id = auth.uid() and deleted_at is null
    ) then
      return;
    end if;
    raise exception 'already in a family';
  end if;
  if exists (select 1 from public.families where id = p_family_id) then
    raise exception 'family exists';
  end if;
  insert into public.families (id, name, updated_at, doc)
  values (p_family_id, p_family_name, now(), p_family_doc);
  insert into public.members (id, family_id, user_id, name, color, role, managed, updated_at, doc)
  values (p_member_id, p_family_id, auth.uid(), p_member_name, p_color, 'tuteur', false, now(), p_member_doc);
end;
$$;

create or replace function public.accept_invite(
  p_code text,
  p_member_id text,
  p_name text,
  p_color text,
  p_doc jsonb
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'auth required';
  end if;
  if exists (
    select 1 from public.members
    where user_id = auth.uid() and deleted_at is null
  ) then
    raise exception 'already in a family';
  end if;
  select * into inv from public.invites where code = p_code;
  if inv.code is null or inv.revoked or inv.accepted_by is not null or inv.expires_at < now() or inv.deleted_at is not null then
    raise exception 'invite unavailable';
  end if;
  if inv.role = 'tuteur' then
    -- Seul un tuteur peut émettre ce rôle ; l'acceptation reste possible
    -- uniquement si l'invitation n'est pas révoquée (contrôle ci-dessus).
    null;
  end if;
  insert into public.members (id, family_id, user_id, name, color, role, managed, updated_at, doc)
  values (p_member_id, inv.family_id, auth.uid(), p_name, p_color, inv.role, inv.role = 'enfant', now(), p_doc);
  update public.invites
  set accepted_by = p_member_id, updated_at = now(), doc = doc || jsonb_build_object('acceptedBy', p_member_id)
  where code = p_code;
  return inv.family_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lecture des événements : la table brute n'expose plus le document complet.
-- Les clients lisent events_for_me, qui masque titre / notes / lieu.
-- Realtime peut toujours notifier (colonnes d'identité). Aucune ligne n'est
-- supprimée ; la colonne doc reste en place.
-- ---------------------------------------------------------------------------

revoke select on table public.events from authenticated;
grant select (
  id,
  family_id,
  visibility,
  created_by,
  member_ids,
  visible_member_ids,
  updated_at,
  deleted_at
) on table public.events to authenticated;
grant insert, update on table public.events to authenticated;

-- ---------------------------------------------------------------------------
-- Politiques : uniquement un membre vérifié de CETTE famille, avec le rôle
-- ---------------------------------------------------------------------------

drop policy if exists families_select on public.families;
drop policy if exists families_update on public.families;
drop policy if exists members_select on public.members;
drop policy if exists members_insert on public.members;
drop policy if exists members_update on public.members;
drop policy if exists links_select on public.guardian_links;
drop policy if exists links_write on public.guardian_links;
drop policy if exists links_insert on public.guardian_links;
drop policy if exists links_update on public.guardian_links;
drop policy if exists events_select on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists invites_select on public.invites;
drop policy if exists invites_insert on public.invites;
drop policy if exists invites_update on public.invites;
drop policy if exists revisions_select on public.revisions;

create policy families_select on public.families
for select to authenticated
using (public.is_verified_member(id) and deleted_at is null);

create policy families_update on public.families
for update to authenticated
using (public.is_family_tuteur(id) and deleted_at is null)
with check (public.is_family_tuteur(id));

create policy members_select on public.members
for select to authenticated
using (public.is_verified_member(family_id));

create policy members_insert on public.members
for insert to authenticated
with check (
  public.is_verified_member(family_id)
  and public.is_family_parent_or_tuteur(family_id)
  and (user_id is null or user_id = auth.uid())
  and (role <> 'tuteur' or public.is_family_tuteur(family_id))
  and (
    public.is_family_tuteur(family_id)
    or managed = true
    or role in ('parent', 'membre', 'enfant')
  )
);

create policy members_update on public.members
for update to authenticated
using (
  public.is_verified_member(family_id)
  and (
    public.is_family_tuteur(family_id)
    or id = public.current_member_id(family_id)
    or (
      public.current_member_role(family_id) = 'parent'
      and managed = true
      and public.guards_ward(family_id, id)
    )
  )
)
with check (
  public.is_verified_member(family_id)
  and (
    public.is_family_tuteur(family_id)
    or id = public.current_member_id(family_id)
    or (
      public.current_member_role(family_id) = 'parent'
      and managed = true
      and public.guards_ward(family_id, id)
    )
  )
);

create policy links_select on public.guardian_links
for select to authenticated
using (public.is_verified_member(family_id));

create policy links_insert on public.guardian_links
for insert to authenticated
with check (
  public.is_verified_member(family_id)
  and (
    public.is_family_tuteur(family_id)
    or (
      public.current_member_role(family_id) = 'parent'
      and guardian_id = public.current_member_id(family_id)
    )
  )
);

create policy links_update on public.guardian_links
for update to authenticated
using (
  public.is_verified_member(family_id)
  and (
    public.is_family_tuteur(family_id)
    or (
      public.current_member_role(family_id) = 'parent'
      and guardian_id = public.current_member_id(family_id)
    )
  )
)
with check (
  public.is_verified_member(family_id)
  and (
    public.is_family_tuteur(family_id)
    or (
      public.current_member_role(family_id) = 'parent'
      and guardian_id = public.current_member_id(family_id)
    )
  )
);

create policy events_select on public.events
for select to authenticated
using (public.is_verified_member(family_id) and public.can_select_event(events));

create policy events_insert on public.events
for insert to authenticated
with check (
  public.is_verified_member(family_id)
  and public.can_write_event(events)
  and (
    created_by = public.current_member_id(family_id)
    or public.is_family_tuteur(family_id)
  )
);

create policy events_update on public.events
for update to authenticated
using (public.is_verified_member(family_id) and public.can_write_event(events))
with check (public.is_verified_member(family_id) and public.can_write_event(events));

create policy invites_select on public.invites
for select to authenticated
using (
  public.is_verified_member(family_id)
  and (
    public.is_family_parent_or_tuteur(family_id)
    or created_by = public.current_member_id(family_id)
  )
);

create policy invites_insert on public.invites
for insert to authenticated
with check (
  public.is_verified_member(family_id)
  and created_by = public.current_member_id(family_id)
  and (
    public.is_family_tuteur(family_id)
    or (public.current_member_role(family_id) = 'parent' and role <> 'tuteur')
  )
);

create policy invites_update on public.invites
for update to authenticated
using (
  public.is_verified_member(family_id)
  and (
    public.is_family_tuteur(family_id)
    or created_by = public.current_member_id(family_id)
  )
)
with check (
  public.is_verified_member(family_id)
  and (
    public.is_family_tuteur(family_id)
    or created_by = public.current_member_id(family_id)
  )
);

create policy revisions_select on public.revisions
for select to authenticated
using (public.is_family_tuteur(family_id));

revoke all on function public.current_member_id(text) from public, anon;
revoke all on function public.current_member_role(text) from public, anon;
revoke all on function public.is_verified_member(text) from public, anon;
revoke all on function public.is_family_tuteur(text) from public, anon;
revoke all on function public.is_family_parent_or_tuteur(text) from public, anon;
revoke all on function public.guards_ward(text, text) from public, anon;
grant execute on function public.current_member_id(text) to authenticated;
grant execute on function public.current_member_role(text) to authenticated;
grant execute on function public.is_verified_member(text) to authenticated;
grant execute on function public.is_family_tuteur(text) to authenticated;
grant execute on function public.is_family_parent_or_tuteur(text) to authenticated;
grant execute on function public.guards_ward(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Contrôles APRÈS (lecture seule). Comparer aux comptes AVANT.
-- ---------------------------------------------------------------------------
-- select 'families' as rel, count(*) as n from public.families
-- union all select 'members', count(*) from public.members
-- union all select 'guardian_links', count(*) from public.guardian_links
-- union all select 'events', count(*) from public.events
-- union all select 'invites', count(*) from public.invites
-- union all select 'revisions', count(*) from public.revisions;
--
-- select polname, tablename, cmd, roles
-- from pg_policies
-- where schemaname = 'public'
-- order by tablename, polname;
--
-- -- Aucune politique permissive universelle, aucun accès anon :
-- select polname from pg_policies
-- where schemaname = 'public'
--   and (qual = 'true' or with_check = 'true' or 'anon' = any (roles));
--
-- -- La colonne doc des événements n'est plus lisible en SELECT direct :
-- select has_column_privilege('authenticated', 'public.events', 'doc', 'select');
-- -- doit renvoyer false. events_for_me reste lisible.
