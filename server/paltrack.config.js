function splitInstance(value) {
  const raw = String(value ?? '').trim()
  const parts = raw.split(/\\/).filter(Boolean)
  return { server: parts[0] ?? '', instanceName: parts[1] ?? '' }
}

export function getPaltrackConfig() {
  const parsed = splitInstance(process.env.PALTRACK_SERVER ?? '')
  const server = process.env.PALTRACK_HOST ?? parsed.server
  const instanceName = process.env.PALTRACK_INSTANCE ?? parsed.instanceName
  const user = process.env.PALTRACK_USER
  const password = process.env.PALTRACK_PASSWORD

  if (!server || !user || !password) return null

  return {
    server,
    database: process.env.PALTRACK_DATABASE ?? 'paltrack',
    user,
    password,
    ...(process.env.PALTRACK_PORT ? { port: Number(process.env.PALTRACK_PORT) } : {}),
    options: {
      encrypt: process.env.PALTRACK_ENCRYPT === 'true',
      trustServerCertificate: process.env.PALTRACK_TRUST_CERT !== 'false',
      ...(instanceName ? { instanceName } : {}),
    },
  }
}
