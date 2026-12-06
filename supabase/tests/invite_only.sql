-- Invite-only walk-through. Load supabase_stub.sql and every migration first, then run this.
-- Expected: the stranger and the friend's admin attempts fail; the invited friend gets in.
\set ON_ERROR_STOP 0
-- first account in an empty project gets through
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'owner@x.com');
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-00000000000a';
-- a stranger can't make an account
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'friend@x.com');
select count(*) as users_after_stranger from auth.users;
-- the admin invites them
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.is_admin() as owner_is_admin;
select public.invite_person('  Friend@X.com ');
select public.invite_person('not an email');
select * from public.list_invites();
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'friend@x.com');
select count(*) as users_after_invite, (select count(*) from public.profiles) as profiles from auth.users;
-- the friend is not an admin and can't see or change the list, or make themselves one
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.is_admin() as friend_is_admin;
select public.invite_person('third@x.com');
select * from public.list_invites();
select * from public.invites;
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set display_name = 'Asha' where id = '00000000-0000-0000-0000-00000000000b';
select display_name, is_admin from public.profiles where id = '00000000-0000-0000-0000-00000000000b';
-- signed-out visitors can't call any of it
reset role; set role anon;
select public.is_admin();
select public.invite_person('x@y.com');
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.uninvite_person('friend@x.com');
select * from public.list_invites();
reset role;
select count(*) as users_still from auth.users;
