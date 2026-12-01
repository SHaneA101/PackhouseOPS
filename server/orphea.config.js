import fs from 'node:fs'
import path from 'node:path'

// Load local settings before building the connection objects. `.env.local`
// takes priority for machine-specific credentials, followed by `.env` and
// finally the example defaults.
function loadLocalEnvironment() {
  const files = [path.resolve(process.cwd(), '.env.local'), path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '.env.example')]
  for (const file of files) {
    if (!fs.existsSync(file)) continue
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
      if (!match || process.env[match[1]] !== undefined) continue
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  }
}

loadLocalEnvironment()

// ---------------------------------------------------------------------------
// Orphea sizer polling configuration.
//
// Server-side only — the database credentials here are never exposed to the
// frontend bundle. Override any value via environment variables (see
// .env.example) so secrets stay out of source control in production.
// ---------------------------------------------------------------------------

export const orpheaConfig = {
  provider: 'mssql',
  pollSeconds: Number(process.env.ORPHEA_POLL_SECONDS ?? 60),
  connection: {
    server: process.env.ORPHEA_SERVER ?? '',
    database: process.env.ORPHEA_DATABASE ?? '',
    user: process.env.ORPHEA_USER ?? '',
    password: process.env.ORPHEA_PASSWORD ?? '',
    port: Number(process.env.ORPHEA_PORT ?? 1433),
    options: {
      encrypt: process.env.ORPHEA_ENCRYPT === 'true',
    },
  },
  lines: {
    groenlyn: {
      currentQuery: `SELECT TOP 1 L.Numero_bon_apport as run_id, L.Numero_lot as lot, A.Code_adherent as puc, A.Code_adherent AS puc, A.Nom_adherent AS grower, NULL as variety, L.Code_parcelle as orchard, L.Debut_calibrage as start_sizing, L.Fin_calibrage as end_sizing, ISNULL(SUM(LAR.Poids), 0) as total_weight, ISNULL(SUM(LAR.Nb_fruit), 0) as total_fruit, COUNT(DISTINCT PR.Numero_palox) as total_bins FROM dbo.Lotapport L LEFT JOIN dbo.Parcelle PAR ON PAR.Code_parcelle = L.Code_parcelle LEFT JOIN dbo.Adherent A ON A.Code_adherent = PAR.Code_adherent LEFT JOIN dbo.Lotapportresultat LAR ON LAR.Numero_lot = L.Numero_lot LEFT JOIN dbo.Paloxresultat PR ON PR.Numero_lot = L.Numero_lot WHERE L.Numero_lot = {{lotNumeric}} GROUP BY L.Numero_bon_apport, L.Numero_lot, A.Code_adherent, A.Nom_adherent, L.Code_parcelle, L.Debut_calibrage, L.Fin_calibrage ORDER BY L.Numero_lot DESC`,

      historyQuery: `SELECT TOP 20 L.Numero_lot as lot, L.Numero_bon_apport as run_id, L.Debut_calibrage as started, A.Code_adherent as puc, A.Code_adherent AS puc, A.Nom_adherent AS grower, NULL as variety, L.Code_parcelle as orchard, COUNT(DISTINCT PR.Numero_palox) as bins, ISNULL(SUM(LAR.Poids), 0) as weight FROM dbo.Lotapport L LEFT JOIN dbo.Parcelle PAR ON PAR.Code_parcelle = L.Code_parcelle LEFT JOIN dbo.Adherent A ON A.Code_adherent = PAR.Code_adherent LEFT JOIN dbo.Lotapportresultat LAR ON LAR.Numero_lot = L.Numero_lot LEFT JOIN dbo.Paloxresultat PR ON PR.Numero_lot = L.Numero_lot GROUP BY L.Numero_lot, L.Numero_bon_apport, L.Debut_calibrage, A.Code_adherent, A.Nom_adherent, L.Code_parcelle ORDER BY L.Numero_lot DESC`,

      sizeQuery: `WITH weights AS (SELECT LAR.Nom_calibre AS label, SUM(LAR.Poids) AS weight FROM dbo.Lotapportresultat LAR WHERE LAR.Numero_lot = {{lotNumeric}} GROUP BY LAR.Nom_calibre) SELECT label, weight, CASE WHEN (SELECT SUM(weight) FROM weights) = 0 THEN 0 ELSE 100.0 * weight / (SELECT SUM(weight) FROM weights) END AS [percent] FROM weights ORDER BY weight DESC;`,

      qualityQuery: `WITH q AS (SELECT LAR.Nom_qualite AS label, SUM(LAR.Poids) AS weight FROM dbo.Lotapportresultat LAR WHERE LAR.Numero_lot = {{lotNumeric}} GROUP BY LAR.Nom_qualite) SELECT label, weight, CASE WHEN (SELECT SUM(weight) FROM q) = 0 THEN 0 ELSE 100.0 * weight / (SELECT SUM(weight) FROM q) END AS [percent] FROM q ORDER BY weight DESC;`,

      colourQuery: `WITH c AS (SELECT LAR.Nom_couleur AS label, SUM(LAR.Poids) AS weight FROM dbo.Lotapportresultat LAR WHERE LAR.Numero_lot = {{lotNumeric}} GROUP BY LAR.Nom_couleur) SELECT label, weight, CASE WHEN (SELECT SUM(weight) FROM c) = 0 THEN 0 ELSE 100.0 * weight / (SELECT SUM(weight) FROM c) END AS [percent] FROM c ORDER BY weight DESC;`,

      varietyQuery: `SELECT TOP 1 vt.Nom_variete AS variete FROM dbo.Lotapportresultat LAR JOIN dbo.clone c ON c.Index_clone = LAR.Num_article JOIN dbo.variete vt ON vt.Code_variete = c.Code_variete WHERE LAR.Numero_lot = {{lotNumeric}} GROUP BY vt.Nom_variete ORDER BY SUM(LAR.Poids) DESC;`,

      // Cup fill (remplissage) is Orphea's live telemetry, logged every minute.
      // The overall fill % plus per-lane fill (RemplL1..L12) and key sizer
      // throughput metrics are captured in a single row.
      cupFillQuery: `SELECT TOP 1 horodatage, remplissage AS cup_fill, vitesse_calibreuse AS speed, poids_moyen AS avg_weight, diametre_moyen AS avg_diameter, production_instantanee AS instantaneous_production, RemplL1, RemplL2, RemplL3, RemplL4, RemplL5, RemplL6, RemplL7, RemplL8, RemplL9, RemplL10, RemplL11, RemplL12 FROM dbo.Logorphea ORDER BY horodatage DESC;`,

      // 24-hour cup fill trend (minute-by-minute telemetry).
      trendQuery: `SELECT horodatage, remplissage AS cup_fill, vitesse_calibreuse AS speed, production_instantanee AS instantaneous_production FROM dbo.Logorphea WHERE horodatage >= DATEADD(HOUR, -24, GETDATE()) ORDER BY horodatage ASC;`,

      summaryQuery: `SELECT TOP 1 L.Numero_bon_apport AS run_id, L.Numero_lot AS lot, A.Code_adherent AS puc, A.Nom_adherent AS grower, P.Nom_parcelle AS orchard, L.Nombre_total_calibre AS fruit, L.Nb_palox AS bins FROM dbo.Lotapport L LEFT JOIN dbo.Parcelle P ON L.Code_parcelle = P.Code_parcelle LEFT JOIN dbo.Adherent A ON P.Code_adherent = A.Code_adherent WHERE L.Debut_calibrage IS NOT NULL ORDER BY CASE WHEN L.Fin_calibrage IS NULL THEN 0 ELSE 1 END, L.Numero_lot DESC;`,
    },
  },
}

