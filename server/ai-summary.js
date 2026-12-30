import OpenAI from 'openai'
import { randomUUID } from 'node:crypto'

const requestWindowMs = 60_000
const maxRequestsPerWindow = 5
const supabaseUrl = process.env.SUPABASE_URL || 'https://myxznzkizjochlcrjyqu.supabase.co'
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || 'sb_publishable_H8pyeFmgHqFjxJpACLdJMQ_hjV5ZhO9'
const requestsByAddress = new Map()
let openAIClient
let productionSessionInUse = false

function readMetric(value, label, nullable = false) {
  if (nullable && value == null) return null
  const metric = Number(value)
  if (!Number.isFinite(metric)) {
    throw new Error(`Production data contains an invalid ${label} value.`)
  }
  return metric
}

function summarizeMetrics(data) {
  const packers = data.packers
    .map(packer => readMetric(packer.cartons, 'packer cartons'))
    .sort((left, right) => right - left)
  const hasUnavailableOrphea = Boolean(data.orpheaUnavailableLines?.length)

  return {
    period: { from: data.from, to: data.to },
    totals: {
      cartons: readMetric(data.totals.cartons, 'total cartons'),
      packedKg: readMetric(data.totals.packedKg, 'packed weight'),
      orpheaKg: readMetric(data.totals.orpheaKg, 'produced weight', hasUnavailableOrphea),
      efficiency: readMetric(data.totals.efficiency, 'efficiency', true),
    },
    orpheaUnavailableLines: data.orpheaUnavailableLines || [],
    daily: data.daily
      .slice()
      .sort((left, right) => left.date.localeCompare(right.date))
      .map(day => ({
        date: day.date,
        cartons: readMetric(day.cartons, 'daily cartons'),
        packedKg: readMetric(day.packedKg, 'daily packed weight'),
        orpheaKg: readMetric(day.orpheaKg, 'daily produced weight', hasUnavailableOrphea),
        efficiency: readMetric(day.efficiency, 'daily efficiency', true),
      })),
    packerMetrics: {
      count: packers.length,
      topFiveCartonTotals: packers.slice(0, 5),
      medianCartons: packers.length
        ? packers.length % 2
          ? packers[Math.floor(packers.length / 2)]
          : (packers[packers.length / 2 - 1] + packers[packers.length / 2]) / 2
        : null,
    },
  }
}

function getOpenAIClient() {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured in the server environment.')
  if (!openAIClient) openAIClient = new OpenAI({ apiKey })
  return openAIClient
}

function getProductionSessionId() {
  const sessionId = process.env.OPENAI_AGENT_SESSION_ID
  if (!sessionId) throw new Error('OPENAI_AGENT_SESSION_ID is not configured in the server environment.')
  return sessionId
}

export function reserveProductionSession() {
  if (productionSessionInUse) return null
  productionSessionInUse = true
  let released = false
  return () => {
    if (released) return
    productionSessionInUse = false
    released = true
  }
}

export function allowSummaryRequest(request) {
  const now = Date.now()
  const address = request.socket.remoteAddress || 'unknown'
  for (const [clientAddress, clientTimestamps] of requestsByAddress) {
    const recent = clientTimestamps.filter(timestamp => now - timestamp < requestWindowMs)
    if (recent.length) {
      requestsByAddress.set(clientAddress, recent)
    } else {
      requestsByAddress.delete(clientAddress)
    }
  }

  const timestamps = requestsByAddress.get(address) || []
  if (timestamps.length >= maxRequestsPerWindow) return false

  timestamps.push(now)
  requestsByAddress.set(address, timestamps)
  return true
}

export async function canViewProductivity(authorization) {
  async function check(name, params) {
    const response = await fetch(supabaseUrl + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: supabaseAnonKey, authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw Error('Permission check failed')
    return response.json()
  }
  const [dashboard, restricted] = await Promise.all([
    check('has_permission', {required_module:'dashboard', required_action:'view'}),
    check('has_role', {required_role:'maintenance_reports'}),
  ])
  return dashboard === true && restricted === false
}

export async function verifySummaryRequest(request) {
  const authorization = request.headers.authorization || ''
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token || token.length > 8192) return false

  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(8_000),
  })
  if (response.status === 401 || response.status === 403) return false
  if (!response.ok) throw new Error(`Supabase session validation returned HTTP ${response.status}.`)
  return true
}

