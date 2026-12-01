function renderLatestForecast() {
  const forecasts = JSON.parse(localStorage.getItem('farmerForecasts') || '[]');
  const latest = forecasts[0];
  let card = document.getElementById('latestForecastCard');
  if (!card) {
    card = document.createElement('section');
    card.id = 'latestForecastCard';
    card.className = 'card full';
    document.querySelector('.grid').prepend(card);
  }
  if (!latest) {
    card.innerHTML = '<div class="label">Latest farmer forecast</div><div class="meta"><span>No forecast submitted yet.</span><a class="history-link" href="farmerdashboard.html">Open Farmers →</a></div>';
    return;
  }
  card.innerHTML = `<div class="label">Latest farmer forecast</div><div class="live-heading"><div><h2 style="margin:0;color:#fff;font-size:1.15rem">${latest.farmer} · ${latest.block}</h2><span class="eyebrow">${latest.commodity} · ${latest.cultivar}</span></div><span class="connection-badge">${latest.status}</span></div><div class="meta"><span>${latest.tons} t · ${latest.crates} crates · ${latest.harvestWindow}</span><a class="history-link" href="farmerdashboard.html">Manage forecasts →</a></div>`;
}
renderLatestForecast();
window.addEventListener('storage', renderLatestForecast);
