// Fit the baseline from scratch on each read so corrections replace old observations.
function median(values) {
  const sorted = [...values].sort((a,b)=>a-b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle-1] + sorted[middle]) / 2
}

function compare(value, previous) {
  if (previous.length < 5) return {value}
  const typical = median(previous)
  const deviation = median(previous.map(n=>Math.abs(n-typical)))
  const change = typical > 0 ? 100 * (value - typical) / typical : null
  // A modified z-score needs nonzero spread. Do not flag constant samples.
  const unusual = deviation > 0 && Math.abs(value - typical) > 3.5 * deviation / 0.67449
  return {value, typical, change, unusual}
}

export function productivity({daily, from, to, fetchedAt, orpheaUnavailableLines = []}) {
  if (!Array.isArray(daily) || !from || !to) throw Error('Invalid performance period')
  const days = daily.filter(day=>day.date>=from && day.date<to)
    .sort((a,b)=>a.date.localeCompare(b.date))
  const valid = n => Number.isFinite(n) && n >= 0
  const active = days.filter(day=>valid(day.cartons) && valid(day.packedKg) &&
    (day.cartons > 0 || day.packedKg > 0))
  const latest = active.at(-1)
  const history = active.slice(0,-1)
  const result = {
    from, today:to, fetchedAt, date:latest?.date ?? null, samples:history.length,
    skipped:days.length-active.length, unavailable:orpheaUnavailableLines,
    trend:active.slice(-7).map(({date,cartons})=>({date,cartons}))
  }
  if (!latest) return result
  result.cartons = compare(latest.cartons, history.map(day=>day.cartons))
  result.weight = compare(latest.packedKg, history.map(day=>day.packedKg))
  if (latest.cartons && latest.packedKg) {
    result.kgPerCarton = compare(latest.packedKg/latest.cartons,
      history.filter(day=>day.cartons && day.packedKg).map(day=>day.packedKg/day.cartons))
  }
  if (!orpheaUnavailableLines.length && valid(latest.orpheaKg) && latest.orpheaKg > 0) {
    result.ratio = compare(100*latest.packedKg/latest.orpheaKg,
      history.filter(day=>valid(day.orpheaKg) && day.orpheaKg>0).map(day=>100*day.packedKg/day.orpheaKg))
  }
  return result
}
