import React, { useMemo } from 'react';
import { MovementPoint } from '../types';
import { calculateDistance } from '../utils/geo';
import { ArrowRight, Target } from 'lucide-react';

interface SwingAnalyzerProps {
  point: MovementPoint;
  nextPoint?: MovementPoint;
}

export const SwingAnalyzer: React.FC<SwingAnalyzerProps> = ({ point, nextPoint }) => {
  // Calculate Distance (Drive Distance)
  const distanceInfo = useMemo(() => {
    if (!nextPoint) return null;
    const distMeters = calculateDistance(point.lat, point.lng, nextPoint.lat, nextPoint.lng);
    const yards = Math.round(distMeters * 1.09361);
    return { meters: Math.round(distMeters), yards };
  }, [point, nextPoint]);

  return (
    <div className="bg-slate-900 rounded-xl overflow-hidden shadow-xl border border-slate-700">
      {/* Header / Title */}
      <div className="px-4 py-2 bg-slate-950 border-b border-slate-800 flex justify-between items-center">
        <div className="flex items-center space-x-2">
          <Target size={14} className="text-blue-400" />
          <span className="text-xs font-bold text-slate-300 tracking-wider uppercase">Shot Analysis</span>
        </div>
        <span className="text-[10px] text-slate-500 font-mono">ID: {point.id}</span>
      </div>

      {/* Video Container */}
      <div className="relative group aspect-video bg-black">
        <video
          src={point.videoUrl}
          controls
          className="w-full h-full object-contain"
        />

        {/* --- OVERLAYS --- */}

        {/* Distance Info (Top Right) */}
        {distanceInfo && (
          <div className="absolute top-4 right-4 flex flex-col items-end animate-in fade-in slide-in-from-top-4 duration-700 pointer-events-none">
            <div className="flex items-center space-x-1 mb-1">
              <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold text-shadow-sm">To Next Shot</span>
              <ArrowRight size={12} className="text-slate-400" />
            </div>
            <div className="flex items-baseline bg-black/60 backdrop-blur-sm px-3 py-1 rounded border border-white/10 shadow-lg">
              <span className="text-2xl font-black text-white tracking-tighter font-mono">{distanceInfo.yards}</span>
              <span className="text-[10px] text-slate-300 ml-1 font-bold">yd</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}