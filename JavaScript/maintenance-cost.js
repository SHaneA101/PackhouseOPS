(() => {
  const bulkFaults = new Set(['Full tables stopped', 'Lot End']);

  window.groupMaintenanceCostRows = (items, minutesFor, recordFor = item => item) => {
    const groups = new Map();
    const rowGroups = [];

    items.forEach((item, index) => {
      const row = recordFor(item) || {};
      const isBulk = bulkFaults.has(row.fault);
      const key = isBulk
        ? ['bulk', row.equipment || '', row.fault || '', row.started_at || ''].join('|')
        : ['record', index].join('|');
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          isBulk,
          minutes: 0,
          lines: new Set(),
          rows: [],
        };
        groups.set(key, group);
      }

      const minutes = Math.max(0, Number(minutesFor(item)) || 0);
      group.minutes = Math.max(group.minutes, minutes);
      if (row.line) group.lines.add(row.line);
      group.rows.push({ item, index });
      rowGroups[index] = group;
    });

    const normalizedGroups = [...groups.values()].map(group => ({
      ...group,
      line: group.lines.size ? [...group.lines].sort().join(' / ') : 'Unassigned',
      firstIndex: group.rows[0]?.index ?? -1,
    }));

    return { groups: normalizedGroups, rowGroups };
  };
})();
