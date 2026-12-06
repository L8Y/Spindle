-- Spindle online mode: accounts, records kept online, and playlists shared by link.
-- Run this once in your Supabase project (SQL editor, or `supabase db push`).
-- Every table has row-level security on: people see their own things, and a
-- shared playlist (with its records and songs) only once they've joined it.

-- ── people ─────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  created_at timestamptz not null default now()
);

-- every new account gets a profile, named after the start of its email
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(split_part(coalesce(new.email, ''), '@', 1), 40))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── records ────────────────────────────────────────────────────────────────
-- sides: {"A":[{"id":"a1","title":"…","path":"<owner>/<record>/a1","duration":123.4}], "B":[…]}
create table if not exists public.records (
  id text primary key check (char_length(id) between 4 and 40),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) <= 120),
  artist text not null default '' check (char_length(artist) <= 120),
  color text not null default '#111111',
  accent text not null default '#f2a516',
  finish text not null default 'solid',
  cover_path text,
  sides jsonb not null default '{"A":[],"B":[]}'::jsonb,
  pressed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists records_owner_idx on public.records (owner);

-- ── playlists ──────────────────────────────────────────────────────────────
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.playlist_members (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (playlist_id, user_id)
);
create index if not exists playlist_members_user_idx on public.playlist_members (user_id);

create table if not exists public.playlist_records (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  record_id text not null references public.records (id) on delete cascade,
  added_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (playlist_id, record_id)
);
create index if not exists playlist_records_record_idx on public.playlist_records (record_id);

-- a share link: whoever holds the token can join the playlist until it expires or is revoked
create table if not exists public.playlist_invites (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  revoked boolean not null default false
);
create index if not exists playlist_invites_playlist_idx on public.playlist_invites (playlist_id);

