// Snapshot displayed cell values only. Hidden sheets, rows and columns stay private.
window.packingImport = (() => {
  const fields = ['Date', 'Version', 'Packing Week', 'Bins', 'Packhouse', 'Contact', 'Prepared by', 'Notes'];

  async function loadReader() {
    if (window.XLSX) return window.XLSX;
    for (const src of ['https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', '../node_modules/xlsx/dist/xlsx.full.min.js']) {
      const ok = await new Promise(resolve => {
        const script = document.createElement('script');
        script.onload = () => resolve(!!window.XLSX);
        script.onerror = () => resolve(false);
        script.src = src;
        document.head.append(script);
      });
      if (ok) return window.XLSX;
    }
    throw new Error('Excel reader unavailable. Check the connection and try again.');
  }

  function readSheet(xlsx, sheet, title) {
    if (!sheet?.['!ref']) return null;
    const {s, e} = xlsx.utils.decode_range(sheet['!ref']);
    const visible = (start, end, settings) =>
      Array.from({length:end-start+1}, (_, i) => start+i).filter(i => !settings?.[i]?.hidden);
    const rows = visible(s.r, e.r, sheet['!rows']);
    const cols = visible(s.c, e.c, sheet['!cols']);
    if (rows.length * cols.length > 100000) throw new Error('Please export just the packing instruction area.');
    const values = rows.map(r => cols.map(c => {
      const cell = sheet[xlsx.utils.encode_cell({r,c})];
      return cell ? String(cell.w ?? xlsx.utils.format_cell(cell)).trim() : '';
    }));
    const end = values.reduce((max,row) => Math.max(max, row.findLastIndex(Boolean)+1), 0);
    if (!end) return null;
    const header = values.findIndex(row => /^code$/i.test(row[0]) && row.some(v => /^count$/i.test(v)));
    const start = header > 0 && /instruction/i.test(values[header-1][0]) ? header-1 : Math.max(header,0);
    const info = {};
    const other = [];
    for (const row of values.slice(0,start)) {
      const [first='', ...rest] = row.filter(Boolean);
      if (!first) continue;
      const label = fields.find(key => first.toLowerCase().replace(/:$/, '') === key.toLowerCase());
      if (label) info[label] = rest.shift() || '';
      else if (/^prepared by\s*:/i.test(first)) info['Prepared by'] = first.split(':').slice(1).join(':').trim();
      else other.push(first);
      if (rest.length) info.Notes = [info.Notes, ...rest].filter(Boolean).join(' · ');
    }
    const grid = values.slice(start).map(row => row.slice(0,end));
    const merges = [];
    for (const range of sheet['!merges'] || []) {
      const r = rows.indexOf(range.s.r)-start, c = cols.indexOf(range.s.c);
      if (r < 0 || c < 0 || c >= end) continue;
      const height = rows.slice(r+start).filter(i => i <= range.e.r).length;
      const width = cols.slice(c,end).filter(i => i <= range.e.c).length;
      if (height*width > 1) merges.push([r,c,height,width]);
    }
    return {title, company:other.shift() || '', details:other, info, grid, merges};
  }

  async function read(file) {
    if (file.size > 15000000) throw new Error('Please choose a file under 15 MB.');
    const name = file.name.replace(/\.[^.]+$/, '');
    if (/\.xlsx$/i.test(file.name)) {
      const xlsx = await loadReader();
      const book = xlsx.read(await file.arrayBuffer(), {type:'array', cellStyles:true, cellHTML:false});
      const sheets = book.SheetNames.flatMap((title,i) => {
        if (book.Workbook?.Sheets?.[i]?.Hidden) return [];
        const sheet = readSheet(xlsx, book.Sheets[title], title);
        return sheet ? [sheet] : [];
      });
      if (!sheets.length) throw new Error('No visible instructions found in this workbook.');
      return {name, sheets, rows:[]};
    }
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) throw new Error('Choose an XLSX, JPEG, PNG or WebP file.');
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 2600 / Math.max(bitmap.width,bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width*scale));
    canvas.height = Math.max(1, Math.round(bitmap.height*scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    bitmap.close();
    return {name, photo:canvas.toDataURL('image/jpeg',0.9), info:{}, rows:[]};
  }

  function renderGrid(sheet, host) {
    const table = document.createElement('table');
    table.className = 'import-grid';
    const spans = new Map();
    for (const [r,c,h,w] of sheet.merges) {
      for (let y=r;y<r+h;y++) for (let x=c;x<c+w;x++) spans.set(y+','+x, null);
      spans.set(r+','+c, [h,w]);
    }
    let headings = [];
    for (const [r,row] of sheet.grid.entries()) {
      const section = /^(pack|packing)\s+instruction/i.test(row[0]);
      const header = /^code$/i.test(row[0]);
      if (header) headings = row;
      const tr = table.insertRow();
      tr.className = section ? 'section-row' : header ? 'column-row' : '';
      row.forEach((value,c) => {
        const span = spans.get(r+','+c);
        if (span === null) return;
        const cell = document.createElement(section || header ? 'th' : 'td');
        if (span) [cell.rowSpan, cell.colSpan] = span;
        const week = header && /^\d{1,2}$/.test(value);
        cell.textContent = week ? 'Week '+value : value;
        if (/^\d{1,2}$/.test(headings[c])) cell.className='week-cell';
        tr.append(cell);
      });
    }
    host.replaceChildren(table);
  }
  return {fields, read, renderGrid};
})();
