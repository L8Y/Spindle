-- Asking to join.
-- Someone who isn't on the invite list can leave their email, name and a short note.
-- Only an admin sees the requests, and approving one puts the email on the invite list.
-- The table is reached only through the functions below.

create table if not exists public.access_requests (
  email text primary key check (email = lower(email) and email like '%_@_%' and length(email) <= 254),
  name text not null default '' check (length(name) <= 60),
  note text not null default '' check (length(note) <= 280),
  -- a turned-down request stays, so the same email can't keep asking
  status text not null default 'pending' check (status in ('pending', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;

-- anyone, signed in or not, can ask. It never says whether the email is already invited.
create or replace function public.request_access(person text, who text default '', why text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := lower(trim(coalesce(person, '')));
  nm text := left(trim(coalesce(who, '')), 60);
  nt text := left(trim(coalesce(why, '')), 280);
begin
  if clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(clean) > 254 then
    raise exception 'That email address doesn’t look right' using errcode = '22023';
  end if;
  -- already let in: nothing to ask for
  if exists (select 1 from public.invites i where i.email = clean) then
    return;
  end if;
  -- keeps the list from being flooded
  if (select count(*) from public.access_requests r where r.status = 'pending') >= 300
     and not exists (select 1 from public.access_requests r where r.email = clean) then
    raise exception 'Spindle has a lot of requests waiting just now. Try again tomorrow.' using errcode = '54000';
  end if;
  insert into public.access_requests as r (email, name, note)
  values (clean, nm, nt)
  on conflict (email) do update
    set name = excluded.name, note = excluded.note, updated_at = now()
    -- a turned-down email stays turned down
    where r.status = 'pending';
end;
$$;

-- the requests waiting for an answer, newest first
create or replace function public.list_requests()
returns table (email text, name text, note text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can see requests to join' using errcode = '42501';
  end if;
  return query
    select r.email, r.name, r.note, r.updated_at
    from public.access_requests r
    where r.status = 'pending'
    order by r.updated_at desc;
end;
$$;

-- yes: onto the invite list, and the request is done
create or replace function public.approve_request(person text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := lower(trim(person));
begin
  if not public.is_admin() then
    raise exception 'Only an admin can let people in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.access_requests r where r.email = clean) then
    raise exception 'That request isn’t there any more' using errcode = '22023';
  end if;
  insert into public.invites (email, invited_by) values (clean, auth.uid())
  on conflict (email) do nothing;
  delete from public.access_requests where email = clean;
end;
$$;

-- no: the request goes quiet, and asking again changes nothing
create or replace function public.decline_request(person text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can turn down requests' using errcode = '42501';
  end if;
  update public.access_requests set status = 'declined', updated_at = now()
  where email = lower(trim(person));
end;
$$;

-- inviting someone by hand clears any request of theirs
create or replace function public.invite_person(person text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := lower(trim(person));
begin
  if not public.is_admin() then
    raise exception 'Only an admin can invite people' using errcode = '42501';
  end if;
  if clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email address doesn’t look right' using errcode = '22023';
  end if;
  insert into public.invites (email, invited_by) values (clean, auth.uid())
  on conflict (email) do nothing;
  delete from public.access_requests where email = clean;
end;
$$;

revoke all on function public.request_access(text, text, text) from public;
revoke all on function public.list_requests() from public, anon;
revoke all on function public.approve_request(text) from public, anon;
revoke all on function public.decline_request(text) from public, anon;
revoke all on function public.invite_person(text) from public, anon;
grant execute on function public.request_access(text, text, text) to anon, authenticated;
grant execute on function public.list_requests() to authenticated;
grant execute on function public.approve_request(text) to authenticated;
grant execute on function public.decline_request(text) to authenticated;
grant execute on function public.invite_person(text) to authenticated;