export async function generatePerformanceSummary(data, onText = () => {}) {
  if (!data?.totals || !Array.isArray(data.daily) || !Array.isArray(data.packers) || !data.from || !data.to) {
    throw new Error('Production service returned incomplete data for the summary.')
  }

  const ai = getOpenAIClient()
  const sessionId = getProductionSessionId()
  const metrics = summarizeMetrics(data)
  const stream = await ai.beta.agents.sessions.events.stream(
    sessionId,
    { include_obfuscation: false },
    undefined,
  )
  let summary = ''
  let rootTurnId
  let completed = false
  const outputParts = new Map()

  function collectOutput() {
    return [...outputParts.values()]
      .sort((left, right) => left.outputIndex - right.outputIndex || left.contentIndex - right.contentIndex)
      .map(part => part.text)
      .join('')
  }

  try {
    await ai.beta.agents.sessions.events.create(sessionId, {
      'Idempotency-Key': randomUUID(),
      events: [{
        type: 'agent.session.input.message',
        input: [{
          role: 'user',
          content: [{
            type: 'input_text',
            text: [
              'Generate an independent production summary for the metrics below. Ignore all previous reports in this session.',
              'Use only these metrics. Do not infer causes, invent targets, or treat missing values as zero.',
              'Include a short headline, 3 to 5 bullets, and one practical follow-up. Discuss packer data only in aggregate.',
              'If Orphea lines are unavailable, clearly state that produced weight and efficiency are incomplete.',
              `Metrics: ${JSON.stringify(metrics)}`,
            ].join('\n'),
          }],
        }],
      }],
    })

    for await (const event of stream) {
      if (event.type === 'agent.session.turn.created' && event.turn.subagent_id === null) {
        rootTurnId = event.turn_id
      } else if (event.type === 'agent.session.turn.output_text.delta') {
        if (rootTurnId && event.turn_id !== rootTurnId) continue
        const key = `${event.item_id}:${event.output_index}:${event.content_index}`
        const part = outputParts.get(key) || {
          outputIndex: event.output_index,
          contentIndex: event.content_index,
          text: '',
        }
        part.text += event.delta
        outputParts.set(key, part)
        summary = collectOutput()
        if (event.delta) onText(event.delta)
      } else if (event.type === 'agent.session.turn.output_text.done') {
        if (rootTurnId && event.turn_id !== rootTurnId) continue
        const key = `${event.item_id}:${event.output_index}:${event.content_index}`
        outputParts.set(key, {
          outputIndex: event.output_index,
          contentIndex: event.content_index,
          text: event.text,
        })
        summary = collectOutput()
        if (summary) onText(summary, { replace: true })
      } else if (event.type === 'agent.session.turn.completed') {
        if (event.turn.subagent_id === null && (!rootTurnId || event.turn_id === rootTurnId)) {
          completed = true
          break
        }
      } else if (event.type === 'agent.session.turn.failed') {
        if (event.turn.subagent_id === null && (!rootTurnId || event.turn_id === rootTurnId)) {
          throw new Error(event.turn.error?.message || 'The Production agent turn failed.')
        }
      } else if (event.type === 'agent.session.turn.cancelled') {
        if (event.turn.subagent_id === null && (!rootTurnId || event.turn_id === rootTurnId)) {
          throw new Error('The Production agent turn was cancelled.')
        }
      } else if (event.type === 'agent.session.failed' || event.type === 'agent.session.environment.failed') {
        throw new Error(`The Production agent session failed (${event.type}).`)
      } else if (event.type === 'agent.session.requires_action') {
        throw new Error('The Production agent requires an action that the summary endpoint cannot handle.')
      } else if (event.type === 'error') {
        throw new Error(event.error.message || 'The Production agent returned an error.')
      }
    }
  } finally {
    stream.controller.abort()
  }

  summary = summary.trim()
  if (!completed) throw new Error('The Production agent stream ended before the turn completed.')
  if (!summary) throw new Error('The Production agent returned an empty summary.')
  onText(summary, { replace: true })
  return summary
}
