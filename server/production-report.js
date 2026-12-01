import sql from 'mssql'
import { getPool } from './db.js'
import { orpheaConfig } from './orphea.config.js'

const LINE_NAMES = { greenline: 'Greenline', blueline1: 'Blueline 1', blueline2: 'Blueline 2' }
const ALIASES = { groenlyn: 'greenline', blueline: 'blueline1' }

const RUN_SELECT = `SELECT TOP 1
  L.Numero_lot AS run_id, L.Numero_lot AS lot,
  A.Code_adherent AS puc, A.Nom_adherent AS grower,
  V.Nom_variete AS variety, E.Nom_espece AS commodity, P.Nom_parcelle AS orchard,
  L.Date_recolte AS picking_date, L.Debut_calibrage AS sizing_date,
  CONVERT(varchar(8), L.Temps_calibrage, 108) AS sizing_length,
  L.Debut_calibrage AS start_sizing, L.Fin_calibrage AS end_sizing,
  L.Commentaire AS comment, L.Nb_palox AS total_bins,
  L.Poids_total_calibre AS total_weight, L.Nombre_total_calibre AS total_fruit
FROM dbo.Lotapport L
LEFT JOIN dbo.Parcelle P ON L.Code_parcelle = P.Code_parcelle
LEFT JOIN dbo.Clone C ON P.Code_clone = C.Code_clone
LEFT JOIN dbo.Variete V ON COALESCE(C.Code_variete, P.Code_clone) = V.Code_variete
LEFT JOIN dbo.Espece E ON V.Code_espece = E.Code_espece
LEFT JOIN dbo.Adherent A ON P.Code_adherent = A.Code_adherent`

