import React, { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Popup, Polyline, useMap, CircleMarker, ZoomControl } from 'react-leaflet';
import { MovementPoint } from '../types';
import { Video, Upload, Film, Heart, MapPin } from 'lucide-react';
import L from 'leaflet';

interface MapDisplayProps {
  points: MovementPoint[];
  selectedPointId: number | null;
  onSelectPoint: (id: number) => void;
  onAttachVideo?: (pointId: number, file: File) => void;
}

const RecenterMap: React.FC<{ points: MovementPoint[], selectedId: number | null }> = ({ points, selectedId }) => {
  const map = useMap();
  const hasCenteredRef = useRef(false);

  useEffect(() => {
    // Only center on explicit selection if it's different from initial load
    if (selectedId) {
      const point = points.find(p => p.id === selectedId);
      if (point) {
        map.setView([point.lat, point.lng], 18, { animate: true });
      }
    } else if (points.length > 0 && !hasCenteredRef.current) {
      // Initial fit bounds
      const group = new L.FeatureGroup(
        points.map(p => L.marker([p.lat, p.lng]))
      );
      map.fitBounds(group.getBounds(), { padding: [50, 50] });
      hasCenteredRef.current = true;
    }
  }, [points, selectedId, map]);

  return null;
};

// Helper to determine color based on Heart Rate
const getPointBaseColor = (hr: number | undefined, isSelected: boolean, isStart: boolean, isEnd: boolean) => {
  if (isSelected) return '#ef4444'; // Red-500 (Selected)
  if (isStart) return '#10b981';    // Emerald-500 (Start)
  if (isEnd) return '#f59e0b';      // Amber-500 (End)
  
  if (hr === undefined) return '#3b82f6'; // Blue-500 (Default)

  // HR Zones
  if (hr < 100) return '#3b82f6';   // Blue (Easy)
  if (hr < 120) return '#06b6d4';   // Cyan (Light)
  if (hr < 140) return '#22c55e';   // Green (Moderate)
  if (hr < 160) return '#eab308';   // Yellow (Hard)
  return '#ef4444';                 // Red (Max)
};

