# Switching on Spindle's online mode

Spindle works with no account at all: that's **guest mode**, and it's what the
site does today. Records and songs stay in the browser.

**Online mode** adds sign-in (an emailed link or code, no password), keeps
records and songs online so they follow you to any device, and lets you share a
playlist with a link that friends open on WhatsApp to join. It runs on a free
[Supabase](https://supabase.com) project that you own.

## Where it stands (Dec 6, 2026)

Online mode is **on**, and sign-in is **invite only**. The `spindle` project
(Mumbai, free plan) exists, the migrations in `supabase/migrations/` have
run, and its Project URL and publishable key are in `src/cloud/config.ts`.
What's left is in Supabase's dashboard only, steps 3 and 4 below: the sign-in
link settings and, if you want it, the code in the sign-in emails.

## Invite only

Only emails on the invite list can make an account, and you are the only
**admin**. Sign in and tap your name at the top to manage it:

- **Asking to join.** Someone who isn't on the list and tries to sign in can
  leave their name and a short note. They show up here; tap *Let in* to put
  their email on the list, or *Turn down*. Spindle doesn't message them, so the
  *Email them* button opens your mail app with a short note to send. A turned
  down email stays turned down even if it asks again.
- **Who can sign in.** Add an email yourself, tap *Invite*, then *Tell … on
  WhatsApp*. People already signed up keep their accounts if you take them off.

The check lives in the database (`20261206180000_invite_only.sql`, with requests in `20261206190000_access_requests.sql`), so leave
Supabase's *Allow new users to sign up* switched **on**: switching it off would
also stop invited people from signing up by email link or code.

To make someone else an admin, run this in the SQL Editor:
`update public.profiles set is_admin = true where id = (select id from auth.users where email = 'them@example.com');`

Guests who aren't invited still get everything that stays on their device:
*My music* points Spindle at a music folder or songs on the device, and they
either land on the wall as records by themselves or get pressed by hand.

## What you do (about 10 minutes)

1. **Make a Supabase project.** Sign in at supabase.com and choose *New project*.
   Name it `spindle`, pick the Mumbai region, and set a database password.
   Keep that password to yourself; Spindle never needs it.
2. **Create the tables and sharing rules.** In the project, open *SQL Editor*,
   start a new query, paste the whole of
   [`supabase/migrations/20261206120000_spindle_online.sql`](../supabase/migrations/20261206120000_spindle_online.sql)
   and press *Run*. It should finish with "Success. No rows returned". Then do the
   same with `supabase/migrations/20261206163000_tighten_function_access.sql`
   `supabase/migrations/20261206180000_invite_only.sql` and
   `supabase/migrations/20261206190000_access_requests.sql`.
3. **Let sign-in links come back to the site.** Open *Authentication > URL
   Configuration*:
   - Site URL: `https://l8y.github.io/Spindle/`
   - Redirect URLs: add `https://l8y.github.io/Spindle/**`
4. *(Optional)* **Show a code in the sign-in email too**, for when the link opens
   in a different browser from the app. In *Authentication > Emails*, edit the
   *Magic Link* and *Confirm signup* templates (first-time sign-ins get the
   second one) and add a line such as `Or type this code: {{ .Token }}`.
5. **Copy two values** from *Project Settings > API Keys* (or *Data API*):
   - the **Project URL** (`https://<something>.supabase.co`)
   - the **anon public key**, or the **publishable key** that starts `sb_publishable_`

   These two are meant to be public: they can only do what the sharing rules
   allow. Do **not** copy the `service_role` or *secret* key anywhere.

## Turning it on in the site

Put the two values in `src/cloud/config.ts` (`PROJECT_URL` and `ANON_KEY`), or
set them as GitHub repository variables `SUPABASE_URL` and `SUPABASE_ANON_KEY`
(*Settings > Secrets and variables > Actions > Variables*); the deploy passes
those to the build. Push, and the account button in the top-left corner starts
offering sign-in.

## Good to know on the free plan

- Supabase's built-in email sends only a few sign-in emails an hour. That's
  fine for you and some friends; for more people, add your own email sender
  under *Authentication > Emails > SMTP*.
- File storage is 1 GB, and each song can be up to 50 MB.
- A free project pauses after a week with no visits; open the Supabase
  dashboard to wake it.

## How sharing works

- Every table has row-level security. People see their own records, plus the
  records on playlists they've joined. Song files sit in a private bucket and
  follow the same rule.
- A share link holds a random token. Opening it shows the playlist's name and
  who shared it; joining needs a signed-in account. Links last 30 days.
- Members can add their own records to a playlist. Leaving a playlist takes
  its records off your wall.
- `supabase/tests/` has a check that walks three people through these rules on
  a local Postgres.
