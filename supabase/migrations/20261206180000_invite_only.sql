-- Invite-only sign-in.
-- Only an email on the invite list can make a Spindle account. Admins keep the
-- list from inside the app; everyone already signed up keeps their account.
-- The list itself is reached only through the functions below.

alter table public.profiles add column if not exists is_admin boolean not null default false;

create table if not exists public.invites (
  email text primary key check (email = lower(email) and email like '%_@_%'),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

-- an admin can't hand themselves rights through the profile they're allowed to edit
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- stops a new account unless its email is on the list.
-- The very first account in an empty project is let through, so a fresh project can be set up.
create or replace function public.check_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.invites i where i.email = lower(coalesce(new.email, ''))) then
    return new;
  end if;
  if not exists (select 1 from auth.users) then
    return new;
  end if;
  raise exception 'Spindle is invite only: % is not on the invite list', coalesce(new.email, 'this email')
    using errcode = '42501';
end;
$$;

drop trigger if exists before_auth_user_created on auth.users;
create trigger before_auth_user_created
  before insert on auth.users
  for each row execute function public.check_invite();

-- the invite list, with who has signed up from it
create or replace function public.list_invites()
returns table (email text, joined boolean, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can see the invite list' using errcode = '42501';
  end if;
  return query
    select i.email, exists (select 1 from auth.users u where lower(u.email) = i.email), i.created_at
    from public.invites i
    order by i.created_at desc;
end;
$$;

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
end;
$$;

-- takes an email off the list; an account already made from it stays
create or replace function public.uninvite_person(person text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can change the invite list' using errcode = '42501';
  end if;
  delete from public.invites where email = lower(trim(person));
end;
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.check_invite() from public, anon, authenticated;
revoke all on function public.list_invites() from public, anon;
revoke all on function public.invite_person(text) from public, anon;
revoke all on function public.uninvite_person(text) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.list_invites() to authenticated;
grant execute on function public.invite_person(text) to authenticated;
grant execute on function public.uninvite_person(text) to authenticated;

-- To make someone an admin (run in the SQL editor, with their account's email):
--   update public.profiles set is_admin = true
--   where id = (select id from auth.users where email = 'them@example.com');
