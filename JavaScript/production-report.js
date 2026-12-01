const lineNames = {
  greenline: 'Greenline',
  blueline1: 'Blueline 1',
  blueline2: 'Blueline 2',
  groenlyn: 'Greenline',
}

const activeLine = document.body.dataset.line || 'greenline'
const app = document.getElementById('productionReportApp')
let activeReport = null
let selectedRunId = null
let selectedRunDetails = null
let reportFullView = false

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character])

const formatNumber = value => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })

function formatDate(value) {
  if (!value) return 'N/A'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleDateString()
}

function formatTime(value) {
  if (!value) return 'N/A'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function renderBreakdown(rows) {
  if (!rows?.length) return '<tr><td colspan="3">No data available</td></tr>'
  return rows.map(row => `
    <tr>
      <td>${escapeHtml(row.label)}</td>
      <td>${formatNumber(row.weight)}</td>
      <td>${Number(row.percent || 0).toFixed(1)}%</td>
    </tr>`).join('')
}

function renderSizeBars(rows) {
  if (!rows?.length) return '<p>No calibre data available</p>'
  const maximum = Math.max(...rows.map(row => Number(row.percent) || 0), 1)
  return rows.map(row => {
    const percent = Number(row.percent) || 0
    const height = Math.max(3, Math.round(210 * percent / maximum))
    return `
      <div class="size-bar-wrap" title="${escapeHtml(row.label)}: ${percent.toFixed(1)}%">
        <span class="bar-value">${percent.toFixed(1)}%</span>
        <div class="bar" style="height:${height}px"></div>
        <span class="bar-label">${escapeHtml(row.label)}</span>
      </div>`
  }).join('')
}

function renderProducts(rows) {
  if (!rows?.length) return '<tr><td colspan="4">No product data available</td></tr>'
  return rows.map(row => `
    <tr>
      <td>${escapeHtml(row.productName)}</td>
      <td>${formatNumber(row.weight)} kg</td>
      <td>${formatNumber(row.fruit)}</td>
      <td>${Number(row.percent || 0).toFixed(1)}%</td>
    </tr>`).join('')
}

function renderHistory(history) {
  if (!history.length) return '<tr><td colspan="8">No historical runs available</td></tr>'
  return history.map(row => `
    <tr class="history-row${String(row.runId) === selectedRunId ? ' selected' : ''}" data-run-id="${escapeHtml(row.runId)}" tabindex="0">
      <td>${escapeHtml(row.runId)}</td>
      <td>${formatDate(row.date)}</td>
      <td>${escapeHtml(row.grower || 'N/A')}</td>
      <td>${escapeHtml(row.puc || 'N/A')}</td>
      <td>${escapeHtml(row.variety || 'N/A')}</td>
      <td>${formatNumber(row.bins)}</td>
      <td>${formatNumber(row.weight)} kg</td>
      <td><span class="badge ${String(row.status).toLowerCase() === 'running' ? 'running' : 'complete'}">${escapeHtml(row.status || 'N/A')}</span> <button class="open-report-label" type="button" data-open-run="${escapeHtml(row.runId)}">Open</button></td>
    </tr>`).join('')
}

function renderReport() {
  const report = activeReport
  const history = report.history || []
  const selectedRun = history.find(run => String(run.runId) === selectedRunId)
  const current = selectedRunDetails || report.current || {}
  const isHistorical = Boolean(selectedRun)
  const status = isHistorical ? selectedRun.status : report.status
  const lineName = report.lineName || lineNames[activeLine] || activeLine

  app.innerHTML = `
    <main class="page-shell">
      <div class="topbar">
        <a href="index.html" class="back-link">Back to dashboard</a>
        <h1 class="line-title">${escapeHtml(lineName)} Production Report</h1>
        <div class="topbar-actions">
          ${isHistorical ? '<button type="button" class="print-button" data-action="live">Show Live Data</button>' : ''}
          <button type="button" class="print-button" data-action="toggle-view" aria-pressed="${reportFullView}">${reportFullView ? 'Exit full view' : 'Full view'}</button>
          <button type="button" class="print-button" data-action="print">Print / Save PDF</button>
        </div>
      </div>

      <section class="status-strip">
        <div class="status-card"><span>Data status</span><div class="status-pill${isHistorical ? ' historical' : ''}"><i class="status-dot"></i>${escapeHtml(status || 'Idle')}</div></div>
        <div class="status-card"><span>${isHistorical ? 'Selected run' : 'Current run'}</span><strong>${escapeHtml(current.runId || 'No active run')}</strong></div>
        <div class="status-card"><span>Total bins</span><strong>${formatNumber(current.totalBins)}</strong></div>
        <div class="status-card"><span>Total weight</span><strong>${formatNumber(current.totalWeight)} kg</strong></div>
        <div class="status-card"><span>Total fruit</span><strong>${formatNumber(current.totalFruit)}</strong></div>
      </section>

      <section class="report-frame${reportFullView ? ' full-view' : ''}">
        <div class="report-view-toolbar"><strong>${escapeHtml(lineName)} Production Report</strong><button type="button" class="print-button" data-action="toggle-view">Exit full view</button></div>
        <div class="report-paper">
          <header class="report-header">
            <div>
              <div class="brand-block">FRUIT REPORT</div>
              <div class="report-meta">
                <div><span>Sizing date</span><strong>${formatDate(current.sizingDate)}</strong></div>
                <div><span>Start time</span><strong>${formatTime(current.startSizing)}</strong></div>
                <div><span>End time</span><strong>${current.endSizing ? formatTime(current.endSizing) : (current.runId ? 'Running' : 'N/A')}</strong></div>
                <div><span>Picking date</span><strong>${formatDate(current.pickingDate)}</strong></div>
              </div>
            </div>
            <div class="grower-meta">
              <div><span>Lot</span><strong>${escapeHtml(current.lot || current.runId || 'N/A')}</strong></div>
              <div><span>Grower</span><strong>${escapeHtml(current.grower || 'N/A')}</strong></div>
              <div><span>PUC</span><strong>${escapeHtml(current.puc || 'N/A')}</strong></div>
              <div><span>Variety</span><strong>${escapeHtml(current.variety || 'N/A')}</strong></div>
              <div><span>Orchard</span><strong>${escapeHtml(current.orchard || 'N/A')}</strong></div>
              <div><span>Commodity</span><strong>${escapeHtml(current.commodity || 'N/A')}</strong></div>
            </div>
          </header>

          <div class="total-row">
            <div class="total-label">Total production</div>
            <div>${formatNumber(current.totalWeight)} kg</div>
            <div>${formatNumber(current.totalBins)} bins</div>
          </div>

          <div class="report-table-scroll"><table class="product-table">
            <thead><tr><th>Product</th><th>Weight</th><th>Fruit</th><th>Weight %</th></tr></thead>
            <tbody>${renderProducts(current.products)}</tbody>
          </table></div>

          <div class="report-grid">
            <section class="report-table-block">
              <h3>Quality distribution</h3>
              <div class="report-table-scroll"><table class="mini-table"><thead><tr><th>Quality</th><th>Weight</th><th>%</th></tr></thead><tbody>${renderBreakdown(current.quality)}</tbody></table></div>
            </section>
            <section class="report-table-block">
              <h3>Colour distribution</h3>
              <div class="report-table-scroll"><table class="mini-table"><thead><tr><th>Colour</th><th>Weight</th><th>%</th></tr></thead><tbody>${renderBreakdown(current.colour)}</tbody></table></div>
            </section>
          </div>

          <section class="size-chart-block">
            <h3>% Weight / Size</h3>
            <div class="size-chart">
              <div class="size-bars" style="grid-template-columns:repeat(${Math.max(current.size?.length || 0, 1)}, minmax(0, 1fr))">${renderSizeBars(current.size)}</div>
              <div class="chart-axis-title">Calibres</div>
            </div>
          </section>
        </div>
      </section>

      <section class="history-panel">
        <header class="history-header"><div><h2>Run history</h2><p>Open a run to view its full production report.</p></div></header>
        <div class="history-table-wrap">
          <table class="history-table">
            <thead><tr><th>Run ID</th><th>Date</th><th>Grower</th><th>PUC</th><th>Variety</th><th>Bins</th><th>Weight</th><th>Status</th></tr></thead>
            <tbody>${renderHistory(history)}</tbody>
          </table>
        </div>
      </section>
    </main>`

  app.querySelector('[data-action="print"]').addEventListener('click', () => window.print())
  app.querySelector('[data-action="live"]')?.addEventListener('click', resetToLive)
  app.querySelectorAll('[data-action="toggle-view"]').forEach(button => {
    button.addEventListener('click', toggleReportFullView)
  })
  app.querySelectorAll('[data-open-run]').forEach(button => button.addEventListener('click', () => openHistoricalRun(button.dataset.openRun)))
  app.querySelectorAll('.history-row').forEach(row => {
    row.addEventListener('click', event => {
      if (event.target.closest('button')) return
      openHistoricalRun(row.dataset.runId)
    })
    row.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        openHistoricalRun(row.dataset.runId)
      }
    })
  })
}

