// Online mode switches on when both values are set: at build time as
// VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or in the two constants below.
// Both are meant to be public (the anon key only does what the database's
// row-level security allows). Never put the service role key here.
const PROJECT_URL = 'https://ozphhrksmidpxyzgncml.supabase.co'
const ANON_KEY = 'sb_publishable_0KFYbfJZe0GG4F62hLo1TA_Pj1HBZr0'

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {}

export const cloudConfig = {
  url: (env.VITE_SUPABASE_URL || PROJECT_URL).trim(),
  anonKey: (env.VITE_SUPABASE_ANON_KEY || ANON_KEY).trim(),
}

export const cloudConfigured = () => !!(cloudConfig.url && cloudConfig.anonKey)

/** the private bucket that holds song files and sleeves */
export const BUCKET = 'songs'
