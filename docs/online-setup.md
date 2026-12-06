# Switching on Spindle's online mode

Spindle works with no account at all: that's **guest mode**, and it's what the
site does today. Records and songs stay in the browser.

**Online mode** adds sign-in (an emailed link or code, no password), keeps
records and songs online so they follow you to any device, and lets you share a
playlist with a link that friends open on WhatsApp to join. It runs on a free
[Supabase](https://supabase.com) project that you own.

## Where it stands (Dec 6, 2026)

Online mode is **on**. The `spindle` project (Mumbai, free plan) exists, both
migrations in `supabase/migrations/` have run, and its Project URL and
publishable key are in `src/cloud/config.ts`. What's left is in Supabase's
dashboard only, steps 3 and 4 below: the sign-in link settings and, if you want
it, the code in the sign-in emails.

## What you do (about 10 minutes)

1. **Make a Supabase project.** Sign in at supabase.com and choose *New project*.
   Name it `spindle`, pick the Mumbai region, and set a database password.
   Keep that password to yourself; Spindle never needs it.
2. **Create the tables and sharing rules.** In the project, open *SQL Editor*,
   start a new query, paste the whole of
   [`supabase/migrations/20261206120000_spindle_online.sql`](../supabase/migrations/20261206120000_spindle_online.sql)
   and press *Run*. It should finish with "Success. No rows returned". Then do the
   same with `supabase/migrations/20261206163000_tighten_function_access.sql`.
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
