// ---------------------------------------------------------------------------
// MSSQL connection pool + safe query helpers for the Orphea database.
// ---------------------------------------------------------------------------

import sql from 'mssql'
import { orpheaConfig } from './orphea.config.js'

const poolPromises = new Map()

export function getPool(connection = orpheaConfig.connection) {
  const key = `${connection.server}|${connection.database}|${connection.user}|${connection.port ?? ''}|${connection.options?.instanceName ?? ''}`
  if (!poolPromises.has(key)) {
    const poolPromise = new sql.ConnectionPool(connection).connect().catch((err) => {
      poolPromises.delete(key)
      throw err
    })
    poolPromises.set(key, poolPromise)
  }
  return poolPromises.get(key)
}

/**
 * Run a query, replacing the {{lotNumeric}} placeholder with a safe numeric
 * parameter value. The lot is always coerced to a positive integer before
 * being injected, preventing SQL injection via the placeholder.
 */
export async function queryWithLot(sqlText, lotNumeric, pool = null) {
  const lot = Number(lotNumeric)
  if (!Number.isInteger(lot) || lot <= 0) {
    throw new Error(`Invalid lot number: ${lotNumeric}`)
  }
  const activePool = pool ?? (await getPool())
  // Replace the placeholder with a parameterized request for safety.
  const request = activePool.request()
  request.input('lotNumeric', sql.Int, lot)
  const safeSql = sqlText.replace(/{{lotNumeric}}/g, '@lotNumeric')
  const result = await request.query(safeSql)
  return result.recordset
}

export async function latestLot(pool = null) {
  const activePool = pool ?? (await getPool())
  const result = await activePool.request().query(
    'SELECT TOP 1 Numero_lot FROM dbo.Lotapport ORDER BY Numero_lot DESC'
  )
  return result.recordset.length ? result.recordset[0].Numero_lot : null
}

// ---------------------------------------------------------------------------
// Packhouse capture records (rejects, rework, checklists, packing, etc.).
//
// Stored in a dedicated table in the same Orphea DB so data persists across
// devices/browsers instead of being lost when the local cache is cleared.
// ---------------------------------------------------------------------------

const RECORDS_TABLE = 'dbo.PackhouseRecords'

let recordsTableReady = false

/** Create the PackhouseRecords table if it doesn't already exist. */
async function ensureRecordsTable() {
  if (recordsTableReady) return
  const pool = await getPool()
  await pool.request().query(`
    IF OBJECT_ID('${RECORDS_TABLE}', 'U') IS NULL
    BEGIN
      CREATE TABLE ${RECORDS_TABLE} (
        id BIGINT NOT NULL,
        record_type NVARCHAR(64) NOT NULL,
        payload NVARCHAR(MAX) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT PK_PackhouseRecords PRIMARY KEY (id)
      );
      CREATE INDEX IX_PackhouseRecords_type ON ${RECORDS_TABLE} (record_type, created_at DESC);
    END
  `)
  recordsTableReady = true
}

/** Insert (or replace) a single capture record. */
export async function insertRecord(recordType, payload) {
  await ensureRecordsTable()
  const pool = await getPool()
  const request = pool.request()
  request.input('id', sql.BigInt, Number(payload.id) || Date.now())
  request.input('type', sql.NVarChar(64), String(recordType))
  request.input('payload', sql.NVarChar(sql.MAX), JSON.stringify(payload))
  await request.query(`
    IF NOT EXISTS (SELECT 1 FROM ${RECORDS_TABLE} WHERE id = @id)
      INSERT INTO ${RECORDS_TABLE} (id, record_type, payload) VALUES (@id, @type, @payload)
    ELSE
      UPDATE ${RECORDS_TABLE} SET payload = @payload WHERE id = @id
  `)
  return payload
}

/** Fetch the most recent records for a given type (newest first). */
export async function selectRecords(recordType, limit = 200) {
  await ensureRecordsTable()
  const pool = await getPool()
  const request = pool.request()
  request.input('type', sql.NVarChar(64), String(recordType))
  request.input('limit', sql.Int, Number(limit) || 200)
  const result = await request.query(`
    SELECT TOP (@limit) id, payload, created_at
    FROM ${RECORDS_TABLE}
    WHERE record_type = @type
    ORDER BY created_at DESC
  `)
  return result.recordset.map((r) => {
    try {
      return { ...JSON.parse(r.payload), syncedAt: r.created_at }
    } catch {
      return { id: r.id, payload: r.payload, syncedAt: r.created_at }
    }
  })
}