const QUERIES = {
  current: `${RUN_SELECT}
    WHERE L.Debut_calibrage IS NOT NULL
    ORDER BY CASE WHEN L.Fin_calibrage IS NULL THEN 0 ELSE 1 END, L.Numero_lot DESC`,
  run: `${RUN_SELECT} WHERE L.Numero_lot = @runId`,
  product: `SELECT Nom_article AS product_name, SUM(Poids) AS weight, SUM(Nb_fruit) AS fruit
    FROM dbo.Lotapportresultat WHERE Numero_lot = @runId
    GROUP BY Nom_article ORDER BY MIN(Num_article), Nom_article`,
  quality: `SELECT Num_qualite + 1 AS label, SUM(Poids) AS weight, SUM(Nb_fruit) AS fruit
    FROM dbo.Lotapportresultat WHERE Numero_lot = @runId
    GROUP BY Num_qualite ORDER BY Num_qualite`,
  colour: `SELECT Num_couleur + 1 AS label, SUM(Poids) AS weight, SUM(Nb_fruit) AS fruit
    FROM dbo.Lotapportresultat WHERE Numero_lot = @runId
    GROUP BY Num_couleur ORDER BY Num_couleur`,
  size: `SELECT Nom_calibre AS label,
      CASE UPPER(Nom_calibre) WHEN '1' THEN 10 WHEN '1X' THEN 20 WHEN '1XX' THEN 30 WHEN '1XXX' THEN 40
        WHEN '2' THEN 50 WHEN '3' THEN 60 WHEN '4' THEN 70 WHEN '4X' THEN 80 WHEN '5' THEN 90 WHEN '6' THEN 100
        WHEN 'ALL' THEN 110 WHEN 'O/S' THEN 120 WHEN 'U/S' THEN 130
        WHEN '100' THEN 10 WHEN '113' THEN 20 WHEN '138' THEN 30 WHEN '162' THEN 40 WHEN '189' THEN 50
        WHEN '216' THEN 60 WHEN '56' THEN 70 WHEN '64' THEN 80 WHEN '75' THEN 90 WHEN '88' THEN 100
        ELSE 1000 + MIN(Num_calibre) END AS sort_order,
      SUM(Poids) AS weight, SUM(Nb_fruit) AS fruit
    FROM dbo.Lotapportresultat WHERE Numero_lot = @runId
    GROUP BY Nom_calibre ORDER BY sort_order`,
  history: `SELECT TOP 20 L.Numero_lot AS run_id, L.Debut_calibrage AS date,
      A.Nom_adherent AS grower, A.Code_adherent AS puc, V.Nom_variete AS variety, P.Nom_parcelle AS orchard,
      L.Nb_palox AS bins, L.Poids_total_calibre AS weight,
      CONVERT(varchar(5), L.Debut_calibrage, 108) AS start,
      CONVERT(varchar(5), L.Fin_calibrage, 108) AS [end],
      CASE WHEN L.Fin_calibrage IS NULL THEN 'Running' ELSE 'Complete' END AS status
    FROM dbo.Lotapport L
    LEFT JOIN dbo.Parcelle P ON L.Code_parcelle = P.Code_parcelle
    LEFT JOIN dbo.Clone C ON P.Code_clone = C.Code_clone
    LEFT JOIN dbo.Variete V ON COALESCE(C.Code_variete, P.Code_clone) = V.Code_variete
    LEFT JOIN dbo.Espece E ON V.Code_espece = E.Code_espece
    LEFT JOIN dbo.Adherent A ON P.Code_adherent = A.Code_adherent
    WHERE L.Debut_calibrage IS NOT NULL
    ORDER BY L.Numero_lot DESC`,
}
// Funksie om die Greenline data van die API af te laai
async function loadGreenlineTelemetry() {
  const loadingIndicator = document.getElementById('networkStatus');
  if (loadingIndicator) loadingIndicator.innerText = "Besig om te laai...";

  try {
    // Verander hierdie URL as jou API op 'n ander poort of pad loop
    const response = await fetch('/api/production/greenline');
    
    if (!response.ok) {
      throw new Error(`Bediener het geantwoord met status: ${response.status}`);
    }

    const data = await response.json();
    console.log("Orphea Payload Ontvang:", data);

    // 1. Opdateer Algemene Lyn Status en Telemetrie
    document.getElementById('networkStatus').innerText = `Status: ${data.status || 'Onbekend'}`;
    
    // As die lyn Idle is en daar is geen aktiewe lot nie, hanteer dit genadiglik
    if (!data.current) {
      displayIdleState();
    } else {
      // 2. Map Aktiewe Lot Inligting (Current Run)
      const run = data.current;
      if (document.getElementById('summary-batch')) document.getElementById('summary-batch').innerText = run.lot || run.runId;
      if (document.getElementById('summary-bins')) document.getElementById('summary-bins').innerText = `${run.totalBins || 0} Paloxe`;
      if (document.getElementById('summary-weight')) document.getElementById('summary-weight').innerText = `${(run.totalWeight || 0).toLocaleString()} kg`;
      
      // Bereken of wys reject persentasies as jou data dit ondersteun
      if (document.getElementById('summary-rejects')) {
        document.getElementById('summary-rejects').innerText = run.comment ? `Nota: ${run.comment}` : 'Geen notas';
      }
    }

    // 3. Render die Geskiedenis Tabel (History Log Array)
    renderHistoryTable(data.history || []);

  } catch (error) {
    console.error("Frontend kon nie data verwerk nie:", error);
    const statusBadge = document.getElementById('networkStatus');
    if (statusBadge) {
      statusBadge.innerText = "Fout: Skakel na Orphea is af";
      statusBadge.style.borderColor = "var(--danger)";
      statusBadge.style.color = "var(--danger)";
    }
  }
}

// Hanteer die skerm as die lyn stil staan (Geen aktiewe sizer run nie)
function displayIdleState() {
  if (document.getElementById('summary-batch')) document.getElementById('summary-batch').innerText = "Geen Aktiewe Lot";
  if (document.getElementById('summary-bins')) document.getElementById('summary-bins').innerText = "0 Bins";
  if (document.getElementById('summary-weight')) document.getElementById('summary-weight').innerText = "0 kg";
}

// Bou die geskiedenis tabel dinamies op
function renderHistoryTable(historyArray) {
  const tbody = document.getElementById('data-table-body'); // Maak seker jou <tbody> het hierdie ID
  if (!tbody) return;

  tbody.innerHTML = '';

  if (historyArray.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--muted); padding: 15px;">Geen historiese sizer-lopies gevind nie.</td></tr>`;
    return;
  }

  historyArray.forEach(row => {
    const tr = document.createElement('tr');
    
    // Maak datums mooi leesbaar
    const runDate = row.date ? new Date(row.date).toLocaleDateString() : 'N/A';
    
    tr.innerHTML = `
      <td><strong>${row.runId}</strong></td>
      <td>${runDate}</td>
      <td>${row.grower || 'Onbekend'}</td>
      <td>${row.variety || 'N/A'}</td>
      <td>${row.bins || 0}</td>
      <td>${row.weight ? Number(row.weight).toLocaleString() : 0} kg</td>
      <td><span class="status-pill ${row.status === 'Running' ? 'warn' : 'ok'}">${row.status}</span></td>
    `;
    tbody.appendChild(tr);
  });
}



