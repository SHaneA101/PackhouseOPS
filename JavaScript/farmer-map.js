const leafletCss = document.createElement('link');
leafletCss.rel = 'stylesheet';
leafletCss.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
document.head.appendChild(leafletCss);

const mapStyle = document.createElement('style');
mapStyle.textContent = `
  .map { height: 300px; background: #dbe7d0; cursor: crosshair; }
  .map:after { display: none; }
  .leaflet-container { font: 12px Segoe UI, sans-serif; }
  .leaflet-popup-content-wrapper, .leaflet-popup-tip { background: #121e2d; color: #e0f2fe; }
  .leaflet-popup-content strong { color: #00f2ff; }
  .farm-map-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; }
  .farm-map-help, .farm-map-status { color: #94a3b8; font-size: .76rem; }
  .farm-map-reset { flex: 0 0 auto; border: 1px solid #31506c; border-radius: 6px; padding: 7px 10px; background: #0d1928; color: #e0f2fe; cursor: pointer; }
  .farm-map-reset:hover { border-color: #00f2ff; color: #00f2ff; }
  .farm-map-status { min-height: 18px; margin-top: 6px; }
`;
document.head.appendChild(mapStyle);

const mapContainer = document.querySelector('.map');
const mapTitle = document.querySelector('.map').previousElementSibling.querySelector('h3');
mapTitle.textContent = 'Farm Locations · Add Your Pin';
document.querySelector('.map-legend').textContent =
  'Place a personal location pin on the map. Farm coordinates are not provided by dbo.pp_farm.';

const mapActions = document.createElement('div');
mapActions.className = 'farm-map-actions';
const help = document.createElement('span');
help.className = 'farm-map-help';
help.textContent = 'Click anywhere on the map to place or move your pin.';
const resetButton = document.createElement('button');
resetButton.className = 'farm-map-reset';
resetButton.type = 'button';
resetButton.textContent = 'Remove my pin';
mapActions.append(help, resetButton);
mapContainer.after(mapActions);

const mapStatus = document.createElement('div');
mapStatus.className = 'farm-map-status';
mapStatus.setAttribute('role', 'status');
mapActions.after(mapStatus);

const leafletScript = document.createElement('script');
leafletScript.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
leafletScript.onload = () => {
  if (!mapContainer || mapContainer.dataset.ready) return;
  mapContainer.dataset.ready = 'true';

  const map = L.map(mapContainer).setView([-33.833, 20.055], 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map);

  const storageKey = 'packhouse.farmerDashboard.customMapPin.v1';
  let pin = null;

  function savePin(position) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        latitude: position.lat,
        longitude: position.lng,
      }));
      mapStatus.textContent =
        `Pin saved in this browser · ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;
    } catch (error) {
      console.error('Unable to save the farm map pin:', error);
      mapStatus.textContent = 'The pin is placed, but this browser could not save it.';
    }
  }

  function placePin(position) {
    if (pin) map.removeLayer(pin);
    pin = L.marker(position, { draggable: true })
      .bindPopup('<strong>My location pin</strong><br>Drag to adjust this location.')
      .addTo(map);
    pin.on('dragend', () => {
      const newPosition = pin.getLatLng();
      savePin(newPosition);
    });
    savePin(position);
  }

  map.on('click', (event) => placePin(event.latlng));
  resetButton.addEventListener('click', () => {
    if (pin) {
      map.removeLayer(pin);
      pin = null;
    }
    try {
      localStorage.removeItem(storageKey);
      mapStatus.textContent = 'Your saved pin has been removed.';
    } catch (error) {
      console.error('Unable to remove the saved farm map pin:', error);
      mapStatus.textContent = 'The pin was removed from the map, but could not be cleared from this browser.';
    }
  });

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (
      saved &&
      Number.isFinite(saved.latitude) &&
      Number.isFinite(saved.longitude) &&
      Math.abs(saved.latitude) <= 90 &&
      Math.abs(saved.longitude) <= 180
    ) {
      placePin(L.latLng(saved.latitude, saved.longitude));
      map.setView([saved.latitude, saved.longitude], 13);
      mapStatus.textContent =
        `Your saved pin · ${saved.latitude.toFixed(5)}, ${saved.longitude.toFixed(5)}`;
    }
  } catch (error) {
    console.error('Unable to read the saved farm map pin:', error);
    mapStatus.textContent = 'A saved pin could not be read from this browser.';
  }
};
leafletScript.onerror = () => {
  mapStatus.textContent = 'The map could not be loaded. Check your internet connection and refresh.';
};
document.head.appendChild(leafletScript);