-- ── helpers (security definer, so policies can ask without looping through RLS) ──
create or replace function public.is_playlist_member(p uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.playlist_members m
    where m.playlist_id = p and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_playlist_owner(p uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.playlists pl
    where pl.id = p and pl.owner = auth.uid()
  );
$$;

-- yours, or on a playlist you've joined
create or replace function public.can_see_record(r text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.records x where x.id = r and x.owner = auth.uid())
      or exists (
        select 1
        from public.playlist_records pr
        join public.playlist_members m on m.playlist_id = pr.playlist_id
        where pr.record_id = r and m.user_id = auth.uid()
      );
$$;

-- you, or someone you share a playlist with
create or replace function public.can_see_profile(u uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select u = auth.uid() or exists (
    select 1
    from public.playlist_members a
    join public.playlist_members b on b.playlist_id = a.playlist_id
    where a.user_id = auth.uid() and b.user_id = u
  );
$$;

-- the owner of a new playlist is its first member
create or replace function public.add_playlist_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.playlist_members (playlist_id, user_id, role)
  values (new.id, new.owner, 'owner')
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_playlist_created on public.playlists;
create trigger on_playlist_created
  after insert on public.playlists
  for each row execute function public.add_playlist_owner();

-- what a share link points to, shown before you join (no songs, just the name)
create or replace function public.invite_preview(invite text)
returns table (playlist_id uuid, playlist_name text, owner_name text, record_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select pl.id, pl.name, coalesce(p.display_name, ''),
         (select count(*) from public.playlist_records pr where pr.playlist_id = pl.id)
  from public.playlist_invites i
  join public.playlists pl on pl.id = i.playlist_id
  left join public.profiles p on p.id = pl.owner
  where i.token = invite and not i.revoked and i.expires_at > now();
$$;

-- join a playlist with a share link; returns the playlist's id
create or replace function public.join_playlist(invite text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  select i.playlist_id into target
  from public.playlist_invites i
  where i.token = invite and not i.revoked and i.expires_at > now();
  if target is null then
    raise exception 'This link has expired or was switched off' using errcode = 'P0002';
  end if;
  insert into public.playlist_members (playlist_id, user_id, role)
  values (target, auth.uid(), 'member')
  on conflict do nothing;
  return target;
end;
$$;

revoke all on function public.is_playlist_member(uuid) from public;
revoke all on function public.is_playlist_owner(uuid) from public;
revoke all on function public.can_see_record(text) from public;
revoke all on function public.can_see_profile(uuid) from public;
revoke all on function public.invite_preview(text) from public;
revoke all on function public.join_playlist(text) from public;
revoke all on function public.handle_new_user() from public;
revoke all on function public.add_playlist_owner() from public;
grant execute on function public.is_playlist_member(uuid) to authenticated;
grant execute on function public.is_playlist_owner(uuid) to authenticated;
grant execute on function public.can_see_record(text) to authenticated;
grant execute on function public.can_see_profile(uuid) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;
grant execute on function public.join_playlist(text) to authenticated;

-- ── row-level security ─────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.records enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_members enable row level security;
alter table public.playlist_records enable row level security;
alter table public.playlist_invites enable row level security;

-- signed-out visitors get nothing from the tables
revoke all on public.profiles, public.records, public.playlists,
  public.playlist_members, public.playlist_records, public.playlist_invites from anon;
grant select, insert, update, delete on public.profiles, public.records, public.playlists,
  public.playlist_members, public.playlist_records, public.playlist_invites to authenticated;

drop policy if exists "profiles: see yourself and your playlist mates" on public.profiles;
create policy "profiles: see yourself and your playlist mates" on public.profiles
  for select to authenticated using (public.can_see_profile(id));
drop policy if exists "profiles: change your own name" on public.profiles;
create policy "profiles: change your own name" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "records: yours and shared with you" on public.records;
create policy "records: yours and shared with you" on public.records
  for select to authenticated using (public.can_see_record(id));
drop policy if exists "records: add your own" on public.records;
create policy "records: add your own" on public.records
  for insert to authenticated with check (owner = auth.uid());
drop policy if exists "records: change your own" on public.records;
create policy "records: change your own" on public.records
  for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "records: delete your own" on public.records;
create policy "records: delete your own" on public.records
  for delete to authenticated using (owner = auth.uid());

drop policy if exists "playlists: ones you belong to" on public.playlists;
create policy "playlists: ones you belong to" on public.playlists
  for select to authenticated using (owner = auth.uid() or public.is_playlist_member(id));
drop policy if exists "playlists: start your own" on public.playlists;
create policy "playlists: start your own" on public.playlists
  for insert to authenticated with check (owner = auth.uid());
drop policy if exists "playlists: rename your own" on public.playlists;
create policy "playlists: rename your own" on public.playlists
  for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "playlists: delete your own" on public.playlists;
create policy "playlists: delete your own" on public.playlists
  for delete to authenticated using (owner = auth.uid());

-- members are added only by the triggers and join_playlist above
drop policy if exists "members: see who's in your playlists" on public.playlist_members;
create policy "members: see who's in your playlists" on public.playlist_members
  for select to authenticated using (public.is_playlist_member(playlist_id));
drop policy if exists "members: leave, or the owner removes" on public.playlist_members;
create policy "members: leave, or the owner removes" on public.playlist_members
  for delete to authenticated
  using ((user_id = auth.uid() and role <> 'owner') or (public.is_playlist_owner(playlist_id) and user_id <> auth.uid()));

drop policy if exists "playlist records: see them once you've joined" on public.playlist_records;
create policy "playlist records: see them once you've joined" on public.playlist_records
  for select to authenticated using (public.is_playlist_member(playlist_id));
drop policy if exists "playlist records: members add their own records" on public.playlist_records;
create policy "playlist records: members add their own records" on public.playlist_records
  for insert to authenticated
  with check (
    added_by = auth.uid()
    and public.is_playlist_member(playlist_id)
    and exists (select 1 from public.records r where r.id = record_id and r.owner = auth.uid())
  );
drop policy if exists "playlist records: take off what you added, or the owner does" on public.playlist_records;
create policy "playlist records: take off what you added, or the owner does" on public.playlist_records
  for delete to authenticated using (added_by = auth.uid() or public.is_playlist_owner(playlist_id));

drop policy if exists "invites: members see their playlist's links" on public.playlist_invites;
create policy "invites: members see their playlist's links" on public.playlist_invites
  for select to authenticated using (public.is_playlist_member(playlist_id));
drop policy if exists "invites: members make links" on public.playlist_invites;
create policy "invites: members make links" on public.playlist_invites
  for insert to authenticated
  with check (created_by = auth.uid() and public.is_playlist_member(playlist_id));
drop policy if exists "invites: switch off your own links, or the owner does" on public.playlist_invites;
create policy "invites: switch off your own links, or the owner does" on public.playlist_invites
  for update to authenticated
  using (created_by = auth.uid() or public.is_playlist_owner(playlist_id))
  with check (created_by = auth.uid() or public.is_playlist_owner(playlist_id));

-- ── song files ─────────────────────────────────────────────────────────────
-- private bucket; files live at <owner id>/<record id>/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('songs', 'songs', false, 52428800, array['audio/*', 'image/*'])
on conflict (id) do nothing;

drop policy if exists "songs: upload into your own folder" on storage.objects;
create policy "songs: upload into your own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'songs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "songs: replace your own files" on storage.objects;
create policy "songs: replace your own files" on storage.objects
  for update to authenticated
  using (bucket_id = 'songs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'songs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "songs: delete your own files" on storage.objects;
create policy "songs: delete your own files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'songs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "songs: play yours and those shared with you" on storage.objects;
create policy "songs: play yours and those shared with you" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'songs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.can_see_record((storage.foldername(name))[2])
    )
  );
