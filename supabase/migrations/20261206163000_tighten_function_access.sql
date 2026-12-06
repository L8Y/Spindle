-- Supabase grants EXECUTE on new functions to anon and authenticated directly,
-- so revoking from public isn't enough. Trigger functions need no grant at all,
-- and signed-out visitors may only preview an invite.
revoke execute on function public.handle_new_user() from anon, authenticated;
revoke execute on function public.add_playlist_owner() from anon, authenticated;
revoke execute on function public.is_playlist_member(uuid) from anon;
revoke execute on function public.is_playlist_owner(uuid) from anon;
revoke execute on function public.can_see_record(text) from anon;
revoke execute on function public.can_see_profile(uuid) from anon;
revoke execute on function public.join_playlist(text) from anon;
