// Browser-safe Supabase configuration.
// This key is the publishable/anon key and must only be used with RLS enabled.
const PACKHOUSE_SUPABASE_URL = 'https://myxznzkizjochlcrjyqu.supabase.co';
const PACKHOUSE_SUPABASE_ANON_KEY = 'sb_publishable_H8pyeFmgHqFjxJpACLdJMQ_hjV5ZhO9';

window.packhouseSupabase = null;
window.packhouseSupabaseReady = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
  .then(({ createClient }) => {
    window.packhouseSupabase = createClient(PACKHOUSE_SUPABASE_URL, PACKHOUSE_SUPABASE_ANON_KEY);
    return window.packhouseSupabase;
  })
  .catch((error) => {
    console.error('Supabase could not be loaded.', error);
    throw error;
  });
