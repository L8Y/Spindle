# Checking the sharing rules

`sharing_rules.sql` walks three people through the row-level security in
`../migrations`: before and after joining a playlist by link, adding records,
uploading songs, leaving, and a link that was switched off.

It runs on a plain local Postgres 16 with `supabase_stub.sql` standing in for
Supabase's `auth` and `storage` schemas:

```
createdb spindle_rls
psql -d spindle_rls -f supabase_stub.sql
psql -d spindle_rls -v ON_ERROR_STOP=1 -f ../migrations/20261206120000_spindle_online.sql
psql -d spindle_rls -f sharing_rules.sql
```

Every `NOTICE ... : ok` line is a blocked action that should be blocked, and the
counts in each row's label are what that person should see.

`invite_only.sql` checks the invite list: a stranger can't make an account, an
admin's invite lets that email in, and nobody else can read or change the list
or make themselves an admin. Load the stub and all three migrations first, in
date order. Run `sharing_rules.sql` before the invite-only migration, since it
makes accounts nobody invited.

`access_requests.sql` checks asking to join: anyone can ask, only the admin can
see, approve or turn down requests, an approved email can then sign up, and a
turned-down email stays turned down. Run it after `invite_only.sql`, with the
`20261206190000_access_requests.sql` migration loaded.
