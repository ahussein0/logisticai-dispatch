import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const STATUS_COLORS = {
  'on-time': '#3fb950',
  'delayed': '#d29922',
  'off-route': '#f85149'
};

function createDriverIcon(driver) {
  const color = STATUS_COLORS[driver.status] || '#8b949e';
  const initials = driver.name.split(' ').map(n => n[0]).join('').slice(0, 2);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="44" viewBox="0 0 36 44">
      <circle cx="18" cy="18" r="16" fill="${color}" stroke="white" stroke-width="2" opacity="0.9"/>
      <text x="18" y="23" text-anchor="middle" fill="white" font-size="11" font-weight="700" font-family="sans-serif">${initials}</text>
      <polygon points="12,32 24,32 18,42" fill="${color}" opacity="0.9"/>
    </svg>
  `;
  return L.divIcon({
    html: svg,
    className: '',
    iconSize: [36, 44],
    iconAnchor: [18, 42],
    popupAnchor: [0, -44]
  });
}

export default function Map({ drivers }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersRef = useRef({});

  useEffect(() => {
    if (mapInstanceRef.current) return;

    mapInstanceRef.current = L.map(mapRef.current, {
      center: [37.7749, -122.4194],
      zoom: 13,
      zoomControl: true,
      attributionControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      className: 'map-tiles'
    }).addTo(mapInstanceRef.current);

    // Dark map overlay
    const style = document.createElement('style');
    style.textContent = '.map-tiles { filter: invert(100%) hue-rotate(180deg) brightness(85%) contrast(85%); }';
    document.head.appendChild(style);
  }, []);

  useEffect(() => {
    if (!mapInstanceRef.current || !drivers.length) return;

    const map = mapInstanceRef.current;
    const currentIds = new Set(drivers.map(d => d.id));

    // Remove stale markers
    Object.keys(markersRef.current).forEach(id => {
      if (!currentIds.has(id)) {
        markersRef.current[id].remove();
        delete markersRef.current[id];
      }
    });

    drivers.forEach(driver => {
      if (!driver.lat || !driver.lng) return;

      const statusColor = STATUS_COLORS[driver.status] || '#8b949e';
      const popupContent = `
        <div style="font-family: sans-serif; min-width: 160px;">
          <strong style="font-size: 13px;">${driver.name}</strong>
          <div style="color: ${statusColor}; font-weight: 600; margin: 2px 0;">${driver.status.replace('-', ' ')}</div>
          <div style="color: #666; font-size: 11px;">ETA: ${driver.etaMinutes} min</div>
          <div style="color: #666; font-size: 11px;">${driver.packageCount || 0} packages</div>
        </div>
      `;

      if (markersRef.current[driver.id]) {
        markersRef.current[driver.id]
          .setLatLng([driver.lat, driver.lng])
          .setIcon(createDriverIcon(driver))
          .getPopup()?.setContent(popupContent);
      } else {
        const marker = L.marker([driver.lat, driver.lng], {
          icon: createDriverIcon(driver),
          title: driver.name
        })
          .bindPopup(popupContent)
          .addTo(map);
        markersRef.current[driver.id] = marker;
      }
    });
  }, [drivers]);

  return <div ref={mapRef} className="map-container" />;
}
