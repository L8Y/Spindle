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
