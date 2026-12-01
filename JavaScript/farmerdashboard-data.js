(() => {
  const farmers = [];
  let activeFilter = 'all';

  const rows = document.getElementById('farmerRows');
  const search = document.getElementById('search');
  const rowCount = document.getElementById('rowCount');
  const empty = document.getElementById('empty');
  const filters = [...document.querySelectorAll('.filter')];
  const summaryCards = [...document.querySelectorAll('.cards .card')];
  const farmHeaders = [
    'Farm',
    'Farm code',
    'Client',
    'Contact person',
    'VAT number',
    'Physical address',
    'Status',
  ];

  document.querySelector('.page-heading h2').textContent = 'Paltrack Farms';
  document.querySelector('.page-heading p').textContent = 'Loading farms from Paltrack dbo.pp_farm...';
  document.querySelector('.panel-title h3').textContent = 'Farm Directory';
  document.querySelector('.week').textContent = 'Paltrack · dbo.pp_farm';
  document.querySelector('.farmers thead tr').replaceChildren(
    ...farmHeaders.map((label) => {
      const th = document.createElement('th');
      th.textContent = label;
      return th;
    }),
  );
  document.querySelector('.search').placeholder = 'Search farm, code, client, or address...';
  document.getElementById('empty').textContent = 'No farms match your search.';

  summaryCards.forEach((card, index) => {
    card.querySelector('.summary-label').textContent =
      ['Total farms', 'Active farms', 'Inactive farms'][index];
    card.querySelector('.summary-value').textContent = '—';
    card.querySelector('.summary-note').textContent =
      index === 0 ? 'Source: Paltrack dbo.pp_farm' : 'Waiting for Paltrack';
  });

  filters.forEach((button, index) => {
    const filter = ['all', 'active', 'inactive'][index];
    if (!filter) {
      button.remove();
      return;
    }
    button.textContent = ['All farms', 'Active', 'Inactive'][index];
    button.dataset.filter = filter;
    button.classList.toggle('active', index === 0);
  });

  function getFarmName(farm) {
    return farm.NAME || farm.LONG_DESC || farm.MED_DESC || farm.FARM_CODE || 'Unnamed farm';
  }

  function isFarmActive(farm) {
    const value = String(farm.ACTIVE ?? farm.active ?? '').trim().toUpperCase();
    return !['N', 'NO', '0', 'FALSE', 'INACTIVE'].includes(value);
  }

  function farmAddress(farm) {
    return [
      farm.PHYS_ADDRESS1,
      farm.PHYS_ADDRESS2,
      farm.PHYS_ADDRESS3,
      farm.PHYS_POSTAL_CODE,
    ]
      .filter((part) => part !== null && part !== undefined && String(part).trim())
      .join(', ') || '—';
  }

  function createCell(value, tagName = 'td') {
    const cell = document.createElement(tagName);
    cell.textContent = value === null || value === undefined || value === '' ? '—' : String(value);
    return cell;
  }

  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const visible = farmers.filter((farm) => {
      const active = isFarmActive(farm);
      const matchesFilter =
        activeFilter === 'all' ||
        (activeFilter === 'active' && active) ||
        (activeFilter === 'inactive' && !active);
      const searchable = [
        getFarmName(farm),
        farm.FARM_CODE,
        farm.CLIENT_CODE,
        farm.CONTACT_PERSON,
        farm.VAT_NUMBER,
        farmAddress(farm),
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return matchesFilter && searchable.includes(query);
    });

    rows.replaceChildren(
      ...visible.map((farm) => {
        const row = document.createElement('tr');
        const nameCell = createCell(getFarmName(farm));
        const name = document.createElement('strong');
        name.textContent = getFarmName(farm);
        nameCell.replaceChildren(name);
        const statusCell = document.createElement('td');
        const status = document.createElement('span');
        const active = isFarmActive(farm);
        status.className = `status-pill ${active ? 'ready' : 'issue'}`;
        status.textContent = active ? 'Active' : 'Inactive';
        statusCell.appendChild(status);
        row.append(
          nameCell,
          createCell(farm.FARM_CODE),
          createCell(farm.CLIENT_CODE),
          createCell(farm.CONTACT_PERSON),
          createCell(farm.VAT_NUMBER),
          createCell(farmAddress(farm)),
          statusCell,
        );
        return row;
      }),
    );

    rowCount.textContent = `Showing ${visible.length} of ${farmers.length} farms from dbo.pp_farm`;
    empty.style.display = visible.length ? 'none' : 'block';
    empty.textContent = farmers.length ? 'No farms match your search.' : 'No farm records were returned by Paltrack.';
  }

  function csvValue(value) {
    const text = String(value ?? '');
    const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replaceAll('"', '""')}"`;
  }

  document.getElementById('export').addEventListener('click', () => {
    const csvRows = [
      farmHeaders,
      ...farmers.map((farm) => [
        getFarmName(farm),
        farm.FARM_CODE,
        farm.CLIENT_CODE,
        farm.CONTACT_PERSON,
        farm.VAT_NUMBER,
        farmAddress(farm),
        isFarmActive(farm) ? 'Active' : 'Inactive',
      ]),
    ];
    const csv = csvRows.map((row) => row.map(csvValue).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'paltrack-farm-directory.csv';
    link.click();
    URL.revokeObjectURL(url);
  });

  search.addEventListener('input', render);
  filters.forEach((button) => {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.filter;
      filters.forEach((item) => item.classList.toggle('active', item === button));
      render();
    });
  });
  async function loadFarms() {
    try {
      const response = await fetch('/api/paltrack/farms', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Paltrack farms could not be loaded.');
      if (!Array.isArray(data.farms)) throw new Error('Paltrack returned an invalid farm list.');
      farmers.push(...data.farms);

      const activeCount = farmers.filter(isFarmActive).length;
      const counts = [farmers.length, activeCount, farmers.length - activeCount];
      summaryCards.forEach((card, index) => {
        card.querySelector('.summary-value').textContent = counts[index].toLocaleString();
        card.querySelector('.summary-note').textContent =
          index === 0 ? 'Source: Paltrack dbo.pp_farm' : 'Current Paltrack records';
      });
      document.querySelector('.page-heading p').textContent =
        `${farmers.length.toLocaleString()} farm records loaded from Paltrack dbo.pp_farm`;
      render();
      window.dispatchEvent(new CustomEvent('paltrack-farms-loaded', { detail: { farms: farmers } }));
    } catch (error) {
      rowCount.textContent = error.message;
      empty.textContent = 'Farm records could not be loaded. Check the Paltrack connection and refresh this page.';
      empty.style.display = 'block';
      summaryCards.forEach((card) => {
        card.querySelector('.summary-value').textContent = '—';
        card.querySelector('.summary-note').textContent = 'Paltrack unavailable';
      });
      document.querySelector('.page-heading p').textContent = error.message;
    }
  }

  window.addEventListener('paltrack-farms-loaded', (event) => {
    const farmerInput = document.getElementById('farmerName');
    if (!farmerInput) return;

    const options = document.createElement('datalist');
    options.id = 'paltrack-farm-options';
    event.detail.farms.forEach((farm) => {
      const option = document.createElement('option');
      option.value = getFarmName(farm);
      options.appendChild(option);
    });
    farmerInput.setAttribute('list', options.id);
    farmerInput.after(options);
  });

  loadFarms();
})();