function toggleReportFullView() {
  reportFullView = !reportFullView
  const frame = app.querySelector('.report-frame')
  frame?.classList.toggle('full-view', reportFullView)
  document.body.classList.toggle('report-full-view-open', reportFullView)
  app.querySelectorAll('[data-action="toggle-view"]').forEach(button => {
    button.textContent = reportFullView ? 'Exit full view' : 'Full view'
    button.setAttribute('aria-pressed', String(reportFullView))
  })
}

async function openHistoricalRun(runId) {
  try {
    const response = await fetch(`/api/production/${activeLine}/run/${encodeURIComponent(runId)}`)
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || `Unable to open run ${runId}`)
    selectedRunId = String(runId)
    selectedRunDetails = data.current
    renderReport()
    document.querySelector('.report-frame')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  } catch (error) {
    console.error('Unable to open historical run:', error)
    window.alert(error.message)
  }
}

function resetToLive() {
  selectedRunId = null
  selectedRunDetails = null
  renderReport()
}

async function initProductionReport() {
  try {
    const response = await fetch(`/api/production/${activeLine}`, { cache: 'no-store' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Unable to load production report')
    activeReport = data
    renderReport()
  } catch (error) {
    console.error('Unable to load production report:', error)
    app.innerHTML = `<main class="page-shell"><a href="index.html" class="back-link">Back to dashboard</a><section class="report-frame"><div class="report-paper"><h1>${escapeHtml(lineNames[activeLine] || activeLine)} report unavailable</h1><p>${escapeHtml(error.message)}</p></div></section></main>`
  }
}

document.addEventListener('DOMContentLoaded', initProductionReport)
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && reportFullView) toggleReportFullView()
})
