import { useMemo, useState } from "react";
import { city, type Location, type Store } from "./api";
import Icon from "./Icon";

type Props = { stores: Store[]; location: Location | null; selected: number | null; onSelect: (id: number) => void; onDetails: (store: Store) => void };

export default function MapPlot({ stores, location, selected, onSelect, onDetails }: Props) {
  const [zoom, setZoom] = useState(1);
  const plot = useMemo(() => {
    const coordinates = [...stores, ...(location ? [location] : [])];
    const latitudes = coordinates.map((point) => point.latitude);
    const longitudes = coordinates.map((point) => point.longitude);
    const minLat = coordinates.length ? Math.min(...latitudes) : 39.95;
    const maxLat = coordinates.length ? Math.max(...latitudes) : 42.37;
    const minLng = coordinates.length ? Math.min(...longitudes) : -75.17;
    const maxLng = coordinates.length ? Math.max(...longitudes) : -71.07;
    const middleLat = (minLat + maxLat) / 2;
    const middleLng = (minLng + maxLng) / 2;
    const longitudeSpan = Math.max(maxLng - minLng, (maxLat - minLat) * 1.9, 0.055) * 1.45;
    const latitudeSpan = longitudeSpan / 1.65;
    const project = (latitude: number, longitude: number) => ({ x: 400 + ((longitude - middleLng) / longitudeSpan) * 800, y: 320 - ((latitude - middleLat) / latitudeSpan) * 640 });
    const pins = stores.map((store, index) => {
      const point = project(store.latitude, store.longitude);
      return { store, index, ...point, originalX: point.x, originalY: point.y };
    });
    for (let iteration = 0; iteration < 40; iteration++) {
      for (let i = 0; i < pins.length; i++) {
        for (let j = i + 1; j < pins.length; j++) {
          let dx = pins[j].x - pins[i].x;
          let dy = pins[j].y - pins[i].y;
          if (Math.hypot(dx, dy) < 0.1) { dx = 1; dy = 1; }
          const distance = Math.hypot(dx, dy);
          if (distance < 51) {
            const force = (51 - distance) / 2;
            pins[i].x -= (dx / distance) * force;
            pins[i].y -= (dy / distance) * force;
            pins[j].x += (dx / distance) * force;
            pins[j].y += (dy / distance) * force;
          }
        }
      }
    }
    const coast = [[44, -76.8], [44, -70.7], [42.85, -70.75], [42.6, -70.65], [42.4, -70.95], [42.2, -70.72], [41.85, -70.55], [41.9, -70.05], [41.65, -69.99], [41.55, -70.5], [41.42, -71.15], [41.3, -72], [41.03, -73.55], [40.68, -74.08], [40.45, -74], [39.6, -74.4], [38.6, -75.1], [38.6, -76.8]].map(([lat, lng]) => { const p = project(lat, lng); return `${p.x},${p.y}`; }).join(" ");
    const longIsland = [[40.59, -74.02], [40.76, -73.66], [41.04, -72.05], [40.87, -72.5], [40.54, -73.55]].map(([lat, lng]) => { const p = project(lat, lng); return `${p.x},${p.y}`; }).join(" ");
    const cities = [...new Set(stores.map(city))].map((name) => {
      const group = pins.filter((point) => city(point.store) === name);
      return { name, x: group.reduce((sum, p) => sum + p.x, 0) / group.length, y: Math.min(...group.map((p) => p.y)) - 43 };
    });
    return { pins, coast, longIsland, cities, visitor: location ? project(location.latitude, location.longitude) : null, middleLat, middleLng, longitudeSpan, latitudeSpan };
  }, [stores, location]);
  const active = stores.find((store) => store.id === selected);

  return (
    <section className="relative min-h-[470px] overflow-hidden rounded-xl border border-[#dce1d7] bg-[#e8edeb] lg:sticky lg:top-6 lg:h-[658px]" aria-label="Geographic store plot">
      <div className="absolute inset-x-0 top-0 z-10 flex items-start justify-between p-5">
        <div className="rounded-lg border border-white/70 bg-paper/95 px-3.5 py-2.5 shadow-sm"><span className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.16em]"><span className="h-1.5 w-1.5 rounded-full bg-[#7b8b6f]" />YOUR NEIGHBORHOOD, CONNECTED</span><p className="mt-1 text-xs text-muted">{location ? "Exploring around you" : "A few cities. A lot of local love."}</p></div>
        <button onClick={() => setZoom(1)} className="rounded-lg border border-line bg-paper p-2.5 shadow-sm transition hover:bg-white" title="Reset plot view" aria-label="Reset plot view"><Icon name="expand" className="h-4 w-4" /></button>
      </div>
      <svg viewBox="0 0 800 640" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Stores plotted by latitude and longitude. Numbered markers correspond to the list.">
        <defs>
          <pattern id="plot-grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#b7c4ba" strokeWidth="0.7" opacity="0.32" /></pattern>
          <pattern id="plot-dots" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.6" fill="#9da994" opacity="0.22" /></pattern>
          <filter id="pin-shadow" x="-60%" y="-60%" width="220%" height="230%"><feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#4d533e" floodOpacity="0.18" /></filter>
        </defs>
        <g transform={`translate(400 320) scale(${zoom}) translate(-400 -320)`}>
          <rect x="-1600" y="-1280" width="4000" height="3200" fill="#e8edeb" />
          <polygon points={plot.coast} fill="#f0f0e6" stroke="#cbd5c5" strokeWidth="2" />
          <polygon points={plot.longIsland} fill="#f0f0e6" stroke="#cbd5c5" strokeWidth="2" />
          <polygon points={plot.coast} fill="url(#plot-dots)" />
          <rect width="800" height="640" fill="url(#plot-grid)" />
          <path d="M-100 240C100 170 75 30 260-20M-80 500C110 465 185 360 245 210S360 70 540-80" stroke="#dce3d2" strokeWidth="28" fill="none" opacity="0.65" />
          <path d="M-100 240C100 170 75 30 260-20M-80 500C110 465 185 360 245 210S360 70 540-80" stroke="#e9ecdf" strokeWidth="24" fill="none" />
          {plot.cities.map((point) => <text key={point.name} x={point.x} y={point.y} textAnchor="middle" fill="#697460" fontSize="13" fontWeight="600" letterSpacing="1.2" stroke="#f0f0e6" strokeWidth="5" paintOrder="stroke">{point.name.toUpperCase()}</text>)}
          <text x="605" y="420" textAnchor="middle" fill="#96a9a2" fontSize="13" fontStyle="italic" letterSpacing="4" transform="rotate(-24 605 420)">Atlantic Ocean</text>
          {plot.visitor && <g transform={`translate(${plot.visitor.x}, ${plot.visitor.y})`}><circle r="22" fill="#6b8771" opacity="0.13" /><circle r="12" fill="#6b8771" opacity="0.2" /><circle r="6" fill="#5d7b65" stroke="white" strokeWidth="3" /><text y="-29" textAnchor="middle" fontSize="12" fontWeight="600" fill="#4a6751">You are here</text></g>}
          {plot.pins.map((point) => <g key={point.store.id}>
            <line x1={point.originalX} y1={point.originalY} x2={point.x} y2={point.y} stroke="#ad9277" strokeWidth="1" strokeDasharray="3 3" />
            <circle cx={point.originalX} cy={point.originalY} r="2" fill="#a78266" />
            <g transform={`translate(${point.x}, ${point.y})`} className="cursor-pointer outline-none" role="button" tabIndex={0} aria-label={`${point.index + 1}. ${point.store.name}, ${city(point.store)}`} aria-pressed={selected === point.store.id} onClick={() => onSelect(point.store.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(point.store.id); } }}>
              <circle r="25" fill={selected === point.store.id ? "#c45936" : "transparent"} opacity="0.16" />
              <path d="M0 27 7 15H-7Z" fill={selected === point.store.id ? "#a74325" : "#c45936"} />
              <circle r="18" fill={selected === point.store.id ? "#a74325" : "#c45936"} stroke="#fffdf7" strokeWidth="3" filter="url(#pin-shadow)" className="transition-all hover:stroke-[#e8bd9c] focus:stroke-[#292f2a]" />
              <text y="5" textAnchor="middle" fill="white" fontSize="13" fontWeight="600" pointerEvents="none">{point.index + 1}</text>
              <title>{point.store.name}: {point.store.latitude}, {point.store.longitude}</title>
            </g>
          </g>)}
        </g>
      </svg>
      <div className="absolute right-5 top-24 flex flex-col overflow-hidden rounded-lg border border-line bg-paper shadow-sm">
        <button aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, zoom + 0.5))} className="p-2.5 transition hover:bg-white disabled:text-stone-300"><Icon name="plus" className="h-4 w-4" /></button>
        <div className="mx-2 border-t border-line" /><button aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(Math.max(0.5, zoom - 0.5))} className="p-2.5 transition hover:bg-white disabled:text-stone-300"><Icon name="minus" className="h-4 w-4" /></button>
      </div>
      <div className="absolute bottom-5 left-5 right-5">
        {active && <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-line bg-paper p-4 shadow-sm"><div><p className="text-sm font-semibold">{active.name}</p><p className="mt-1 text-xs text-muted">{city(active)}{active.distance_km !== null ? ` · ${active.distance_km.toFixed(1)} km away` : ""}</p></div><button onClick={() => onDetails(active)} className="flex items-center gap-2 rounded-md px-2 py-2 text-xs font-semibold text-accent hover:bg-orange-50">View store<Icon name="arrow" className="h-4 w-4" /></button></div>}
        <div className="flex items-end justify-between gap-2">
          <div className="flex items-center gap-4 rounded-md bg-paper/90 px-3 py-2.5 text-[10px] text-[#667060]"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" />Our stores</span>{location && <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#5d7b65]" />You</span>}<span className="border-l border-line pl-3">Geographic plot · not to scale</span></div>
          <div className="hidden text-center text-[#71816a] sm:block"><span className="text-[10px] font-semibold">N</span><svg viewBox="0 0 20 30" className="h-7 w-5"><path d="m10 1 6 21-6-4-6 4Z" fill="#7c8d71" /><path d="M10 1v17l-6 4Z" fill="#a7b59c" /></svg></div>
        </div>
      </div>
    </section>
  );
}
