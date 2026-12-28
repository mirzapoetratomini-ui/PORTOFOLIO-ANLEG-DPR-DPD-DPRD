import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { Region } from '../types';

interface DapilMapProps {
  regions: Region[];
  selectedRegionId: string | null;
  onSelectRegion: (region: Region) => void;
  heightClass?: string;
}

export function DapilMap({
  regions,
  selectedRegionId,
  onSelectRegion,
  heightClass = 'h-[440px]',
}: DapilMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectRegion);
  onSelectRef.current = onSelectRegion;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-6.35, 107.30],
      zoom: 10,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const bounds: L.LatLngExpression[] = [];
    for (const region of regions) {
      bounds.push([region.lat, region.lng]);
      const isSelected = region.id === selectedRegionId;
      const isParent = region.kind === 'kabupaten' || region.kind === 'kota';
      const baseRadius = isParent ? 18 : 11;
      const radius = Math.min(26, baseRadius + Math.round(region.aspirationCount / 14));

      const marker = L.circleMarker([region.lat, region.lng], {
        radius,
        color: isSelected ? '#C2410C' : isParent ? '#EC6523' : '#1E1E24',
        weight: isSelected ? 3 : isParent ? 2 : 1.5,
        fillColor: isSelected ? '#C2410C' : isParent ? '#EC6523' : '#F59E0B',
        fillOpacity: isSelected ? 0.62 : isParent ? 0.34 : 0.44,
      });

      const container = document.createElement('div');
      container.className = 'text-xs leading-relaxed text-[#1E1E24]';

      const title = document.createElement('div');
      title.className = 'font-semibold text-[13px] mb-1';
      title.textContent = region.name;

      const meta = document.createElement('div');
      meta.className = 'text-[#6B7280] tabular-nums';
      meta.textContent = `${region.aspirationCount} aspirasi · ${region.realizedCount} terealisasi · ${region.programCount} program`;

      container.appendChild(title);
      container.appendChild(meta);

      marker.bindPopup(container);
      marker.on('click', () => {
        onSelectRef.current(region);
      });

      marker.addTo(layerGroup);
    }

    if (selectedRegionId) {
      const target = regions.find((r) => r.id === selectedRegionId);
      if (target) {
        map.panTo([target.lat, target.lng], { animate: true, duration: 0.35 });
      }
    } else if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 10 });
    }
  }, [regions, selectedRegionId]);

  return (
    <div
      data-testid="dapil-leaflet-map"
      className={`relative w-full overflow-hidden border border-[#F3ECE6] rounded-2xl shadow-[0_10px_30px_rgba(30,30,36,0.06)] bg-[#F4EFEA] ${heightClass}`}
    >
      <div ref={containerRef} className="w-full h-full z-0" />
    </div>
  );
}
