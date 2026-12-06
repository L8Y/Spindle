\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('11111111-1111-1111-1111-111111111111', 'asha@example.com'),
 ('22222222-2222-2222-2222-222222222222', 'bala@example.com'),
 ('33333333-3333-3333-3333-333333333333', 'chitra@example.com');
select 'profiles made by trigger', count(*) from public.profiles;

-- Asha presses two records and shares one playlist
set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.records (id, title, sides) values ('rec-asha-1', 'Saffron Road', '{"A":[{"id":"a1","title":"x","path":"11111111-1111-1111-1111-111111111111/rec-asha-1/a1","duration":3}],"B":[]}');
insert into public.records (id, title) values ('rec-asha-2', 'Private one');
insert into storage.objects (bucket_id, name) values ('songs', '11111111-1111-1111-1111-111111111111/rec-asha-1/a1'), ('songs', '11111111-1111-1111-1111-111111111111/rec-asha-2/a1');
insert into public.playlists (id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Truck stop mix');
insert into public.playlist_records (playlist_id, record_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'rec-asha-1');
insert into public.playlist_invites (token, playlist_id) values ('tok123', 'aaaaaaaa-0000-0000-0000-000000000001');
select 'asha members', count(*) from public.playlist_members;
reset role;

-- Bala: can't see anything of Asha's yet
set role authenticated; set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select 'bala sees records before join (0)', count(*) from public.records;
select 'bala sees playlists before join (0)', count(*) from public.playlists;
select 'bala sees song files before join (0)', count(*) from storage.objects;
select 'bala preview', * from public.invite_preview('tok123');
select 'bala preview bad token (0 rows)', count(*) from public.invite_preview('nope');
-- can't add himself as a member directly
do $$ begin
  insert into public.playlist_members (playlist_id, user_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222');
  raise exception 'should have been blocked';
exception when insufficient_privilege then raise notice 'direct member insert blocked: ok'; end $$;
select 'bala joins', public.join_playlist('tok123');
select 'bala sees records after join (1)', count(*) from public.records;
select 'bala sees which', id from public.records;
select 'bala sees song files after join (1)', count(*) from storage.objects;
select 'bala sees asha profile', display_name from public.profiles order by display_name;
select 'bala sees members (2)', count(*) from public.playlist_members;
-- Bala adds his own record to the playlist; can't add Asha's private one
insert into public.records (id, title) values ('rec-bala-1', 'Peacock Blue');
insert into public.playlist_records (playlist_id, record_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'rec-bala-1');
do $$ begin
  insert into public.playlist_records (playlist_id, record_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'rec-asha-2');
  raise exception 'should have been blocked';
exception when insufficient_privilege then raise notice 'adding someone else''s record blocked: ok'; end $$;
-- Bala can't upload into Asha's folder
do $$ begin
  insert into storage.objects (bucket_id, name) values ('songs', '11111111-1111-1111-1111-111111111111/rec-asha-1/evil');
  raise exception 'should have been blocked';
exception when insufficient_privilege then raise notice 'upload into another folder blocked: ok'; end $$;
-- Bala can't edit Asha's record
update public.records set title = 'hacked' where id = 'rec-asha-1';
reset role;
select 'asha title unchanged', title from public.records where id = 'rec-asha-1';

-- Chitra, who never joined, sees nothing
set role authenticated; set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select 'chitra records (0)', count(*) from public.records;
select 'chitra files (0)', count(*) from storage.objects;
select 'chitra profiles (1, herself)', count(*) from public.profiles;
reset role;

-- signed-out visitors
set role anon; set request.jwt.claim.sub = '';
select 'anon preview works', playlist_name from public.invite_preview('tok123');
do $$ begin
  perform count(*) from public.records;
  raise exception 'should have been blocked';
exception when insufficient_privilege then raise notice 'anon table read blocked: ok'; end $$;
do $$ begin
  perform public.join_playlist('tok123');
  raise exception 'should have been blocked';
exception when insufficient_privilege then raise notice 'anon join blocked: ok'; end $$;
reset role;

-- Asha switches the link off; it stops working
set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update public.playlist_invites set revoked = true where token = 'tok123';
select 'asha sees bala record via playlist (2 records + bala = 3)', count(*) from public.records;
reset role;
set role authenticated; set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin
  perform public.join_playlist('tok123');
  raise exception 'should have been blocked';
exception when no_data_found then raise notice 'revoked link refused: ok'; end $$;
reset role;
-- Bala leaves
set role authenticated; set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
delete from public.playlist_members where user_id = auth.uid();
select 'bala after leaving sees only his own (1)', count(*) from public.records;
reset role;
