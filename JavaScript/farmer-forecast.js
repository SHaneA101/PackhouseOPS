const forecastMarkup = `<section class="forecast-layout"><div class="card forecast-card"><h3>New Yield Forecast</h3><p class="forecast-intro">Submit a forecast for a commercial farm block. Saved forecasts are shared with the main operations dashboard.</p><form id="forecastForm"><div class="form-grid"><div class="field full"><label for="farmerName">Commercial farmer</label><input id="farmerName" required placeholder="e.g. Kleinrivier Farms"></div><div class="field"><label for="farmBlock">Farm block</label><input id="farmBlock" required placeholder="FB-12 — Orchard North Slope"></div><div class="field"><label for="commodity">Commodity</label><select id="commodity"><option>Soft Citrus</option><option>Hard Citrus</option><option>Stone Fruit</option></select></div><div class="field"><label for="cultivar">Cultivar</label><input id="cultivar" required placeholder="e.g. Nadorcott"></div><div class="field"><label for="tons">Estimated yield (tons)</label><input id="tons" type="number" min="0" step="0.1" required placeholder="12.5"></div><div class="field"><label for="crates">Estimated crates</label><input id="crates" type="number" min="0" step="1" required placeholder="750"></div><div class="field full"><label for="harvestWindow">Harvest window</label><input id="harvestWindow" required placeholder="15 May 2024 — 30 Jun 2024"></div><div class="field full"><label>Estimated size distribution</label><div class="range-row"><input id="smallSize" type="range" min="0" max="100" value="20"><input id="mediumSize" type="range" min="0" max="100" value="55"></div><div class="summary-note" id="sizeSummary">Small 20% · Medium 55% · Large 25%</div></div><div class="field"><label for="qualityNotes">Quality notes</label><textarea id="qualityNotes" placeholder="Even ripening, pest damage, wind blemishes..."></textarea></div><div class="field"><label for="brixColour">Brix / colour</label><input id="brixColour" placeholder="Brix: 13.2 · Colour: Good"></div></div><div class="form-actions"><button type="button" class="button secondary" id="draftForecast">Save as draft</button><button type="submit" class="button submit">✦ Submit forecast</button></div><div id="saveMessage" class="save-message" role="status"></div></form></div><aside class="card forecast-side"><div><h3>Forecast preview</h3><p class="forecast-intro">This information will be available to operations planning.</p><div class="forecast-preview"><h4 id="previewFarmer">New forecast</h4><div class="preview-line"><span>Block</span><strong id="previewBlock">—</strong></div><div class="preview-line"><span>Commodity</span><strong id="previewCommodity">Soft Citrus</strong></div><div class="preview-line"><span>Yield</span><strong id="previewYield">—</strong></div><div class="preview-line"><span>Harvest window</span><strong id="previewWindow">—</strong></div><div class="preview-line"><span>Status</span><strong id="previewStatus">Ready to submit</strong></div></div></div><p class="summary-note">Forecasts are stored in this browser for now and are shared with the main dashboard.</p></aside></section>`;

document.querySelector('header').insertAdjacentHTML('afterend', forecastMarkup);
const form = document.getElementById('forecastForm');
const fields = ['farmerName', 'farmBlock', 'commodity', 'cultivar', 'tons', 'crates', 'harvestWindow', 'qualityNotes', 'brixColour'];
const value = id => document.getElementById(id).value.trim();
function updatePreview() {
  document.getElementById('previewFarmer').textContent = value('farmerName') || 'New forecast';
  document.getElementById('previewBlock').textContent = value('farmBlock') || '—';
  document.getElementById('previewCommodity').textContent = value('commodity');
  document.getElementById('previewYield').textContent = value('tons') ? `${value('tons')} t · ${value('crates') || 0} crates` : '—';
  document.getElementById('previewWindow').textContent = value('harvestWindow') || '—';
}
function updateSizes() {
  const small = Number(document.getElementById('smallSize').value);
  const medium = Number(document.getElementById('mediumSize').value);
  document.getElementById('sizeSummary').textContent = `Small ${small}% · Medium ${medium}% · Large ${Math.max(0, 100 - small - medium)}%`;
}
function saveForecast(status) {
  const forecast = { farmer: value('farmerName'), block: value('farmBlock'), commodity: value('commodity'), cultivar: value('cultivar'), tons: Number(value('tons')), crates: Number(value('crates')), harvestWindow: value('harvestWindow'), qualityNotes: value('qualityNotes'), brixColour: value('brixColour'), status, submittedAt: new Date().toISOString() };
  const forecasts = JSON.parse(localStorage.getItem('farmerForecasts') || '[]');
  forecasts.unshift(forecast);
  localStorage.setItem('farmerForecasts', JSON.stringify(forecasts.slice(0, 100)));
  document.getElementById('previewStatus').textContent = status === 'Draft' ? 'Saved as draft' : 'Submitted';
  document.getElementById('saveMessage').textContent = status === 'Draft' ? 'Forecast saved as draft.' : 'Forecast submitted to the main dashboard.';
}
fields.forEach(id => document.getElementById(id).addEventListener('input', updatePreview));
document.getElementById('smallSize').addEventListener('input', updateSizes);
document.getElementById('mediumSize').addEventListener('input', updateSizes);
document.getElementById('draftForecast').addEventListener('click', () => { if (form.reportValidity()) saveForecast('Draft'); });
form.addEventListener('submit', event => { event.preventDefault(); if (form.reportValidity()) saveForecast('Submitted'); });
updatePreview();
const communicationLink = document.createElement('a');
communicationLink.className = 'nav-link';
communicationLink.href = 'reports.html';
communicationLink.innerHTML = '◌ <span>Communications</span>';
document.getElementById('sidebar').querySelector('.nav-link[href="history.html"]').before(communicationLink);
