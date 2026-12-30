/* =========================================================
   UNIPACK PACKHOUSE
   SUPABASE AUTHENTICATION
   ========================================================= */

(function () {

    'use strict';

    const packingAlertsUrl = new URL('packing-alerts.js', document.currentScript.src);
    const LOGIN_PAGE = window.location.pathname.toLowerCase().includes('/packerdashboard/')
        ? '../Pages/login.html'
        : 'login.html';


    /* =====================================================
       GET SUPABASE CLIENT
       ===================================================== */

    function getSupabaseClient() {

        if (
            window.packhouseSupabase &&
            window.packhouseSupabase.auth
        ) {
            return window.packhouseSupabase;
        }

        console.error(
            'Supabase client is not available.',
            {
                packhouseSupabase:
                    window.packhouseSupabase,

                supabase:
                    window.supabase
            }
        );

        return null;
    }


    /* =====================================================
       GET SESSION
       ===================================================== */

    async function getSession() {

        const supabase =
            getSupabaseClient();

        if (!supabase) {

            console.error(
                'Cannot get session because Supabase is not initialized.'
            );

            return null;
        }


        try {

            const {
                data,
                error
            } = await supabase.auth.getSession();


            if (error) {

                console.error(
                    'Supabase getSession error:',
                    error
                );

                return null;
            }


            return data.session || null;

        } catch (error) {

            console.error(
                'Supabase session error:',
                error
            );

            return null;
        }

    }


    /* =====================================================
       GET CURRENT USER
       ===================================================== */

    async function getCurrentUser() {

        const supabase =
            getSupabaseClient();

        if (!supabase) {
            return null;
        }


        try {

            const {
                data,
                error
            } = await supabase.auth.getUser();


            if (error) {

                console.error(
                    'Supabase getUser error:',
                    error
                );

                return null;
            }


            return data.user || null;

        } catch (error) {

            console.error(
                'Supabase user error:',
                error
            );

            return null;
        }

    }


    /* =====================================================
       DISPLAY USER
       ===================================================== */

    function addProfileStyles() {
        if (document.getElementById('packhouse-auth-profile-styles')) {
            return;
        }

        const style = document.createElement('style');
        style.id = 'packhouse-auth-profile-styles';
        style.textContent = `
            .auth-profile-card {
                display: flex;
                align-items: center;
                gap: 10px;
                min-width: 0;
                margin: 16px 8px 0;
                padding: 11px 9px;
                border: 1px solid var(--border, var(--ops-border, #1a2d42));
                border-radius: 8px;
                background: var(--card, var(--ops-panel, #121e2d));
                color: var(--text, var(--ops-text, #e0f2fe));
            }
            .auth-profile-card .auth-profile-avatar,
            .auth-profile-inline .auth-profile-avatar {
                display: grid;
                flex: 0 0 34px;
                width: 34px;
                height: 34px;
                place-items: center;
                border-radius: 50%;
                background: rgba(0, 136, 255, .18);
                color: var(--cyan, var(--ops-cyan, #00f2ff));
                font-size: .72rem;
                font-weight: 800;
                letter-spacing: .03em;
            }
            .auth-profile-copy { min-width: 0; }
            .auth-profile-copy [data-auth-name] {
                display: block;
                overflow: hidden;
                color: var(--text, var(--ops-text, #e0f2fe));
                font-size: .76rem;
                font-weight: 700;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .auth-profile-copy [data-auth-email] {
                display: block;
                overflow: hidden;
                margin-top: 3px;
                color: var(--muted, var(--ops-muted, #94a3b8));
                font-size: .64rem;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .auth-profile-inline {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                max-width: min(260px, 100%);
                min-width: 0;
                color: var(--text, var(--ops-text, #e0f2fe));
                text-align: left;
            }
            .auth-profile-inline .auth-profile-avatar { flex-basis: 30px; width: 30px; height: 30px; }
            .auth-profile-inline .auth-profile-copy [data-auth-name] { font-size: .72rem; }
            .auth-profile-inline .auth-profile-copy [data-auth-email] { font-size: .62rem; }
            @media (max-width: 600px) {
                .auth-profile-card { margin-right: 4px; margin-left: 4px; }
                .auth-profile-inline { max-width: 190px; }
            }
        `;
        document.head.appendChild(style);
    }

    function createProfileElements(container, avatarClass) {
        const avatar = document.createElement('span');
        avatar.className = `auth-profile-avatar ${avatarClass || ''}`.trim();
        avatar.dataset.authAvatar = '';
        avatar.setAttribute('aria-hidden', 'true');

        const copy = document.createElement('span');
        copy.className = 'auth-profile-copy';

        const name = document.createElement('span');
        name.dataset.authName = '';
        name.textContent = 'Loading user...';

        const email = document.createElement('span');
        email.dataset.authEmail = '';

        copy.append(name, email);
        container.append(avatar, copy);
    }

    function ensureUserProfile() {
        addProfileStyles();

        const sidebar = document.querySelector('.sidebar');
        if (sidebar) {
            let profile = sidebar.querySelector('[data-auth-profile]');
            if (!profile) {
                profile = sidebar.querySelector('.user-card');
                if (profile) {
                    profile.dataset.authProfile = '';
                } else {
                    profile = document.createElement('div');
                    profile.className = 'auth-profile-card';
                    profile.dataset.authProfile = '';
                    createProfileElements(profile);
                    sidebar.appendChild(profile);
                }
            }

            if (!profile.querySelector('[data-auth-avatar]')) {
                const oldAvatar = profile.querySelector('.avatar');
                if (oldAvatar) oldAvatar.dataset.authAvatar = '';
            }
            if (!profile.querySelector('[data-auth-name]')) {
                const oldName = profile.querySelector('b');
                if (oldName) oldName.dataset.authName = '';
            }
            if (!profile.querySelector('[data-auth-email]')) {
                const oldEmail = profile.querySelector('small');
                if (oldEmail) oldEmail.dataset.authEmail = '';
            }
            return;
        }

        let profile = document.querySelector('[data-auth-profile]');
        if (!profile) {
            profile = document.querySelector('[data-auth-user]');
            if (profile) {
                profile.dataset.authProfile = '';
                profile.classList.add('auth-profile-inline');
                profile.replaceChildren();
                createProfileElements(profile);
            } else {
                const host = document.querySelector(
                    '.top-actions, .header-actions, .controls, .topbar, .page-header-inner, .top'
                );
                if (!host) return;
                profile = document.createElement('div');
                profile.className = 'auth-profile-inline';
                profile.dataset.authProfile = '';
                createProfileElements(profile);
                host.appendChild(profile);
            }
        }
    }

    function displayUser(user) {

        if (!user) {
            return;
        }

        ensureUserProfile();

        const metadata =
            user.user_metadata || {};


        const name =
            metadata.full_name ||
            metadata.name ||
            metadata.display_name ||
            [metadata.first_name, metadata.last_name].filter(Boolean).join(' ') ||
            user.email ||
            'User';


        const email =
            user.email || '';
        const initials = name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(function (part) { return part[0]; })
            .join('')
            .toUpperCase() || 'U';


        /* -------------------------------------------------
           STANDARD IDs
           ------------------------------------------------- */

        const nameIds = [
            'authUserName',
            'userName',
            'currentUserName'
        ];


        const emailIds = [
            'authUserEmail',
            'userEmail',
            'currentUserEmail'
        ];


        nameIds.forEach(function (id) {

            const element =
                document.getElementById(id);

            if (element) {
                element.textContent = name;
            }

        });


        emailIds.forEach(function (id) {

            const element =
                document.getElementById(id);

            if (element) {
                element.textContent = email;
            }

        });

        document
            .querySelectorAll('[data-auth-name]')
            .forEach(function (element) {
                element.textContent = name;
            });

        document
            .querySelectorAll('[data-auth-avatar]')
            .forEach(function (element) {
                element.textContent = initials;
            });


        /* -------------------------------------------------
           DATA ATTRIBUTES
           ------------------------------------------------- */

        document
            .querySelectorAll('[data-auth-user]')
            .forEach(function (element) {

                if (element.hasAttribute('data-auth-profile')) {
                    return;
                }

                element.textContent = name;

            });


        document
            .querySelectorAll('[data-auth-email]')
            .forEach(function (element) {

                element.textContent = email;

            });


        /* -------------------------------------------------
           BODY DATA
           ------------------------------------------------- */

        if (document.body) {

            document.body.dataset.userId =
                user.id;

        }

        document
            .querySelectorAll('[data-auth-profile]')
            .forEach(function (element) {
                element.title = `Signed in as ${name}${email ? ` · ${email}` : ''}`;
                element.dataset.userId = user.id;
            });

    }


    /* =====================================================
       LOGOUT
       ===================================================== */

    async function signOut() {

        const supabase =
            getSupabaseClient();

        if (!supabase) {

            alert(
                'Supabase is not connected.'
            );

            return false;
        }


        try {

            const {
                error
            } = await supabase.auth.signOut();


            if (error) {

                console.error(
                    'Logout error:',
                    error
                );

                alert(
                    'Unable to log out.'
                );

                return false;
            }


            window.location.href =
                LOGIN_PAGE;

            return true;

        } catch (error) {

            console.error(
                'Logout error:',
                error
            );

            return false;
        }

    }


    /* =====================================================
       LOGOUT BUTTONS
       ===================================================== */

    function setupLogoutButtons() {

        const buttons = [];


        [
            'logoutBtn',
            'logoutButton',
            'signOutBtn'
        ].forEach(function (id) {

            const button =
                document.getElementById(id);

            if (button) {
                buttons.push(button);
            }

        });


        document
            .querySelectorAll('[data-auth-logout]')
            .forEach(function (button) {

                buttons.push(button);

            });


        buttons.forEach(function (button) {

            button.addEventListener(
                'click',
                async function (event) {

                    event.preventDefault();

                    await signOut();

                }
            );

        });

    }


    /* =====================================================
       AUTH STATE LISTENER
       ===================================================== */

    function setupAuthListener() {

        const supabase =
            getSupabaseClient();

        if (!supabase) {
            return;
        }


        supabase.auth.onAuthStateChange(
            function (event, session) {

                console.log(
                    'Supabase Auth:',
                    event
                );


                if (
                    event === 'SIGNED_OUT'
                ) {

                    window.location.href =
                        LOGIN_PAGE;

                    return;
                }


                if (
                    session &&
                    session.user
                ) {

                    displayUser(
                        session.user
                    );

                }

            }
        );

    }


    /* =====================================================
       PROTECT CURRENT PAGE
       ===================================================== */

    async function requireAuth() {

        const session =
            await getSession();


        if (!session) {

            const currentPage =
                window.location.pathname
                    .split('/')
                    .pop()
                    .toLowerCase();


            if (
                currentPage !==
                LOGIN_PAGE
            ) {

                window.location.href =
                    LOGIN_PAGE;

            }


            return null;
        }


        displayUser(
            session.user
        );


        return session;

    }


    /* =====================================================
       INITIALIZE
       ===================================================== */

    async function initializeAuth() {

        console.log(
            'Initializing Packhouse Supabase authentication...'
        );


        /* -------------------------------------------------
           WAIT FOR CONFIG
           ------------------------------------------------- */

        if (
            window.packhouseSupabaseReady
        ) {

            try {

                await window.packhouseSupabaseReady;

            } catch (error) {

                console.error(
                    'Supabase initialization failed:',
                    error
                );

                return;
            }

        }


        /* -------------------------------------------------
           CHECK CLIENT
           ------------------------------------------------- */

        const supabase =
            getSupabaseClient();


        if (!supabase) {

            console.error(
                'AUTH STOPPED: Supabase client does not exist.'
            );

            return;
        }


        console.log(
            'Supabase client connected.'
        );


        /* -------------------------------------------------
           CHECK SESSION
           ------------------------------------------------- */

        const session =
            await getSession();


        const currentPage =
            window.location.pathname
                .split('/')
                .pop()
                .toLowerCase();


        const isPublicAuthPage =
            currentPage === 'login.html' ||
            currentPage === 'register.html';


        if (!session) {

            console.log(
                'No authenticated Supabase session.'
            );


            if (!isPublicAuthPage) {

                window.location.href =
                    LOGIN_PAGE;

                return;
            }

        } else {

            console.log(
                'Authenticated user:',
                session.user.email
            );


            displayUser(
                session.user
            );

            if (!isPublicAuthPage && !document.getElementById('packingAlertsScript')) {
                const alerts = document.createElement('script');
                alerts.id = 'packingAlertsScript';
                alerts.src = packingAlertsUrl.href;
                document.head.append(alerts);
            }

        }


        setupLogoutButtons();

        setupAuthListener();

    }


    /* =====================================================
       PUBLIC API
       ===================================================== */

    window.PackhouseAuth = {

        getSession:
            getSession,

        getCurrentUser:
            getCurrentUser,

        signOut:
            signOut,

        requireAuth:
            requireAuth,

        displayUser:
            displayUser

    };


    /* =====================================================
       START
       ===================================================== */

    if (
        document.readyState ===
        'loading'
    ) {

        document.addEventListener(
            'DOMContentLoaded',
            initializeAuth
        );

    } else {

        initializeAuth();

    }

})();
