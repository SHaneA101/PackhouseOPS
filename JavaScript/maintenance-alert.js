/**
 * Packhouse Operations - Maintenance Alert System
 * Monitors local storage and Supabase maintenance state in real time.
 * Displays prominent flashing alerts in index.html, sidebar navigation,
 * and production line cards.
 */

(() => {
  'use strict';

  const SECTIONS = [
    {
      key: 'greenlineSizerMaintenance',
      line: 'Greenline',
      lineKey: 'greenline',
      equipment: 'Greenline Sizer',
      page: 'maf-rhoda-sizer-greenline.html',
      lineClass: 'line-greenline'
    },
    {
      key: 'greenlineInfeedMaintenance',
      line: 'Greenline',
      lineKey: 'greenline',
      equipment: 'Greenline Infeed',
      page: 'greenline-infeed.html',
      lineClass: 'line-greenline'
    },
    {
      key: 'bluelineSizerMaintenance',
      line: 'Blueline',
      lineKey: 'blueline',
      equipment: 'Blueline Sizer',
      page: 'blueline-sizer.html',
      lineClass: 'line-blueline'
    },
    {
      key: 'bluelineInfeedMaintenance',
      line: 'Blueline',
      lineKey: 'blueline',
      equipment: 'Blueline Infeed',
      page: 'blueline-infeed.html',
      lineClass: 'line-blueline'
    }
  ];

  // Map known IDs to friendly human-readable names
  const KNOWN_NAMES = {
    // Greenline Sizer
    'sizer-main': 'MAF Rhoda Sizer Greenline',
    'conveyor-top': 'Carton Conveyor (Top)',
    'conveyor-middle': 'Carton Conveyor (Middle)',
    'conveyor-bottom': 'Carton Conveyor (Bottom)',
    'camera-box': 'Camera Box',

    // Blueline Sizer
    'sizer-blueline1': 'MAF Rhoda Sizer Blueline 1',
    'sizer-blueline2': 'MAF Rhoda Sizer Blueline 2',

    // Infeed components
    'spreader': 'Infeed Spreader',
    'spreader1': 'Spreader 1',
    'spreader2': 'Spreader 2',
    'belts1': 'Belts 1',
    'belts2': 'Belts 2',
    'finger1': 'Fbelts 1',
    'finger2': 'Fbelts 2',
    'module-belt-1': 'Module Belt 1',
    'module-belt-2': 'Module Belt 2',
    'central-finger-belts': 'Central Finger Belts',
    'finger-belts': 'Finger Belts',
    'wax-tunnel': 'Wax Tunnel',
    'wax1': 'Wax Tunnel 1',
    'wax2': 'Wax Tunnel 2',
    'wax-brushes': 'Wax Brushes',
    'brush1': 'Wax Brush 1',
    'brush2': 'Wax Brush 2',
    'drying-tunnel': 'Drying Tunnel',
    'dry1': 'Drying Tunnel 1',
    'dry2': 'Drying Tunnel 2',
    'flooder': 'Flooder',
    'flood1': 'Flooder 1',
    'flood2': 'Flooder 2',
    'elev1': 'Elevator 1',
    'elev2': 'Elevator 2',
    'flume': 'Flume',
    'small-fruit-el': 'Small Fruit Elevator',
    'finger-sorter-1': 'Finger Belts Sorter 1',
    'finger-sorter-2': 'Finger Belts Sorter 2',
    'tipper-belt-1': 'Tipper Belt 1',
    'tipper-belt-2': 'Tipper Belt 2',
    'troller1': 'T-Roller 1',
    'troller2': 'T-Roller 2',
    'tipper1': 'Tipper 1',
    'tipper2': 'Tipper 2'
  };

  function normalizeCompKey(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/^sizer\s+/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/[()]/g, '')
      .trim();
  }

  function resolveComponentName(id, item) {
    if (item && item.name) return item.name;
    if (item && item.component) return item.component;
    if (KNOWN_NAMES[id]) return KNOWN_NAMES[id];

    // Table regex: table-59 -> Table 59
    const tableMatch = id.match(/^table-(\d+)$/i);
    if (tableMatch) return `Table ${tableMatch[1]}`;

    // Bin filler regex: bin-1 or bin-A -> Bin Filler 1 / Bin Filler A
    const binMatch = id.match(/^bin-([a-zA-Z0-9]+)$/i);
    if (binMatch) return `Bin Filler ${binMatch[1]}`;

    // Singulation belt regex: singulation-1 -> Singulation Belt 1
    const singMatch = id.match(/^singulation-(\d+)$/i);
    if (singMatch) return `Singulation Belt ${singMatch[1]}`;

    // Sorter table regex: sorter-table-1 or sorter1 -> Sorter Table 1
    const sorterMatch = id.match(/^sorter-?table?-?(\d+)$/i);
    if (sorterMatch) return `Sorter Table ${sorterMatch[1]}`;

    // Bree belt regex: bree1 -> Bree Belt 1
    const breeMatch = id.match(/^bree(\d+)$/i);
    if (breeMatch) return `Bree Belt ${breeMatch[1]}`;

    // Infeed peach regex: infeed-peach-1 -> Infeed Peach 1
    const peachMatch = id.match(/^infeed-peach-(\d+)$/i);
    if (peachMatch) return `Infeed Peach ${peachMatch[1]}`;

    // Fallback: title-case dashed or underscored words
    return id
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }

  function formatDuration(ms) {
    if (!ms || ms < 0) return 'Just started';
    const totalMinutes = Math.max(0, Math.floor(ms / 60000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0 && minutes === 0) return 'Under 1 min';
    if (hours === 0) return `${minutes}m`;
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }

  function formatStartTime(isoString) {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '—';
    }
  }

  function readLocalStorageSection(section) {
    try {
      const raw = localStorage.getItem(section.key);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  let isDetailsExpanded = true;
  let remoteMaintenanceCache = [];
  let isFetchingRemote = false;

  async function fetchRemoteMaintenance() {
    if (isFetchingRemote) return;
    if (!window.packhouseSupabaseReady) return;
    try {
      isFetchingRemote = true;
      const supabase = await window.packhouseSupabaseReady;
      const { data, error } = await supabase
        .from('maintenance_history')
        .select('line, equipment, component, status, fault, started_at, completed_at, updated_at')
        .order('updated_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error('Supabase returned invalid maintenance data.');
      remoteMaintenanceCache = data;
    } catch (error) {
      console.warn('Could not load shared maintenance alerts; using browser data.', error);
    } finally {
      isFetchingRemote = false;
    }
  }

  function collectActiveMaintenance() {
    const activeMap = new Map();
    const localSectionData = new Map();

    // 1. Scan LocalStorage for all 4 maintenance keys
    SECTIONS.forEach(section => {
      const data = readLocalStorageSection(section);
      localSectionData.set(section.key, data);

      Object.entries(data).forEach(([id, item]) => {
        if (!item || item.status !== 'maintenance') return;
        const compName = resolveComponentName(id, item);
        const startedTime = item.startedAt ? new Date(item.startedAt).getTime() : Date.now();
        const durationMs = Math.max(0, Date.now() - startedTime);
        const uniqueKey = `${section.equipment}::${compName}`;

        activeMap.set(uniqueKey, {
          id,
          key: section.key,
          line: section.line,
          lineKey: section.lineKey,
          equipment: section.equipment,
          lineClass: section.lineClass,
          page: section.page,
          component: compName,
          fault: item.fault ? item.fault.trim() : '',
          startedAt: item.startedAt || new Date().toISOString(),
          durationMs,
          updatedAt: item.completedAt || item.updatedAt || item.startedAt || new Date().toISOString()
        });
      });
    });

    // 2. Merge latest Supabase remote records (if remote is strictly newer than local)
    if (remoteMaintenanceCache.length) {
      const latestRemote = new Map();
      remoteMaintenanceCache.forEach(row => {
        const key = `${row.equipment}::${row.component}`;
        if (!latestRemote.has(key)) latestRemote.set(key, row);
      });

      latestRemote.forEach((row, uniqueKey) => {
        const [equipmentName, compName] = uniqueKey.split('::');
        const section = SECTIONS.find(s => s.equipment.toLowerCase() === (equipmentName || '').toLowerCase());
        if (!section) return;

        const localData = localSectionData.get(section.key) || {};
        const normRemote = normalizeCompKey(compName);

        // Check if the entire section has 0 active maintenance locally and has a recent update
        const hasActiveLocalInThisSection = Object.values(localData).some(item => item && item.status === 'maintenance');
        const sectionMaxLocalTime = Math.max(
          0,
          ...Object.values(localData).map(item => new Date(item?.completedAt || item?.updatedAt || item?.startedAt || 0).getTime())
        );

        const remoteTime = new Date(
          row.status === 'maintenance'
            ? row.started_at || row.updated_at || 0
            : row.completed_at || row.updated_at || row.started_at || 0
        ).getTime();

        // If the entire section was cleared locally and this action is newer than or equal to this remote event
        if (!hasActiveLocalInThisSection && sectionMaxLocalTime > 0 && remoteTime <= sectionMaxLocalTime + 1000) {
          activeMap.delete(uniqueKey);
          return;
        }

        const localEntry = Object.entries(localData).find(([id, item]) => {
          if (id === compName) return true;
          const normId = normalizeCompKey(id);
          const normItemName = normalizeCompKey(item?.name || item?.component);
          return normId === normRemote || normItemName === normRemote || normRemote.includes(normId) || normId.includes(normRemote);
        });

        const localItem = localEntry ? localEntry[1] : null;
        const localId = localEntry ? localEntry[0] : compName;
        const localTime = new Date(localItem?.completedAt || localItem?.updatedAt || localItem?.startedAt || 0).getTime();

        // If local storage has an explicit status for this item
        if (localItem) {
          if (localItem.status === 'operational' && localTime >= remoteTime) {
            activeMap.delete(uniqueKey);
            return;
          }
        }

        if (remoteTime > localTime) {
          if (row.status === 'maintenance') {
            const startedTime = row.started_at ? new Date(row.started_at).getTime() : Date.now();
            activeMap.set(uniqueKey, {
              id: localId,
              key: section.key,
              line: row.line || section.line,
              lineKey: section.lineKey,
              equipment: row.equipment || section.equipment,
              lineClass: section.lineClass,
              page: section.page,
              component: compName,
              fault: row.fault ? row.fault.trim() : '',
              startedAt: row.started_at,
              durationMs: Math.max(0, Date.now() - startedTime),
              updatedAt: row.updated_at || row.started_at
            });
          } else {
            activeMap.delete(uniqueKey);
          }
        }
      });
    }

    return Array.from(activeMap.values());
  }

  function renderAlertBanner(activeItems) {
    const container = document.getElementById('maintenanceAlertSection');
    if (!container) return;

    if (activeItems.length === 0) {
      container.classList.remove('hidden');
      container.innerHTML = `
        <div class="maintenance-all-clear">
          <div>
            <strong>✅ All Lines Operational</strong> — No components are currently under maintenance on Greenline or Blueline.
          </div>
          <div>
            <a href="maintenance-history.html">View Maintenance History & Logs →</a>
          </div>
        </div>
      `;
      return;
    }

    // Has active maintenance items!
    container.classList.remove('hidden');

    const totalCount = activeItems.length;
    const linesAffected = [...new Set(activeItems.map(i => i.line))].join(' & ');
    const componentsSummary = activeItems.map(i => `${i.component} (${i.line})`).join(', ');

    const cardsHtml = activeItems.map(item => `
      <article class="maint-component-card" data-component-id="${escapeHtml(item.id)}">
        <div>
          <div class="maint-card-top">
            <div class="maint-card-badges">
              <span class="maint-line-pill ${item.lineClass}">
                ${item.line === 'Greenline' ? '🟢' : '🔵'} ${escapeHtml(item.line)}
              </span>
              <span class="maint-equip-pill">${escapeHtml(item.equipment)}</span>
            </div>
            <span class="maint-flashing-status">Under Maintenance</span>
          </div>

          <h3 class="maint-component-name">${escapeHtml(item.component)}</h3>

          ${item.fault ? `
            <div class="maint-fault-box">
              <span class="maint-fault-label">Reported Fault / Reason:</span>
              <p class="maint-fault-message">"${escapeHtml(item.fault)}"</p>
            </div>
          ` : `
            <div class="maint-fault-box" style="background: rgba(100, 116, 139, 0.12); border-color: rgba(100, 116, 139, 0.25);">
              <span class="maint-fault-label" style="color: #94a3b8;">Fault:</span>
              <p class="maint-fault-message" style="color: #94a3b8; font-style: italic;">No fault notes specified</p>
            </div>
          `}
        </div>

        <div class="maint-card-footer">
          <div class="maint-time-indicator">
            <span>⏱️ Down:</span>
            <strong>${formatDuration(item.durationMs)}</strong>
            <span style="opacity: 0.7;">(since ${formatStartTime(item.startedAt)})</span>
          </div>
          <a class="maint-inspect-link" href="${item.page}">
            Open Board ↗
          </a>
        </div>
      </article>
    `).join('');

    container.innerHTML = `
      <div class="maintenance-alert-box" role="alert" aria-live="assertive">
        <div class="maint-alert-header">
          <div class="maint-alert-title-group">
            <div class="maint-beacon">
              <div class="maint-beacon-dot"></div>
              <div class="maint-beacon-ping"></div>
            </div>
            <div>
              <div class="maint-alert-meta">
                <span class="maint-alert-tag">⚠️ MAINTENANCE ALERT</span>
                <span class="maint-alert-count-pill">${totalCount} Active ${totalCount === 1 ? 'Component' : 'Components'}</span>
              </div>
              <h2 class="maint-alert-heading">
                Maintenance in Progress on ${escapeHtml(linesAffected)}
              </h2>
              <p class="maint-alert-subheading">
                Components affected: <strong style="color: #fff;">${escapeHtml(componentsSummary)}</strong>
              </p>
            </div>
          </div>
          <div class="maint-alert-actions">
            <a class="maint-btn-link" href="maintenance-history.html">
              <span>📋</span> Maintenance History
            </a>
            <button id="maintToggleDetailsBtn" class="maint-btn-toggle" type="button" aria-expanded="${isDetailsExpanded}">
              ${isDetailsExpanded ? '▲ Hide Details' : '▼ Show Details (' + totalCount + ')'}
            </button>
          </div>
        </div>

        <div id="maintCardsGrid" class="maint-cards-grid ${isDetailsExpanded ? '' : 'collapsed'}">
          ${cardsHtml}
        </div>
      </div>
    `;

    const toggleBtn = document.getElementById('maintToggleDetailsBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        isDetailsExpanded = !isDetailsExpanded;
        const grid = document.getElementById('maintCardsGrid');
        if (grid) grid.classList.toggle('collapsed', !isDetailsExpanded);
        toggleBtn.setAttribute('aria-expanded', String(isDetailsExpanded));
        toggleBtn.textContent = isDetailsExpanded
          ? '▲ Hide Details'
          : `▼ Show Details (${totalCount})`;
      });
    }
  }

  function updateSidebarNavigation(activeItems) {
    const maintDropdown = document.getElementById('navMaintenanceDropdown') ||
      [...document.querySelectorAll('.nav-dropdown')].find(el => el.textContent.includes('Maintenance'));
    if (!maintDropdown) return;
    const maintButton = maintDropdown.querySelector('.nav-dropdown-toggle');
    if (!maintButton) return;

    // Check existing or create badge on main Maintenance button
    let badge = maintButton.querySelector('.nav-maint-badge');
    const totalCount = activeItems.length;

    if (totalCount > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'nav-maint-badge';
        const caret = maintButton.querySelector('.caret');
        if (caret) caret.before(badge);
        else maintButton.appendChild(badge);
      }
      badge.textContent = `${totalCount} ACTIVE`;
      badge.style.display = 'inline-flex';
    } else if (badge) {
      badge.remove();
    }

    // Update submenu items
    const sublinks = maintDropdown.querySelectorAll('.nav-sub-link');
    sublinks.forEach(link => {
      const href = (link.getAttribute('href') || link.dataset.maintPage || '').toLowerCase();
      const countForPage = activeItems.filter(i => (i.page || '').toLowerCase() === href).length;

      let subDot = link.querySelector('.nav-sub-maint-dot');
      if (countForPage > 0) {
        if (!subDot) {
          subDot = document.createElement('span');
          subDot.className = 'nav-sub-maint-dot';
          link.appendChild(subDot);
        }
        subDot.textContent = `(${countForPage})`;
        subDot.style.display = 'inline-flex';
      } else if (subDot) {
        subDot.remove();
      }
    });
  }

  function updateLineOverviewCards(activeItems) {
    const greenlineItems = activeItems.filter(i => i.line === 'Greenline');
    const bluelineItems = activeItems.filter(i => i.line === 'Blueline');

    const updateCard = (lineKey, items) => {
      const card = document.querySelector(`[data-line-card="${lineKey}"]`);
      if (!card) return;
      const heading = card.querySelector('.line-current-heading');
      if (!heading) return;

      let alertBadge = heading.querySelector('.card-line-maint-alert');
      if (items.length > 0) {
        if (!alertBadge) {
          alertBadge = document.createElement('span');
          alertBadge.className = 'card-line-maint-alert';
          heading.insertBefore(alertBadge, heading.querySelector('[data-line-status]'));
        }
        const compNames = items.map(i => i.component).join(', ');
        alertBadge.textContent = `${items.length} in Maint: ${compNames}`;
        alertBadge.title = `Active Maintenance: ${compNames}`;
        alertBadge.style.display = 'inline-flex';
      } else if (alertBadge) {
        alertBadge.remove();
      }
    };

    updateCard('greenline', greenlineItems);
    updateCard('blueline1', bluelineItems);
    updateCard('blueline2', bluelineItems);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function refresh() {
    const active = collectActiveMaintenance();
    renderAlertBanner(active);
    updateSidebarNavigation(active);
    updateLineOverviewCards(active);
  }

  // Periodic polling and event hooks
  function init() {
    refresh();
    fetchRemoteMaintenance().then(refresh);

    // Instant update on localStorage changes from another tab/window
    window.addEventListener('storage', () => {
      refresh();
    });

    // Custom app event if triggered locally
    window.addEventListener('packhouseMaintenanceUpdated', () => {
      refresh();
    });

    // Refresh every 3 seconds for live timers and state updates
    window.setInterval(() => {
      refresh();
    }, 3000);

    // Refresh remote Supabase data every 10 seconds
    window.setInterval(() => {
      fetchRemoteMaintenance().then(refresh);
    }, 10000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  // Expose global trigger for other scripts
  window.packhouseRefreshMaintenanceAlerts = refresh;
})();