async function runQuery(line, text, runId) {
  const connection = orpheaConfig.lines[line]?.connection
  if (!connection) {
    throw Object.assign(new Error(`${LINE_NAMES[line]} is not configured. Set its ORPHEA_BLUELINE_* variables in .env.local.`), { status: 503 })
  }
  const pool = await getPool(connection)
  const request = pool.request()
  if (runId != null) request.input('runId', sql.Int, runId)
  return (await request.query(text)).recordset
}

const withPercent = rows => {
  const total = rows.reduce((sum, r) => sum + Number(r.weight || 0), 0) || 1
  return rows.map(r => ({
    ...r,
    weight: Number(r.weight || 0),
    fruit: Number(r.fruit || 0),
    percent: (Number(r.weight || 0) / total) * 100,
  }))
}

const bucket = rows => withPercent(rows).map(r => ({ label: String(r.label), weight: r.weight, percent: r.percent }))

async function buildCurrent(line, runId) {
  const rows = runId == null
    ? await runQuery(line, QUERIES.current)
    : await runQuery(line, QUERIES.run, runId)
  
  // 🎯 FIXED: Corrected target object extraction index constraint mapping profile
  const r = rows[0]
  if (!r) return null

  const [products, quality, colour, size] = await Promise.all([
    runQuery(line, QUERIES.product, r.run_id),
    runQuery(line, QUERIES.quality, r.run_id),
    runQuery(line, QUERIES.colour, r.run_id),
    runQuery(line, QUERIES.size, r.run_id),
  ])

  return {
    status: r.end_sizing ? 'Complete' : 'Running',
    current: {
      runId: String(r.run_id),
      lot: String(r.lot ?? r.run_id),
      grower: r.grower,
      puc: r.puc,
      variety: r.variety,
      commodity: r.commodity,
      orchard: r.orchard,
      pickingDate: r.picking_date,
      sizingDate: r.sizing_date,
      sizingLength: r.sizing_length,
      startSizing: r.start_sizing,
      endSizing: r.end_sizing,
      comment: r.comment,
      totalBins: r.total_bins,
      totalWeight: r.total_weight,
      totalFruit: r.total_fruit,
      products: withPercent(products).map(p => ({ productName: p.product_name, weight: p.weight, fruit: p.fruit, percent: p.percent })),
      quality: bucket(quality),
      colour: bucket(colour),
      size: bucket(size),
    },
  }
}

export async function handleProductionRequest(url, response, json) {
  const match = url.pathname.match(/^\/api\/production\/([a-z0-9]+)(?:\/run\/([^/]+))?$/i)
  if (!match) return false

  const line = ALIASES[match[1].toLowerCase()] ?? match[1].toLowerCase()
  if (!LINE_NAMES[line]) {
    json(response, 404, { error: 'Unknown line identifier profile mapping' })
    return true
  }

  try {
    if (match[2] !== undefined) {
      if (!/^\d+$/.test(match[2])) return json(response, 400, { error: 'Invalid run identification key format' }), true
      const built = await buildCurrent(line, Number(match[2]))
      if (!built) return json(response, 404, { error: 'Run not found inside active Orphea clusters' }), true
      json(response, 200, { current: built.current })
      return true
    }

    const [built, history] = await Promise.allSettled([
      buildCurrent(line),
      runQuery(line, QUERIES.history)
    ]);

    const currentRunData = built.status === 'fulfilled' ? built.value : null;
    const historyLogData = history.status === 'fulfilled' ? history.value : [];

    if (built.status === 'rejected' && history.status === 'rejected') {
      throw new Error(`Orphea database server connection timeout check: ${built.reason?.message}`);
    }

    json(response, 200, {
      lineName: LINE_NAMES[line],
      status: currentRunData ? currentRunData.status : 'Idle',
      lastUpdated: new Date().toISOString(),
      current: currentRunData ? currentRunData.current : null,
      history: historyLogData.map(h => ({
        runId: String(h.run_id), 
        date: h.date, 
        grower: h.grower,
        puc: h.puc,
        variety: h.variety,
        orchard: h.orchard, 
        bins: h.bins, 
        weight: h.weight, 
        start: h.start, 
        end: h.end, 
        status: h.status,
      })),
    });

  } catch (error) {
    console.error(`Production data-stream routing crash trace details over ${line}:`, error);
    json(response, error.status ?? 502, { error: error.message ?? 'Internal gateway server exception error context' });
  }
  return true
}

