-- Asking to join, walked through. Load the stub and every migration first (as for
-- invite_only.sql), then run invite_only.sql and this.
-- Expected: anyone can ask; only the admin sees, approves and turns down requests;
-- an approved email can then make an account; a turned-down email stays turned down.
\set ON_ERROR_STOP 0
-- signed-out visitors ask to join
set role anon;
select public.request_access('Meera@Y.com', 'Meera', 'Asha''s sister, loves old Rafi records');
select public.request_access('pest@y.com', 'Pest', 'let me in');
select public.request_access('not an email', 'x', 'y');
select public.request_access('long@y.com', repeat('n', 100), repeat('z', 900));
-- they can't read the requests, approve themselves or touch the table
select * from public.list_requests();
select public.approve_request('meera@y.com');
select * from public.access_requests;
insert into public.access_requests (email) values ('sneak@y.com');
reset role;
select length(name) as name_len, length(note) as note_len from public.access_requests where email = 'long@y.com';
-- a signed-in friend who isn't the admin can't either
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select * from public.list_requests();
select public.approve_request('meera@y.com');
select public.decline_request('meera@y.com');
reset role;
-- the admin sees them, lets Meera in and turns the pest down
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select email, name, note from public.list_requests();
select public.approve_request('meera@y.com');
select public.decline_request('pest@y.com');
select email from public.list_requests();
select email, joined from public.list_invites() where email = 'meera@y.com';
reset role;
-- the pest asks again: still turned down, still not on the list
set role anon;
select public.request_access('pest@y.com', 'Pest', 'please');
reset role;
select email, status, note from public.access_requests order by email;
-- Meera can now make an account; the pest can't
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000c', 'meera@y.com');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'pest@y.com');
select email from auth.users order by email;
-- asking with an email that's already invited says nothing and adds nothing
set role anon;
select public.request_access('meera@y.com', 'Meera', 'again');
reset role;
select count(*) as meera_requests from public.access_requests where email = 'meera@y.com';
