(() => {
    const SUPABASE_URL = 'https://myxznzkizjochlcrjyqu.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_H8pyeFmgHqFjxJpACLdJMQ_hjV5ZhO9';

    const IDLE_TIMEOUT_MS = 60 * 60 * 1000;
    const ACTIVITY_KEY = 'packhouseLastActivity';
    const authKey = 'sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token';

    if (!window.supabase) {
        throw new Error(
            'Supabase JS client was not loaded before supabase-config.js.'
        );
    }

    if (!window.packhouseSupabase) {
        window.packhouseSupabase = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_ANON_KEY,
            { auth: { storageKey: authKey } }
        );
    }

    async function protectSession(client) {
        if (/\/(login|register)\.html$/i.test(location.pathname)) return client;
        const { data: { session } } = await client.auth.getSession();
        if (!session) return client;

        let timer;
        let ended = false;
        let lastWrite = 0;

        function returnToLogin() {
            ended = true;
            clearTimeout(timer);
            document.documentElement.hidden = true;
            location.replace('/Pages/login.html');
        }

        async function expire() {
            ended = true;
            document.documentElement.hidden = true;
            localStorage.removeItem('packhouseSession');
            try {
                const { error } = await client.auth.signOut({ scope: 'local' });
                if (error) throw error;
            } catch (error) {
                // An offline workstation must still drop its persisted credentials.
                console.warn('Could not confirm idle logout with Supabase.', error);
                localStorage.removeItem(authKey);
            } finally {
                returnToLogin();
            }
        }

        // Always check the shared deadline before accepting input after sleep.
        function check(activity = false) {
            if (ended) return;
            const now = Date.now();
            let last = Number(localStorage.getItem(ACTIVITY_KEY));
            if (last && now - last >= IDLE_TIMEOUT_MS) return expire();
            if (activity || !last || last > now) {
                localStorage.setItem(ACTIVITY_KEY, String(now));
                lastWrite = now;
                last = now;
            }
            clearTimeout(timer);
            timer = setTimeout(check, last + IDLE_TIMEOUT_MS - now);
        }

        function onInput(event) {
            if (!event.isTrusted || ended) return;
            if (event.type === 'pointermove' && Date.now() - lastWrite < 1000) return;
            check(true);
            if (ended) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        }

        for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'click']) {
            window.addEventListener(type, onInput, true);
        }
        window.addEventListener('storage', event => {
            if (event.key === authKey && !event.newValue) returnToLogin();
        });
        window.addEventListener('pageshow', event => {
            if (event.persisted) location.reload();
            else check();
        });
        window.addEventListener('focus', () => check());
        document.addEventListener('visibilitychange', () => check());
        await check();
        return client;
    }

    if (!window.packhouseSupabaseReady) {
        window.packhouseSupabaseReady = protectSession(window.packhouseSupabase);
    }
    let managerCheck;
    window.packhouseIsManager = function () {
        if (!managerCheck) {
            managerCheck = window.packhouseSupabaseReady.then(async client => {
                const { data, error } = await client.rpc('has_role', { required_role: 'manager' });
                if (error) throw error;
                return data === true;
            }).catch(error => {
                managerCheck = undefined;
                throw error;
            });
        }
        return managerCheck;
    };

    document.addEventListener('DOMContentLoaded', async () => {
        const links = document.querySelectorAll('[data-fruit-manager]');
        if (!links.length) return;
        try {
            if (await window.packhouseIsManager()) {
                for (const link of links) link.style.removeProperty('display');
            }
        } catch (error) {
            console.warn('Cannot verify Fruit Intelligence access.', error);
        }
    });
})();