// Blueline has two independent Orphea sizers. They use the same schema/query
// shape as Greenline, but must point at separate MSSQL hosts or databases.
function lineConnection(prefix) {
  const base = orpheaConfig.connection
  const server = process.env[`${prefix}_SERVER`]
  const database = process.env[`${prefix}_DATABASE`]
  const user = process.env[`${prefix}_USER`]
  const password = process.env[`${prefix}_PASSWORD`]

  // Do not fall back to Greenline: that would make a Blueline selection show
  // the wrong telemetry under the correct-looking heading.
  if (!server || !database || !user || !password) return null

  return {
    ...base,
    server,
    database,
    user,
    password,
    port: Number(process.env[`${prefix}_PORT`] ?? base.port),
  }
}

// Public API line names use English names; the Orphea configuration keeps the
// original database naming for Greenline for backwards compatibility.
orpheaConfig.lines.greenline = { ...orpheaConfig.lines.groenlyn, connection: orpheaConfig.connection }
const greenline = orpheaConfig.lines.greenline
orpheaConfig.lines.blueline1 = { ...greenline, connection: lineConnection('ORPHEA_BLUELINE_1') }
orpheaConfig.lines.blueline2 = { ...greenline, connection: lineConnection('ORPHEA_BLUELINE_2') }