export const MapDisplay: React.FC<MapDisplayProps> = ({ points, selectedPointId, onSelectPoint, onAttachVideo }) => {
  const centerPosition: [number, number] = points.length > 0 
    ? [points[0].lat, points[0].lng] 
    : [33.62148, 133.72005]; 

  const polylinePositions = useMemo(() => 
    points.map(p => [p.lat, p.lng] as [number, number]), 
  [points]);

  const hasHeartRate = useMemo(() => points.some(p => p.heartRate !== undefined), [points]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, pointId: number) => {
    const file = e.target.files?.[0];
    if (file && onAttachVideo) {
      onAttachVideo(pointId, file);
    }
  };

  return (
    <div className="h-full w-full rounded-xl overflow-hidden shadow-inner border border-gray-200 relative group">
      <MapContainer 
        center={centerPosition} 
        zoom={15} 
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom={true}
        zoomControl={false}
      >
        <ZoomControl position="bottomright" />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        
        {/* Draw Path */}
        <Polyline 
          positions={polylinePositions} 
          pathOptions={{ color: '#94a3b8', weight: 4, opacity: 0.5 }} 
        />

        {/* Regular Points */}
        {points.map((point, index) => {
          const isSelected = point.id === selectedPointId;
          const isStart = index === 0;
          const isEnd = index === points.length - 1;
          const hasVideo = !!point.videoUrl;
          
          // Fill color indicates HR or Status
          const baseColor = getPointBaseColor(point.heartRate, isSelected, isStart, isEnd);
          
          // Stroke (Border) indicates Video presence
          const borderColor = hasVideo ? '#7c3aed' : baseColor; 

          return (
            <CircleMarker
              key={point.id}
              center={[point.lat, point.lng]}
              radius={isSelected ? 12 : (hasVideo ? 9 : 6)}
              pathOptions={{
                color: borderColor,
                fillColor: baseColor,
                fillOpacity: isSelected ? 0.9 : 0.8,
                weight: hasVideo ? 3 : 1, 
              }}
              eventHandlers={{
                click: () => onSelectPoint(point.id),
              }}
            >
              {/* Keep minWidth/maxWidth to prevent UI collapse, but restore simpler content */}
              <Popup minWidth={260} maxWidth={260} className="custom-popup-overrides">
                <div className="w-full font-sans text-sm p-1">
                  
                  {/* Header - Simple */}
                  <div className="flex items-center justify-between border-b border-gray-100 pb-2 mb-2">
                    <div className="flex items-center space-x-2">
                       <span className={`flex items-center justify-center w-6 h-6 rounded-full text-white text-[10px] font-bold shadow-sm`} style={{ backgroundColor: baseColor }}>
                         {point.id}
                       </span>
                       <span className="font-bold text-gray-700">ポイント #{point.id}</span>
                    </div>
                    {hasVideo && <Film size={16} className="text-purple-600" />}
                  </div>

                  {/* Metadata - Simple Grid (Restored) */}
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <div className="col-span-2 text-xs text-gray-500 bg-gray-50 p-1.5 rounded">
                       {point.timestamp.toLocaleString()}
                    </div>
                    {point.heartRate !== undefined && (
                      <div className="col-span-2 flex items-center justify-between bg-red-50 px-2 py-1.5 rounded border border-red-100">
                        <span className="text-red-600 font-bold text-xs flex items-center">
                          <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse mr-1.5"></span>
                          心拍数
                        </span>
                        <span className="font-bold text-red-700 text-sm">{point.heartRate} <span className="text-[10px] font-normal">bpm</span></span>
                      </div>
                    )}
                  </div>

                  {/* Video Section - Keep aspect-video wrapper for stability, but restore simpler button look */}
                  <div className="mb-3">
                    {point.videoUrl ? (
                      <div>
                        <div className="relative rounded-lg overflow-hidden bg-black shadow-md border border-gray-200 aspect-video group/video">
                          <video 
                            src={point.videoUrl} 
                            controls 
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <label className="block mt-2 text-right">
                          <span className="text-[10px] text-blue-500 cursor-pointer hover:text-blue-700 hover:underline font-medium transition-colors">
                            動画を変更する
                          </span>
                          <input type="file" accept="video/*" className="hidden" onChange={(e) => handleFileChange(e, point.id)} />
                        </label>
                      </div>
                    ) : (
                      /* Using aspect-video here ensures the popup doesn't resize when switching between "add" and "video" states */
                      <label className="flex flex-col items-center justify-center w-full aspect-video border-2 border-dashed border-gray-300 rounded-xl bg-gray-50 hover:bg-blue-50 hover:border-blue-300 transition-all cursor-pointer group/upload">
                        <div className="flex flex-col items-center space-y-1.5 transform group-hover/upload:scale-105 transition-transform duration-200">
                           <div className="p-1.5 bg-white rounded-full shadow-sm">
                              <Upload size={18} className="text-blue-500" />
                           </div>
                           <div className="text-center leading-none">
                              <span className="block text-xs font-bold text-gray-700">動画を追加</span>
                              <span className="block text-[9px] text-gray-400 mt-1">クリックして選択</span>
                           </div>
                        </div>
                        <input 
                          type="file" 
                          accept="video/*" 
                          className="hidden" 
                          onChange={(e) => handleFileChange(e, point.id)}
                        />
                      </label>
                    )}
                  </div>

                  {/* Address Footer - Simple */}
                  <div className="flex items-start space-x-1.5 text-xs text-gray-500 border-t border-gray-100 pt-2">
                    <span className="mt-0.5">📍</span>
                    <span className="leading-tight">{point.address || '住所データなし'}</span>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}

        <RecenterMap points={points} selectedId={selectedPointId} />
      </MapContainer>

      {/* Legend for HR - Moved back to Top Left, Zoom Control moved to Bottom Right */}
      {hasHeartRate && (
        <div className="absolute top-4 left-4 bg-white/90 backdrop-blur p-3 rounded-lg shadow-md z-[400] text-xs pointer-events-none">
          <p className="font-bold mb-2 text-gray-700">心拍数ゾーン (bpm)</p>
          <div className="space-y-1">
            <div className="flex items-center"><span className="w-3 h-3 rounded-full bg-[#3b82f6] mr-2"></span> &lt; 100 </div>
            <div className="flex items-center"><span className="w-3 h-3 rounded-full bg-[#06b6d4] mr-2"></span> 100 - 120</div>
            <div className="flex items-center"><span className="w-3 h-3 rounded-full bg-[#22c55e] mr-2"></span> 120 - 140</div>
            <div className="flex items-center"><span className="w-3 h-3 rounded-full bg-[#eab308] mr-2"></span> 140 - 160</div>
            <div className="flex items-center"><span className="w-3 h-3 rounded-full bg-[#ef4444] mr-2"></span> &gt; 160 </div>
          </div>
        </div>
      )}
    </div>
  );
};