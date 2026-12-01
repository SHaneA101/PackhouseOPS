(() => {
    const SUPABASE_URL = 'https://myxznzkizjochlcrjyqu.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_H8pyeFmgHqFjxJpACLdJMQ_hjV5ZhO9';

    if (!window.supabase) {
        throw new Error(
            'Supabase JS client was not loaded before supabase-config.js.'
        );
    }

    if (!window.packhouseSupabase) {
        window.packhouseSupabase = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_ANON_KEY
        );
    }

    if (!window.packhouseSupabaseReady) {
        window.packhouseSupabaseReady = Promise.resolve(
            window.packhouseSupabase
        );
    }
})();