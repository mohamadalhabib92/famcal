-- Familycal — rollback du durcissement RLS 20261219120000.
-- CODE UNIQUEMENT. Ne pas exécuter sur un projet hébergé sans accord.
-- Restaure les politiques et fonctions de 20261115120000_familycal_sync.sql.
-- Ne supprime aucune table, colonne ou ligne de données familiales.
-- Les fonctions ajoutées par le durcissement sont retirées après restauration
-- des politiques d'origine. Les triggers de garde sont retirés.

-- Contrôle avant rollback (lecture seule) :
-- select 'families' as rel, count(*) as n from public.families
-- union all select 'members', count(*) from public.members
-- union all select 'guardian_links', count(*) from public.guardian_links
-- union all select 'events', count(*) from public.events
-- union all select 'invites', count(*) from public.invites
-- union all select 'revisions', count(*) from public.revisions;

drop trigger if exists members_guard_privileges on public.members;
drop trigger if exists events_guard_identity on public.events;
drop trigger if exists invites_guard_identity on public.invites;
drop trigger if exists links_guard_identity on public.guardian_links;
drop trigger if exists families_guard_identity on public.families;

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

-- Rétablit le SELECT table complète (y compris doc) comme dans la migration d'origine.
grant select, update on table public.families to authenticated;
grant select, insert, update on table public.members to authenticated;
grant select, insert, update on table public.guardian_links to authenticated;
grant select, insert, update on table public.events to authenticated;
grant select, insert, update on table public.invites to authenticated;
grant select on table public.revisions to authenticated;

create policy families_select on public.families
for select to authenticated
using (public.shares_family(id) and deleted_at is null);

create policy families_update on public.families
for update to authenticated
using (public.shares_family(id) and exists (
  select 1 from public.members m
  where m.family_id = families.id and m.user_id = auth.uid() and m.role = 'tuteur' and m.deleted_at is null
))
with check (public.shares_family(id));

create policy members_select on public.members
for select to authenticated
using (public.shares_family(family_id));

create policy members_insert on public.members
for insert to authenticated
with check (
  public.shares_family(family_id)
  and exists (
    select 1 from public.members m
    where m.family_id = members.family_id
      and m.user_id = auth.uid()
      and m.deleted_at is null
      and m.role in ('tuteur', 'parent')
  )
);

create policy members_update on public.members
for update to authenticated
using (public.shares_family(family_id))
with check (public.shares_family(family_id));

create policy links_select on public.guardian_links
for select to authenticated
using (public.shares_family(family_id));

create policy links_write on public.guardian_links
for all to authenticated
using (
  exists (
    select 1 from public.members m
    where m.family_id = guardian_links.family_id
      and m.user_id = auth.uid()
      and m.deleted_at is null
      and m.role in ('tuteur', 'parent')
  )
)
with check (
  exists (
    select 1 from public.members m
    where m.family_id = guardian_links.family_id
      and m.user_id = auth.uid()
      and m.deleted_at is null
      and m.role in ('tuteur', 'parent')
  )
);

create policy events_select on public.events
for select to authenticated
using (public.can_select_event(events));

create policy events_insert on public.events
for insert to authenticated
with check (public.can_write_event(events));

create policy events_update on public.events
for update to authenticated
using (public.can_write_event(events))
with check (public.can_write_event(events));

create policy invites_select on public.invites
for select to authenticated
using (public.shares_family(family_id));

create policy invites_insert on public.invites
for insert to authenticated
with check (
  public.shares_family(family_id)
  and exists (
    select 1 from public.members m
    where m.family_id = invites.family_id
      and m.user_id = auth.uid()
      and m.deleted_at is null
      and (m.role = 'tuteur' or (m.role = 'parent' and invites.role <> 'tuteur'))
  )
);

create policy invites_update on public.invites
for update to authenticated
using (public.shares_family(family_id))
with check (public.shares_family(family_id));

create policy revisions_select on public.revisions
for select to authenticated
using (public.shares_family(family_id));

-- Restaure les RPC d'origine (sans le garde « already in a family »).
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
  if exists (select 1 from public.families where id = p_family_id) then
    if exists (
      select 1 from public.members
      where family_id = p_family_id and user_id = auth.uid() and deleted_at is null
    ) then
      return;
    end if;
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
  select * into inv from public.invites where code = p_code;
  if inv.code is null or inv.revoked or inv.accepted_by is not null or inv.expires_at < now() then
    raise exception 'invite unavailable';
  end if;
  insert into public.members (id, family_id, user_id, name, color, role, managed, updated_at, doc)
  values (p_member_id, inv.family_id, auth.uid(), p_name, p_color, inv.role, inv.role = 'enfant', now(), p_doc);
  update public.invites
  set accepted_by = p_member_id, updated_at = now(), doc = doc || jsonb_build_object('acceptedBy', p_member_id)
  where code = p_code;
  return inv.family_id;
end;
$$;

drop function if exists public.guard_member_privilege_columns();
drop function if exists public.guard_event_identity_columns();
drop function if exists public.guard_invite_identity_columns();
drop function if exists public.guard_link_identity_columns();
drop function if exists public.guard_family_identity_columns();
drop function if exists public.guards_ward(text, text);
drop function if exists public.is_family_parent_or_tuteur(text);
drop function if exists public.is_family_tuteur(text);
drop function if exists public.is_verified_member(text);
drop function if exists public.current_member_role(text);
drop function if exists public.current_member_id(text);

-- Contrôle après rollback (lecture seule) : les comptes de lignes doivent
-- être identiques à ceux relevés avant le rollback.
-- select 'families' as rel, count(*) as n from public.families
-- union all select 'members', count(*) from public.members
-- union all select 'guardian_links', count(*) from public.guardian_links
-- union all select 'events', count(*) from public.events
-- union all select 'invites', count(*) from public.invites
-- union all select 'revisions', count(*) from public.revisions;
