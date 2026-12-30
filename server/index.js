import http from 'node:http'
import { currentGuide } from './train-guide.js'
import { handleProductivity } from './productivity.js'
import { handleFruit } from './fruit-ai.js'
import { readFile, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import { getPool, queryWithLot } from './db.js'
import { orpheaConfig } from './orphea.config.js'
import { getPaltrackConfig } from './paltrack.config.js'
import { handleProductionRequest } from './production-report.js'
import {
  allowSummaryRequest,
  canViewProductivity,
  generatePerformanceSummary,
  reserveProductionSession,
  verifySummaryRequest,
} from './ai-summary.js'
import {
  allowQcExtractRequest,
  extractQcSheetFromImage,
} from './qc-image-extract.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '0.0.0.0'
const allowedLines = new Set(['greenline', 'blueline1', 'blueline2'])
const chatStorePath = join(root, 'server', 'chat-store.json')
const binsStorePath = join(root, 'server', 'bins-store.json')
const chatSubscribers = new Map()
const requestOrigins = new WeakMap()

function normalizeThreadName(value) {
  const thread = String(value ?? '').trim() || 'general'
  return thread.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'general'
}

function labelForThread(threadName) {
  return threadName
    .split('_')
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ') || 'General'
}

async function loadChatStore() {
  try {
    const raw = await readFile(chatStorePath, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    return { general: Array.isArray(parsed) ? parsed : [] }
  } catch {
    return { general: [] }
  }
}

async function saveChatStore(store) {
  await writeFile(chatStorePath, JSON.stringify(store, null, 2), 'utf8')
}

async function loadChatMessages(threadName = 'general') {
  const store = await loadChatStore()
  const key = normalizeThreadName(threadName)
  const messages = Array.isArray(store[key]) ? store[key] : []
  return { thread: key, messages: messages.slice(-100) }
}

async function saveChatMessages(threadName, messages) {
  const store = await loadChatStore()
  const key = normalizeThreadName(threadName)
  store[key] = Array.isArray(messages) ? messages.slice(-100) : []
  await saveChatStore(store)
  return { thread: key, messages: store[key] }
}

async function loadBinsStore() {
  try {
    const raw = await readFile(binsStorePath, 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

async function saveBinsStore(store) {
  await writeFile(binsStorePath, JSON.stringify(store, null, 2), 'utf8')
}

function notifyThreadSubscribers(threadName, payload) {
  const key = normalizeThreadName(threadName)
  const subscribers = chatSubscribers.get(key)
  if (!subscribers) return
  const text = `event: message\ndata: ${JSON.stringify({ thread: key, ...payload })}\n\n`
  for (const response of [...subscribers]) {
    try {
      response.write(text)
    } catch {
      subscribers.delete(response)
    }
  }
}

async function loadLocalEnv() {
  for (const envPath of [join(root, '.env.local'), join(root, '.env')]) {
    try {
      const contents = await readFile(envPath, 'utf8')
      for (const line of contents.split(/\r?\n/)) {
        const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
        if (!match) continue
        const value = match[2].replace(/^['"]|['"]$/g, '')
        if (match[1].startsWith('WHATSAPP_') || match[1] === 'FRONTEND_ORIGIN' || !process.env[match[1]]) process.env[match[1]] = value
      }
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn(`Unable to load ${envPath}:`, error.message)
    }
  }
}

function utilizationFromTrend(rows) {
  if (!rows.length) return null
  const productionSamples = rows.filter(row => Number(row.instantaneous_production) > 0 || Number(row.speed) > 0)
  return Math.round((productionSamples.length / rows.length) * 1000) / 10
}

function corsHeaders(origin = '') {
  const configuredOrigin = String(process.env.FRONTEND_ORIGIN ?? '').trim()
  const requestOrigin = String(origin ?? '').trim()
  const allowedOrigins = configuredOrigin
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
  const allowOrigin = configuredOrigin === '*'
    ? '*'
    : requestOrigin === 'null'
      ? 'null'
      : allowedOrigins.includes(requestOrigin)
        ? requestOrigin
        : configuredOrigin || '*'

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...corsHeaders(requestOrigins.get(response)),
  })
  response.end(JSON.stringify(body))
}

async function readJson(request, maxBytes = 12 * 1024 * 1024) {
  let body = ''
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes > maxBytes) {
      throw Object.assign(new Error('Request body exceeds maximum allowed size.'), { status: 413 })
    }
    body += chunk
  }
  try {
    return JSON.parse(body)
  } catch {
    throw Object.assign(new Error('Request body must be valid JSON'), { status: 400 })
  }
}


async function responseJson(response) {
  const raw = await response.text()
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function normalizePhoneNumber(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `27${digits.slice(1)}`
  if (digits.startsWith('27')) return digits
  return `27${digits}`
}

async function sendWhatsApp(message, recipient) {
  const twilioSid = process.env.TWILIO_ACCOUNT_SID
  const twilioToken = process.env.TWILIO_AUTH_TOKEN
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM || process.env.TWILIO_PHONE_NUMBER

  if (twilioSid && twilioToken && twilioFrom) {
    const to = `whatsapp:+${normalizePhoneNumber(recipient)}`
    const from = twilioFrom.startsWith('whatsapp:') ? twilioFrom : `whatsapp:${twilioFrom}`
    const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')

    const result = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        From: from,
        To: to,
        Body: message,
      }).toString(),
    })

    const data = await responseJson(result)
    if (!result.ok) {
      const twilioMessage = data?.message ?? data?.error?.message ?? 'Twilio rejected the message'
      throw Object.assign(new Error(twilioMessage), { status: result.status })
    }

    return data
  }

  const phoneId = process.env.WHATSAPP_PHONE_ID
  const token = process.env.WHATSAPP_TOKEN
  if (!phoneId || !token) {
    throw Object.assign(new Error('WhatsApp is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM or the legacy Meta values.'), { status: 503 })
  }

  const result = await fetch(`https://graph.facebook.com/v25.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: recipient,
      type: 'text',
      text: { body: message },
    }),
  })
  const data = await responseJson(result)
  if (!result.ok) {
    const message = result.status === 401
      ? 'WhatsApp authentication failed. WHATSAPP_PHONE_ID must be the Phone Number ID from Meta WhatsApp Manager, not the WhatsApp Business Account ID shown on the account overview.'
      : data.error?.message ?? 'WhatsApp rejected the message'
    throw Object.assign(new Error(message), { status: result.status })
  }
  return data
}

async function cupFill(lineName) {
  const line = orpheaConfig.lines[lineName]
  if (!line) throw Object.assign(new Error('Unknown line'), { status: 400 })
  if (!line.connection) {
    throw Object.assign(new Error(`${lineName} is not configured. Set its ORPHEA_BLUELINE_* connection variables.`), { status: 503 })
  }

  const pool = await getPool(line.connection)
  const [latestResult, trendResult, summaryResult] = await Promise.all([
    pool.request().query(line.cupFillQuery),
    pool.request().query(line.trendQuery),
    pool.request().query(line.summaryQuery),
  ])

  const summary = summaryResult.recordset[0] ?? null
  const [quality, size] = summary?.lot
    ? await Promise.all([
      line.qualityQuery ? queryWithLot(line.qualityQuery, summary.lot, pool) : [],
      line.sizeQuery ? queryWithLot(line.sizeQuery, summary.lot, pool) : [],
    ])
    : [[], []]

  return {
    line: lineName,
    pollSeconds: line.pollSeconds ?? orpheaConfig.pollSeconds,
    latest: latestResult.recordset[0] ?? null,
    summary,
    quality,
    size,
    trend: trendResult.recordset,
    utilization: utilizationFromTrend(trendResult.recordset),
    fetchedAt: new Date().toISOString(),
  }
}

async function lotHistory(lineName) {
  const line = orpheaConfig.lines[lineName]
  if (!line) throw Object.assign(new Error('Unknown line'), { status: 400 })
  if (!line.connection) throw Object.assign(new Error(`${lineName} is not configured.`), { status: 503 })
  const pool = await getPool(line.connection)
  const result = await pool.request().query(line.historyQuery)
  return { line: lineName, lots: result.recordset, fetchedAt: new Date().toISOString() }
}

function validDate(value, fallback) {
  const text = String(value ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : fallback
}

async function paltrackCartons(fromValue, toValue) {
  const config = getPaltrackConfig()
  if (!config) throw Object.assign(new Error('Paltrack is not configured. Set PALTRACK_USER and PALTRACK_PASSWORD.'), { status: 503 })
  const today = new Date().toISOString().slice(0, 10)
  const fallbackFrom = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  const from = validDate(fromValue, fallbackFrom)
  const to = validDate(toValue, today)
  const pool = await getPool(config)
  const result = await pool.request()
    .input('fromDate', from)
    .input('toDate', to)
    .query(`
      WITH carton_rows AS (
        SELECT
          CAST(COALESCE(PACK_DATE, SHIFT_DATE, INTAKE_DATE) AS date) AS packed_date,
          COALESCE(PACK, '') AS pack,
          COALESCE(MARK, '') AS mark,
          COALESCE(COMMODITY, '') AS commodity,
          COALESCE(GRADE, '') AS grade,
          COALESCE(CTN_QTY, 0) AS cartons,
          PALLET_ID
        FROM [dbo].[out_det]
        WHERE COALESCE(PACK_DATE, SHIFT_DATE, INTAKE_DATE) >= @fromDate
          AND COALESCE(PACK_DATE, SHIFT_DATE, INTAKE_DATE) < DATEADD(day, 1, @toDate)
      )
      SELECT packed_date, pack, mark, commodity, grade,
             SUM(cartons) AS cartons,
             COUNT(DISTINCT PALLET_ID) AS pallets
      FROM carton_rows
      GROUP BY packed_date, pack, mark, commodity, grade
      ORDER BY packed_date DESC, pack, mark, commodity, grade
    `)
  const rows = result.recordset
  return {
    source: 'paltrack',
    table: 'dbo.out_det',
    from,
    to,
    totalCartons: rows.reduce((sum, row) => sum + Number(row.cartons || 0), 0),
    totalPallets: rows.reduce((sum, row) => sum + Number(row.pallets || 0), 0),
    rows,
    fetchedAt: new Date().toISOString(),
  }
}

async function paltrackProductionRuns() {
  const config = getPaltrackConfig()
  if (!config) throw Object.assign(new Error('Paltrack is not configured. Set PALTRACK_USER and PALTRACK_PASSWORD.'), { status: 503 })

  const pool = await getPool(config)
  const result = await pool.request().query(`
    SELECT TOP 100
      H.RUN_NUMBER AS runNumber,
      H.SEASON AS season,
      CONVERT(char(10), H.START_DATE_TIME, 23) AS startDate,
      CONVERT(char(5), H.START_DATE_TIME, 108) AS startTime,
      CONVERT(char(5), H.END_DATE_TIME, 108) AS endTime,
      COALESCE(NULLIF(LTRIM(RTRIM(H.COMMODITY)), ''), '') AS commodity,
      COALESCE(NULLIF(LTRIM(RTRIM(H.PACKED_VARIETY)), ''), '') AS variety,
      COALESCE(NULLIF(LTRIM(RTRIM(H.TIPPED_GRADE)), ''), '') AS grade,
      COALESCE(NULLIF(LTRIM(RTRIM(H.PACK_LINE)), ''), '') AS packLine,
      COALESCE(H.BINS_TIPPED, 0) AS binsTipped,
      COALESCE(H.KGS_PACKED, 0) AS packedKg,
      CASE WHEN H.END_DATE_TIME IS NULL THEN 'active' ELSE 'complete' END AS status,
      COALESCE(C.actualCartons, 0) AS actualCartons,
      COALESCE(C.actualPallets, 0) AS actualPallets
    FROM dbo.pp_run_header H
    OUTER APPLY (
      SELECT
        SUM(COALESCE(O.CTN_QTY, 0)) AS actualCartons,
        COUNT(DISTINCT O.PALLET_ID) AS actualPallets
      FROM dbo.out_det O
      WHERE LTRIM(RTRIM(O.PRODUCTION_RUN)) = CONVERT(varchar(20), H.RUN_NUMBER)
        AND O.SEASON = H.SEASON
    ) C
    WHERE H.START_DATE_TIME >= DATEADD(day, -60, GETDATE())
    ORDER BY H.START_DATE_TIME DESC, H.RUN_NUMBER DESC
  `)

  return {
    source: 'paltrack',
    runTable: 'dbo.pp_run_header',
    outputTable: 'dbo.out_det',
    runs: result.recordset,
    fetchedAt: new Date().toISOString(),
  }
}

async function paltrackRunPackout(runValue, seasonValue) {
  const runText = String(runValue ?? '').trim()
  const season = String(seasonValue ?? '').trim()
  const runNumber = Number(runText)
  if (!/^\d+$/.test(runText) || !Number.isSafeInteger(runNumber) || runNumber < 1 || !/^[A-Za-z0-9_-]{1,8}$/.test(season)) {
    throw Object.assign(new Error('A valid run number and season are required.'), { status: 400 })
  }

  const config = getPaltrackConfig()
  if (!config) throw Object.assign(new Error('Paltrack is not configured. Set PALTRACK_USER and PALTRACK_PASSWORD.'), { status: 503 })
  const pool = await getPool(config)
  const headerResult = await pool.request()
    .input('runNumber', runNumber)
    .input('season', season)
    .query(`
      SELECT TOP 1
        H.RUN_NUMBER AS runNumber,
        RTRIM(H.SEASON) AS season,
        H.START_DATE_TIME AS startDateTime,
        H.END_DATE_TIME AS endDateTime,
        RTRIM(H.FARM) AS producerCode,
        P.producerName,
        RTRIM(H.PHC) AS packhouseCode,
        RTRIM(H.RUN_TYPE) AS runType,
        RTRIM(H.POOL) AS pool,
        RTRIM(H.COMMODITY) AS commodity,
        RTRIM(H.TIPPED_VARIETY) AS tippedVariety,
        RTRIM(H.PACKED_VARIETY) AS variety,
        RTRIM(H.TIPPED_GRADE) AS grade,
        COALESCE(H.BINS_TIPPED, 0) AS binsTipped,
        COALESCE(H.BINS_REBINNED, 0) AS binsRebinned,
        COALESCE(H.KGS_REBINNED, 0) AS kgsRebinned,
        COALESCE(H.KGTIPPED, 0) AS kgsTipped,
        COALESCE(H.KGS_PACKED, 0) AS packedKg,
        COALESCE(H.KGOFS, 0) AS offGradeKg,
        COALESCE(H.KGREJ, 0) AS rejectedKg,
        COALESCE(H.PACKOUT_VARIANCE, 0) AS packoutVariance
      FROM dbo.pp_run_header H
      OUTER APPLY (
        SELECT TOP 1 F.NAME AS producerName
        FROM dbo.in_det D
        INNER JOIN dbo.farm F ON F.FARM = D.FARM AND F.ORGZN = D.ORGZN
        WHERE LTRIM(RTRIM(D.PRODUCTION_RUN)) = CONVERT(varchar(20), H.RUN_NUMBER)
          AND D.SEASON = H.SEASON
        ORDER BY D.IN_DET_ID
      ) P
      WHERE H.RUN_NUMBER = @runNumber
        AND H.SEASON = @season
    `)

  const header = headerResult.recordset[0]
  if (!header) throw Object.assign(new Error('The selected Paltrack production run was not found.'), { status: 404 })

  const makeRequest = () => pool.request()
    .input('runNumber', runNumber)
    .input('season', season)
  const [binResult, packoutResult, sizeResult] = await Promise.all([
    makeRequest().query(`
      SELECT
        RTRIM(COALESCE(BIN_TYPE, '')) AS binType,
        RTRIM(COALESCE(GRADE, '')) AS grade,
        RTRIM(COALESCE(ORCHARD, '')) AS orchard,
        COUNT(*) AS quantity,
        SUM(COALESCE(OUT_WEIGHT, 0)) AS kilograms,
        CASE WHEN COUNT(*) = 0 THEN 0
          ELSE SUM(COALESCE(OUT_WEIGHT, 0)) / COUNT(*) END AS averageKg
      FROM dbo.pp_bin_register
      WHERE RUN_NUMBER = @runNumber
        AND SEASON = @season
      GROUP BY BIN_TYPE, GRADE, ORCHARD
      ORDER BY BIN_TYPE, GRADE, ORCHARD
    `),
    makeRequest().query(`
      SELECT
        RTRIM(COALESCE(VARIETY, '')) AS variety,
        RTRIM(COALESCE(GRADE, '')) AS grade,
        RTRIM(COALESCE(CHANNEL, '')) AS channel,
        RTRIM(COALESCE(PACK, '')) AS pack,
        RTRIM(COALESCE(MARK, '')) AS mark,
        RTRIM(COALESCE(TARG_MKT, '')) AS targetMarket,
        RTRIM(COALESCE(INV_CODE, '')) AS inventoryCode,
        RTRIM(COALESCE(SIZE_COUNT, '')) AS sizeCount,
        SUM(COALESCE(CTN_QTY, 0)) AS cartons,
        SUM(COALESCE(MASS, 0)) AS kilograms
      FROM dbo.in_det
      WHERE LTRIM(RTRIM(PRODUCTION_RUN)) = CONVERT(varchar(20), @runNumber)
        AND SEASON = @season
      GROUP BY VARIETY, GRADE, CHANNEL, PACK, MARK, TARG_MKT, INV_CODE, SIZE_COUNT
      ORDER BY VARIETY, GRADE, CHANNEL, PACK, MARK, TARG_MKT, INV_CODE, SIZE_COUNT
    `),
    makeRequest().query(`
      SELECT
        RTRIM(COALESCE(SIZE_COUNT, '')) AS sizeCount,
        SUM(COALESCE(CTN_QTY, 0)) AS cartons,
        SUM(COALESCE(MASS, 0)) AS kilograms
      FROM dbo.in_det
      WHERE LTRIM(RTRIM(PRODUCTION_RUN)) = CONVERT(varchar(20), @runNumber)
        AND SEASON = @season
      GROUP BY SIZE_COUNT
      ORDER BY SIZE_COUNT
    `),
  ])
  const bins = binResult.recordset
  const packout = packoutResult.recordset
  const totalTippedKg = bins.reduce((total, bin) => total + Number(bin.kilograms || 0), 0)
  const totalPackedKg = packout.reduce((total, row) => total + Number(row.kilograms || 0), 0)
  const totalCartons = packout.reduce((total, row) => total + Number(row.cartons || 0), 0)
  const gradeMap = new Map()
  for (const row of packout) {
    const grade = row.grade || '—'
    const gradeTotal = gradeMap.get(grade) ?? { grade, kilograms: 0 }
    gradeTotal.kilograms += Number(row.kilograms || 0)
    gradeMap.set(grade, gradeTotal)
  }

  return {
    source: 'paltrack',
    header,
    bins,
    packout,
    sizeDistribution: sizeResult.recordset,
    gradeSummary: [...gradeMap.values()].map(row => ({
      ...row,
      percentTipped: totalTippedKg > 0 ? (row.kilograms / totalTippedKg) * 100 : null,
    })),
    totals: {
      binQuantity: bins.reduce((total, bin) => total + Number(bin.quantity || 0), 0),
      tippedKg: totalTippedKg,
      cartons: totalCartons,
      packedKg: totalPackedKg,
      packoutPercent: totalTippedKg > 0 ? (totalPackedKg / totalTippedKg) * 100 : null,
    },
    fetchedAt: new Date().toISOString(),
  }
}

async function paltrackFarms() {
  const config = getPaltrackConfig()
  if (!config) throw Object.assign(new Error('Paltrack is not configured. Set PALTRACK_USER and PALTRACK_PASSWORD.'), { status: 503 })

  const pool = await getPool(config)
  const result = await pool.request().query(`
    SELECT
      CLIENT_CODE, FARM_CODE, LONG_DESC, MED_DESC, NAME, CONTACT_PERSON,
      POST_ADDRESS1, POST_ADDRESS2, POST_ADDRESS3, POST_POSTAL_CODE,
      PHYS_ADDRESS1, PHYS_ADDRESS2, PHYS_ADDRESS3, PHYS_POSTAL_CODE,
      VAT_NUMBER, BIN_HIRE_DAILY_RATES, ACTIVE, CONTACT_EMAIL,
      CONTACT_CELLULAR, CONTACT_PHONE, COOLROOM_RATE, HANDLING_FEE,
      FARM_CODE_ID, TRANS_DATE_TIME, TRANS_USER, POST_SAME_PHYSICAL,
      PH_MEMBER, ACCOUNT_NO, FAX, SHAREHOLDING, ACCOUNT_DESCRIPTION,
      ACTIVE_FOR_EXTERNAL_SYSTEMS, PICK_CODE, PALCLIENT, CURN_NUMBER
    FROM [dbo].[pp_farm]
    ORDER BY NAME ASC
  `)

  return {
    source: 'paltrack',
    table: 'dbo.pp_farm',
    farms: result.recordset,
    fetchedAt: new Date().toISOString(),
  }
}

async function paltrackPackers() {
  const config = getPaltrackConfig()
  if (!config) throw Object.assign(new Error('Paltrack is not configured. Set PALTRACK_USER and PALTRACK_PASSWORD.'), { status: 503 })

  const pool = await getPool(config)
  const result = await pool.request().query(`
    SELECT
      LTRIM(RTRIM(PACKER_ID)) AS packerId,
      LTRIM(RTRIM(PACKER_NAME)) AS packerName,
      LTRIM(RTRIM(EMPLOYEE_NUMBER)) AS employeeNumber,
      LTRIM(RTRIM(JOB_DESCRIPTION)) AS jobDescription,
      LTRIM(RTRIM(PACKER_GROUP)) AS packerGroup,
      LTRIM(RTRIM(PACK_TEAM)) AS packTeam,
      LTRIM(RTRIM(SHIFT)) AS shift
    FROM dbo.sw_packer_codes
    WHERE UPPER(LTRIM(RTRIM(ACTIVE))) = 'Y'
    ORDER BY PACKER_NAME, PACKER_ID
  `)

  return {
    source: 'paltrack',
    table: 'dbo.sw_packer_codes',
    packers: result.recordset,
    fetchedAt: new Date().toISOString(),
  }
}

async function paltrackBinStockOnHand() {
  const config = getPaltrackConfig()
  if (!config) throw Object.assign(new Error('Paltrack is not configured. Set PALTRACK_USER and PALTRACK_PASSWORD.'), { status: 503 })

  const pool = await getPool(config)
  const result = await pool.request().query(`
    SELECT
      COALESCE(NULLIF(LTRIM(RTRIM(COMMODITY)), ''), 'Unknown') AS commodity,
      COALESCE(NULLIF(LTRIM(RTRIM(FARM)), ''), '') AS farm,
      COALESCE(NULLIF(LTRIM(RTRIM(VARIETY)), ''), '') AS variety,
      grade_values.grade,
      COUNT(DISTINCT BINNUMBER) AS binCount
    FROM dbo.pp_bin_register
    CROSS APPLY (
      SELECT CASE
        WHEN UPPER(LTRIM(RTRIM(COALESCE(GRADE, '')))) IN ('OG', 'ORCHARD GRADE') THEN 'OG'
        ELSE UPPER(LTRIM(RTRIM(COALESCE(GRADE, ''))))
      END AS grade
    ) AS grade_values
    WHERE OUT_DATE_TIME IS NULL
      AND NULLIF(LTRIM(RTRIM(COMMODITY)), '') IS NOT NULL
    GROUP BY
      COALESCE(NULLIF(LTRIM(RTRIM(COMMODITY)), ''), 'Unknown'),
      COALESCE(NULLIF(LTRIM(RTRIM(FARM)), ''), ''),
      COALESCE(NULLIF(LTRIM(RTRIM(VARIETY)), ''), ''),
      grade_values.grade
    ORDER BY commodity, variety, grade
  `)
  const bins = result.recordset.map(row => ({
    commodity: row.commodity,
    farm: row.farm,
    variety: row.variety,
    grade: row.grade || '',
    binCount: Number(row.binCount),
  }))

  return {
    source: 'Paltrack dbo.pp_bin_register',
    totalFullBins: bins.reduce((total, row) => total + row.binCount, 0),
    bins,
    fetchedAt: new Date().toISOString(),
  }
}

function dateText(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function packerPerformance(reportDate = null) {
  const paltrack = getPaltrackConfig()
  if (!paltrack) throw Object.assign(new Error('Paltrack is not configured.'), { status: 503 })

  const today = new Date()
  let from
  let to
  if (reportDate != null) {
    const requestedDate = String(reportDate).trim()
    const parsedDate = new Date(`${requestedDate}T00:00:00`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ||
        Number.isNaN(parsedDate.getTime()) || dateText(parsedDate) !== requestedDate) {
      throw Object.assign(new Error('date must be a valid date in YYYY-MM-DD format.'), { status: 400 })
    }
    from = requestedDate
    to = requestedDate
  } else {
    to = dateText(today)
    const fromDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29)
    from = dateText(fromDate)
  }
  const paltrackPool = await getPool(paltrack)
  const packedResult = await paltrackPool.request()
    .input('fromDate', from)
    .input('toDate', to)
    .query(`
      SELECT
        CONVERT(char(10), CAST(T.TRANS_DATE_TIME AS date), 23) AS production_date,
        LTRIM(RTRIM(T.PACKER_ID)) AS packer_id,
        COALESCE(NULLIF(LTRIM(RTRIM(P.PACKER_NAME)), ''), LTRIM(RTRIM(T.PACKER_ID)), 'Unknown') AS packer_name,
        COUNT(DISTINCT NULLIF(LTRIM(RTRIM(T.CARTON_BARCODE)), '')) AS cartons,
        SUM(COALESCE(T.WEIGHT, 0)) AS packed_kg
      FROM dbo.sw_transactions T
      LEFT JOIN dbo.sw_packer_codes P
        ON LTRIM(RTRIM(P.PACKER_ID)) = LTRIM(RTRIM(T.PACKER_ID))
      WHERE T.TRANS_DATE_TIME >= @fromDate
        AND T.TRANS_DATE_TIME < DATEADD(day, 1, @toDate)
      GROUP BY CAST(T.TRANS_DATE_TIME AS date), T.PACKER_ID, P.PACKER_NAME
      ORDER BY production_date DESC, packer_name
    `)

  const orpheaLines = ['greenline', 'blueline1', 'blueline2']
  const orpheaResults = await Promise.allSettled(orpheaLines.map(async lineName => {
    const line = orpheaConfig.lines[lineName]
    if (!line?.connection) throw Object.assign(new Error(`${lineName} Orphea connection is not configured.`), { status: 503 })
    const pool = await getPool(line.connection)
    const result = await pool.request()
      .input('fromDate', from)
      .input('toDate', to)
      .query(`
        SELECT CONVERT(char(10), CAST(L.Debut_calibrage AS date), 23) AS production_date,
          SUM(COALESCE(L.Poids_total_calibre, 0)) AS orphea_kg
        FROM dbo.Lotapport L
        WHERE L.Debut_calibrage >= @fromDate
          AND L.Debut_calibrage < DATEADD(day, 1, @toDate)
        GROUP BY CAST(L.Debut_calibrage AS date)
      `)
    return result.recordset
  }))
  const orpheaUnavailableLines = []
  const orpheaByLine = {}

  const dailyByDate = new Map()
  const dayCursor = new Date(`${from}T00:00:00`)
  const finalDay = new Date(`${to}T00:00:00`)
  while (dayCursor <= finalDay) {
    const date = dateText(dayCursor)
    dailyByDate.set(date, { date, cartons: 0, packedKg: 0, orpheaKg: 0 })
    dayCursor.setDate(dayCursor.getDate() + 1)
  }

  const packersById = new Map()
  for (const row of packedResult.recordset) {
    const date = String(row.production_date).trim()
    const day = dailyByDate.get(date)
    if (!day) continue
    const packerId = String(row.packer_id || 'Unknown').trim()
    const packedKg = Number(row.packed_kg || 0)
    const cartons = Number(row.cartons || 0)
    day.cartons += cartons
    day.packedKg += packedKg
    const packer = packersById.get(packerId) ?? {
      packerId,
      packerName: String(row.packer_name || packerId),
      cartons: 0,
      packedKg: 0,
    }
    packer.cartons += cartons
    packer.packedKg += packedKg
    packersById.set(packerId, packer)
  }

  for (const [index, result] of orpheaResults.entries()) {
    if (result.status === 'rejected') {
      const lineName = orpheaLines[index]
      orpheaUnavailableLines.push(lineName)
      orpheaByLine[lineName] = { producedKg: null, available: false }
      console.error(`Orphea production query failed for ${lineName}:`, result.reason)
      continue
    }
    const producedKg = result.value.reduce((sum, row) => sum + Number(row.orphea_kg || 0), 0)
    orpheaByLine[orpheaLines[index]] = { producedKg, available: true }
    for (const row of result.value) {
      const day = dailyByDate.get(String(row.production_date).trim())
      if (day) day.orpheaKg += Number(row.orphea_kg || 0)
    }
  }

  const daily = [...dailyByDate.values()].map(day => ({
    ...day,
    efficiency: orpheaUnavailableLines.length || day.orpheaKg <= 0
      ? null
      : (day.packedKg / day.orpheaKg) * 100,
  })).reverse()
  const packers = [...packersById.values()].sort((a, b) => b.cartons - a.cartons)
  const totals = daily.reduce((result, day) => ({
    cartons: result.cartons + day.cartons,
    packedKg: result.packedKg + day.packedKg,
    orpheaKg: result.orpheaKg + (day.orpheaKg || 0),
  }), { cartons: 0, packedKg: 0, orpheaKg: 0 })

  return {
    source: 'Paltrack sw_transactions + Orphea Lotapport',
    from,
    to,
    totals: {
      ...totals,
      efficiency: orpheaUnavailableLines.length || totals.orpheaKg <= 0
        ? null
        : (totals.packedKg / totals.orpheaKg) * 100,
    },
    packers,
    daily,
    orpheaByLine,
    orpheaUnavailableLines,
    fetchedAt: new Date().toISOString(),
  }
}

async function utilization() {
  const result = {}
  await Promise.all([...allowedLines].map(async line => {
    try {
      const data = await cupFill(line)
      result[line] = { value: data.utilization, samples: data.trend.length, fetchedAt: data.fetchedAt }
    } catch (error) {
      result[line] = { value: null, error: error.message }
    }
  }))
  return result
}

async function requestHandler(request, response) {
  requestOrigins.set(response, request.headers.origin ?? '')
  const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`)

  if (request.method === 'OPTIONS') {
    response.writeHead(204, corsHeaders(request.headers.origin))
    response.end()
    return
  }

  if (url.pathname === '/assets/packhouse-guide.json' && request.method === 'GET') {
    try {
      return json(response, 200, currentGuide())
    } catch (error) {
      console.error('Guide refresh failed', error.message)
      // Fall through to the last packaged guide while files are being updated.
    }
  }

  if (url.pathname === '/api/packer-dashboard/productivity' && request.method === 'GET') {
    return handleProductivity(request, response, json, packerPerformance, canViewProductivity)
  }

  if (url.pathname.startsWith('/api/fruit-ai/')) {
    return handleFruit(request, response, url, json, corsHeaders(request.headers.origin))
  }

  if (url.pathname === '/health' && request.method === 'GET') {
    return json(response, 200, {
      ok: true,
      service: 'packhouse-operations',
      time: new Date().toISOString(),
    })
  }

  if (url.pathname === '/api/whatsapp/send' && request.method === 'POST') {
    try {
      const body = await readJson(request)
      const recipient = normalizePhoneNumber(body.recipient ?? '')
      const message = String(body.message ?? '').trim()
      if (!recipient || recipient.length < 10 || recipient.length > 15) return json(response, 400, { error: 'Enter a valid WhatsApp number with country code.' })
      if (!message || message.length > 4096) return json(response, 400, { error: 'Message must contain between 1 and 4096 characters.' })
      const result = await sendWhatsApp(message, recipient)
      return json(response, 200, { ok: true, recipient, messageId: result.messages?.[0]?.id ?? result.sid ?? null })
    } catch (error) {
      console.error('WhatsApp send failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to send WhatsApp message' })
    }
  }

  if (url.pathname === '/api/whatsapp/test' && request.method === 'POST') {
    try {
      const body = await readJson(request)
      const recipient = normalizePhoneNumber(body.recipient ?? '+27623579569')
      const message = String(body.message ?? 'Twilio test message from Packhouse Ops.').trim()
      if (!recipient || recipient.length < 10 || recipient.length > 15) return json(response, 400, { error: 'Enter a valid WhatsApp number with country code.' })
      if (!message || message.length > 4096) return json(response, 400, { error: 'Message must contain between 1 and 4096 characters.' })
      const result = await sendWhatsApp(message, recipient)
      return json(response, 200, {
        ok: true,
        recipient,
        messageId: result.messages?.[0]?.id ?? result.sid ?? null,
        message: 'Twilio test message sent successfully.'
      })
    } catch (error) {
      console.error('Twilio test send failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to send Twilio test message' })
    }
  }

  if (url.pathname === '/api/chat/threads' && request.method === 'GET') {
    const store = await loadChatStore()
    const threads = Object.entries(store)
      .map(([id, messages]) => ({
        id: normalizeThreadName(id),
        label: labelForThread(normalizeThreadName(id)),
        updatedAt: Array.isArray(messages) && messages.length ? messages[messages.length - 1].createdAt : null,
        messageCount: Array.isArray(messages) ? messages.length : 0,
      }))
      .sort((a, b) => new Date(b.updatedAt ?? 0) - new Date(a.updatedAt ?? 0))
    return json(response, 200, { threads })
  }

  if (url.pathname === '/api/chat/messages' && request.method === 'GET') {
    const threadName = url.searchParams.get('thread') ?? 'general'
    const result = await loadChatMessages(threadName)
    return json(response, 200, { thread: result.thread, messages: result.messages })
  }

  if (url.pathname === '/api/chat/stream' && request.method === 'GET') {
    const threadName = normalizeThreadName(url.searchParams.get('thread') ?? 'general')
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...corsHeaders(request.headers.origin),
    })

    response.write(`event: connected\ndata: ${JSON.stringify({ thread: threadName, connected: true })}\n\n`)
    const subscribers = chatSubscribers.get(threadName) ?? new Set()
    subscribers.add(response)
    chatSubscribers.set(threadName, subscribers)

    request.on('close', () => {
      const current = chatSubscribers.get(threadName)
      if (!current) return
      current.delete(response)
      if (!current.size) chatSubscribers.delete(threadName)
    })
    return
  }

  if (url.pathname === '/api/chat/send' && request.method === 'POST') {
    try {
      const body = await readJson(request)
      const threadName = normalizeThreadName(body.thread ?? body.farmer ?? 'general')
      const name = String(body.name ?? 'Packhouse Manager').trim() || 'Packhouse Manager'
      const role = String(body.role ?? 'Packhouse Manager').trim() || 'Packhouse Manager'
      const text = String(body.text ?? '').trim()

      if (!text) return json(response, 400, { error: 'Message text is required.' })

      const current = await loadChatMessages(threadName)
      const message = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        name,
        role,
        text,
        createdAt: new Date().toISOString(),
      }

      const updated = [...current.messages, message].slice(-100)
      await saveChatMessages(threadName, updated)
      notifyThreadSubscribers(threadName, { message })
      return json(response, 200, { ok: true, thread: threadName, message })
    } catch (error) {
      console.error('Chat send failed:', error)
      return json(response, error.status ?? 500, { error: error.message ?? 'Unable to store message' })
    }
  }

  if (url.pathname === '/api/bins' && request.method === 'GET') {
    const date = url.searchParams.get('date') ?? new Date().toISOString().slice(0, 10)
    const store = await loadBinsStore()
    return json(response, 200, { date, bins: store[date] ?? {} })
  }

  if (url.pathname === '/api/bins' && request.method === 'POST') {
    try {
      const body = await readJson(request)
      const date = String(body.date ?? '').trim()
      const hour = String(body.hour ?? '').trim()
      const value = Number(body.value)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(hour) || !Number.isFinite(value) || value < 0) {
        return json(response, 400, { error: 'Valid date, hour, and non-negative bin value are required.' })
      }
      const store = await loadBinsStore()
      store[date] = { ...(store[date] ?? {}), [hour]: Math.floor(value) }
      await saveBinsStore(store)
      return json(response, 200, { ok: true, date, bins: store[date] })
    } catch (error) {
      return json(response, 500, { error: error.message ?? 'Unable to save bins' })
    }
  }

  if (url.pathname === '/api/bins' && request.method === 'DELETE') {
    const date = url.searchParams.get('date') ?? new Date().toISOString().slice(0, 10)
    const store = await loadBinsStore()
    delete store[date]
    await saveBinsStore(store)
    return json(response, 200, { ok: true, date, bins: {} })
  }

  if (url.pathname === '/api/cupfill') {
    const line = url.searchParams.get('line') ?? 'greenline'
    if (!allowedLines.has(line)) return json(response, 400, { error: 'line must be greenline, blueline1, or blueline2' })
    try {
      return json(response, 200, await cupFill(line))
    } catch (error) {
      console.error(`Cup-fill request failed for ${line}:`, error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read Orphea data' })
    }
  }

  if (url.pathname === '/api/orphea/history') {
    const line = url.searchParams.get('line') ?? 'greenline'
    if (!allowedLines.has(line)) return json(response, 400, { error: 'line must be greenline, blueline1, or blueline2' })
    try {
      return json(response, 200, await lotHistory(line))
    } catch (error) {
      console.error(`Orphea history request failed for ${line}:`, error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read lot history' })
    }
  }

  if (url.pathname === '/api/paltrack/cartons') {
    try {
      return json(response, 200, await paltrackCartons(url.searchParams.get('from'), url.searchParams.get('to')))
    } catch (error) {
      console.error('Paltrack cartons request failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read Paltrack cartons' })
    }
  }

  if (url.pathname === '/api/paltrack/production-runs') {
    try {
      return json(response, 200, await paltrackProductionRuns())
    } catch (error) {
      console.error('Paltrack production-runs request failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read Paltrack production runs' })
    }
  }

  if (url.pathname === '/api/paltrack/production-run-packout') {
    try {
      return json(response, 200, await paltrackRunPackout(
        url.searchParams.get('run'),
        url.searchParams.get('season'),
      ))
    } catch (error) {
      console.error('Paltrack production-run packout request failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read Paltrack production-run packout' })
    }
  }

  if (url.pathname === '/api/paltrack/farms') {
    try {
      return json(response, 200, await paltrackFarms())
    } catch (error) {
      console.error('Paltrack farms request failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read Paltrack farms' })
    }
  }

  if (url.pathname === '/api/paltrack/packers') {
    try {
      return json(response, 200, await paltrackPackers())
    } catch (error) {
      console.error('Paltrack packers request failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read Paltrack packers' })
    }
  }

  if (url.pathname === '/api/paltrack/bins/stock-on-hand') {
    try {
      return json(response, 200, await paltrackBinStockOnHand())
    } catch (error) {
      console.error('Paltrack bin stock-on-hand request failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read Paltrack bin stock on hand' })
    }
  }

  if (url.pathname === '/api/packer-dashboard/performance') {
    try {
      return json(response, 200, await packerPerformance(url.searchParams.get('date')))
    } catch (error) {
      console.error('Packer performance request failed:', error)
      return json(response, error.status ?? 502, { error: error.message ?? 'Unable to read packer performance' })
    }
  }

  if (url.pathname === '/api/packer-dashboard/summary' && request.method === 'POST') {
    if (!allowSummaryRequest(request)) {
      return json(response, 429, { error: 'Too many summary requests. Please try again in a minute.' })
    }
    let authenticated
    try {
      authenticated = await verifySummaryRequest(request)
    } catch (error) {
      console.error('AI summary session verification failed:', error)
      return json(response, 503, { error: 'Could not verify your sign-in. Please try again.' })
    }
    if (!authenticated) {
      return json(response, 401, { error: 'Sign in to generate an AI production summary.' })
    }
    let performance
    try {
      performance = await packerPerformance()
    } catch (error) {
      console.error('Loading production data for AI summary failed:', error)
      return json(response, 502, {
        error: 'Could not load recent production totals for the AI summary. Check server logs for production-data errors.',
      })
    }
    const releaseProductionSession = reserveProductionSession()
    if (!releaseProductionSession) {
      return json(response, 409, {
        error: 'A production summary is already running. Please wait for it to finish and try again.',
      })
    }
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    response.flushHeaders()
    try {
      await generatePerformanceSummary(performance, (text, options) => {
        const type = options?.replace ? 'replace' : 'chunk'
        response.write(`data: ${JSON.stringify({ type, text })}\n\n`)
      })
      response.write(`data: ${JSON.stringify({ type: 'done', from: performance.from, to: performance.to })}\n\n`)
      response.end()
    } catch (error) {
      console.error('AI production summary failed:', error)
      if (!response.destroyed && !response.writableEnded) {
        response.write(`data: ${JSON.stringify({
          type: 'error',
          error: 'Could not generate the AI summary. Check server logs for OpenAI API configuration or access details.',
        })}\n\n`)
        response.end()
      }
    } finally {
      releaseProductionSession()
    }
    return
  }

  if (url.pathname === '/api/qc/extract-image' && request.method === 'POST') {
    if (!allowQcExtractRequest(request)) {
      return json(response, 429, { error: 'Too many QC image requests. Please wait a minute and try again.' })
    }
    let authenticated
    try {
      authenticated = await verifySummaryRequest(request)
    } catch (error) {
      console.error('QC image extraction session verification failed:', error)
      return json(response, 503, { error: 'Could not verify your sign-in. Please try again.' })
    }
    if (!authenticated) {
      return json(response, 401, { error: 'Sign in to extract QC sheet images.' })
    }
    try {
      const body = await readJson(request, 12 * 1024 * 1024)
      const result = await extractQcSheetFromImage(body?.imageDataUrl, body?.fileName)
      return json(response, 200, result)
    } catch (error) {
      console.error('QC image extraction failed:', error)
      return json(response, error.status ?? 502, {
        error: error.message ?? 'Could not extract QC report data from the uploaded image.',
      })
    }
  }

  if (url.pathname === '/api/utilization') {
    try {
      return json(response, 200, { lines: await utilization(), fetchedAt: new Date().toISOString() })
    } catch (error) {
      return json(response, 502, { error: error.message ?? 'Unable to calculate line utilization' })
    }
  }
    if (url.pathname.startsWith('/api/production/')) {
    if (await handleProductionRequest(url, response, json)) return
  }

  if (/^\/[^/]+\.html$/i.test(url.pathname)) {
    const legacyPage = url.pathname.slice(1)
    try {
      await readFile(join(root, 'Pages', legacyPage))
      response.writeHead(302, { Location: `/Pages/${legacyPage}${url.search}` })
      response.end()
      return
    } catch {
      // Continue with the normal static-file lookup for non-page URLs.
    }
  }

  const requested = url.pathname === '/' ? '/Pages/index.html' : url.pathname
  const filePath = normalize(join(root, requested))
  if (/(^|[\\/])\.env(?:[.:]|$)/i.test(filePath)) return json(response, 404, { error: 'Not found' })
  if (/(^|[\\/])fruit-ai[\\/](backend|frontend)[\\/]/i.test(filePath)) return json(response, 404, { error: 'Not found' })
  if (!filePath.startsWith(root)) return json(response, 403, { error: 'Forbidden' })
  try {
    let content = await readFile(filePath)
    const isHtml = extname(filePath).toLowerCase() === '.html'
    const isAuthPage = ['/Pages/login.html', '/Pages/register.html'].includes(url.pathname.toLowerCase())
    if (isHtml) {
      let html = content.toString('utf8')
      if (!html.includes('/JavaScript/app-loading.js')) {
        html = html.replace(/<head(\s[^>]*)?>/i, '$&\n<script src="/JavaScript/app-loading.js"></script>')
      }
      const designAssets = [
        html.includes('/CSS/app-design.css') ? '' : '<link rel="stylesheet" href="/CSS/app-design.css">',
        html.includes('/JavaScript/app-design.js') ? '' : '<script src="/JavaScript/app-design.js" defer></script>',
      ].filter(Boolean).join('\n')
      if (designAssets && !filePath.endsWith("fruit-intelligence.html")) html = html.replace(/<\/head>/i, `${designAssets}\n</head>`)
      if (!isAuthPage) {
        html = html.replace(/<head(\s[^>]*)?>/i, '$&\n<script src="/JavaScript/app-access.js"></script>')
      }
      content = Buffer.from(html, 'utf8')
    }
    const types = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
    }
    response.writeHead(200, {
      'Content-Type': types[extname(filePath)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    })
    response.end(content)
  } catch {
    json(response, 404, { error: 'Not found' })
  }
}
await loadLocalEnv()
const server = http.createServer(requestHandler)
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. The Packhouse dashboard may already be running at http://localhost:${port}`)
    process.exitCode = 1
    return
  }
  throw error
})
server.listen(port, host, () => {
  console.log(`Packhouse dashboard listening on http://localhost:${port}`)
  if (host === '0.0.0.0' || host === '::') {
    const addresses = Object.values(os.networkInterfaces())
      .flat()
      .filter(address => address && address.family === 'IPv4' && !address.internal)
      .map(address => `http://${address.address}:${port}`)
    addresses.forEach(address => console.log(`Network access: ${address}`))
  } else {
    console.log(`Server host: ${host}`)
  }
})
