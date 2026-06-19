import React, { useState, useEffect, useMemo } from 'react';
import { MovementPoint, MovementStats, HeartRatePoint } from '../types';
import { ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, Area } from 'recharts';
import { formatDuration, calculateDistance } from '../utils/geo';
import { Activity, Clock, Map as MapIcon, Zap, Heart, Calendar, Trophy, MapPin } from 'lucide-react';

interface StatsPanelProps {
  stats: MovementStats;
  points: MovementPoint[];
  rawHrPoints?: HeartRatePoint[];
}

// Custom Tooltip to show Location Info prominently
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-white/95 backdrop-blur-sm p-3 border border-gray-200 shadow-lg rounded-lg text-xs">
        <div className="border-b border-gray-100 pb-2 mb-2">
          <p className="font-bold text-gray-800 text-sm flex items-center">
            <MapPin size={14} className="mr-1 text-blue-600" />
            ポイント #{data.nearestId}
          </p>
          {data.address && (
            <p className="text-gray-500 mt-1 max-w-[200px] truncate">{data.address}</p>
          )}
          <p className="text-gray-400 mt-1 font-mono">{data.time}</p>
        </div>
        <div className="space-y-1">
          {payload.map((entry: any, index: number) => (
            <div key={index} className="flex items-center justify-between space-x-4">
              <span style={{ color: entry.color }} className="font-medium">
                {entry.name === 'Speed' ? '速度' : entry.name === 'Heart Rate' ? '心拍数' : entry.name}:
              </span>
              <span className="font-bold text-gray-700">
                {entry.value}
                <span className="text-[10px] font-normal text-gray-400 ml-1">{entry.unit}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
};

export const StatsPanel: React.FC<StatsPanelProps> = ({ stats, points, rawHrPoints }) => {
  const [isChartReady, setIsChartReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsChartReady(true), 100);
    return () => clearTimeout(timer);
  }, []);

  const chartData = useMemo(() => {
    // We want the X-axis to represent "Location/Spot" (Point ID).
    // If we have high-res HR data, we need to interpolate the Point ID based on time.
    
    if (rawHrPoints && rawHrPoints.length > 0 && points.length > 0) {
        
        // 1. Prepare GPS segments for interpolation
        const gpsSegments = points.map((p, i) => {
            let speed = 0;
            if (i > 0) {
                const prev = points[i-1];
                const dist = calculateDistance(prev.lat, prev.lng, p.lat, p.lng);
                const timeDiff = (p.timestamp.getTime() - prev.timestamp.getTime()) / 1000;
                speed = timeDiff > 0 ? (dist / timeDiff) * 3.6 : 0;
            }
            return { 
                id: p.id,
                time: p.timestamp.getTime(), 
                speed,
                address: p.address 
            };
        });

        // 2. Map every HR point to a virtual Point ID
        return rawHrPoints.map(hr => {
            const hrTime = hr.timestamp.getTime();
            
            // Find the surrounding GPS points
            // index such that gpsSegments[index].time <= hrTime
            // Optimization: Assume sorted, could use binary search or sliding window if strictly needed,
            // but findIndex is acceptable for typical dataset sizes (<10k).
            let idx = gpsSegments.findIndex(g => g.time > hrTime);
            
            let virtualId = 0;
            let speed = 0;
            let nearestId = 0;
            let address = "";

            if (idx === -1) {
                // After the last point
                const last = gpsSegments[gpsSegments.length - 1];
                virtualId = last.id;
                nearestId = last.id;
                address = last.address;
                speed = 0;
            } else if (idx === 0) {
                // Before the first point
                const first = gpsSegments[0];
                virtualId = first.id;
                nearestId = first.id;
                address = first.address;
                speed = 0; // Or first segment speed?
            } else {
                // Between idx-1 and idx
                const prev = gpsSegments[idx - 1];
                const next = gpsSegments[idx];
                
                const timeRange = next.time - prev.time;
                const timeOffset = hrTime - prev.time;
                const ratio = timeRange > 0 ? timeOffset / timeRange : 0;
                
                // Interpolate ID
                virtualId = prev.id + (next.id - prev.id) * ratio;
                nearestId = ratio < 0.5 ? prev.id : next.id;
                address = ratio < 0.5 ? prev.address : next.address;
                
                // Use the speed of this segment (from prev to next)
                // Note: The speed is calculated at 'next', representing segment prev->next
                speed = next.speed; 
            }

            return {
                virtualId, // Continuous value for X-axis placement
                nearestId, // Discrete value for Display
                time: hr.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
                speed: parseFloat(speed.toFixed(1)),
                heartRate: hr.heartRate,
                address
            };
        });
    }

    // Fallback: GPS points only
    return points.map((p, i) => {
      let speed = 0;
      if (i > 0) {
        const prev = points[i-1];
        const dist = calculateDistance(prev.lat, prev.lng, p.lat, p.lng);
        const timeDiff = (p.timestamp.getTime() - prev.timestamp.getTime()) / 1000;
        if (timeDiff > 0) {
          speed = (dist / timeDiff) * 3.6; 
        }
      }
      return {
        virtualId: p.id,
        nearestId: p.id,
        time: p.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        speed: parseFloat(speed.toFixed(1)),
        heartRate: p.heartRate,
        address: p.address
      };
    }).slice(1);
  }, [points, rawHrPoints]);

  const hasHeartRate = stats.avgHeartRate !== undefined;

  return (
    <div className="space-y-6">
      
      {/* Meta Header */}
      {(stats.sport || stats.recordingDate) && (
        <div className="bg-gradient-to-r from-blue-600 to-indigo-700 rounded-xl p-6 text-white shadow-lg flex flex-col md:flex-row items-center justify-between">
          <div>
            {stats.sport && (
              <div className="flex items-center space-x-2 mb-2">
                <div className="p-2 bg-white/20 rounded-lg">
                  <Trophy size={20} />
                </div>
                <h2 className="text-2xl font-bold tracking-tight">{stats.sport}</h2>
              </div>
            )}
            {stats.recordingDate && (
              <div className="flex items-center space-x-2 text-blue-100 text-sm">
                <Calendar size={16} />
                <span>収録日: {stats.recordingDate}</span>
              </div>
            )}
          </div>
          <div className="mt-4 md:mt-0 flex space-x-6 text-center">
             <div>
               <p className="text-blue-200 text-xs uppercase font-bold">総距離</p>
               <p className="text-2xl font-bold">{stats.totalDistanceMeters}<span className="text-sm font-normal opacity-70">m</span></p>
             </div>
             <div>
               <p className="text-blue-200 text-xs uppercase font-bold">総時間</p>
               <p className="text-2xl font-bold">{formatDuration(stats.totalTimeSeconds)}</p>
             </div>
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {!stats.sport && (
          <>
            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex flex-col justify-center">
              <div className="flex items-center space-x-2 mb-1">
                <div className="p-1.5 bg-blue-50 text-blue-600 rounded">
                  <MapIcon size={16} />
                </div>
                <p className="text-xs text-gray-500 font-medium">総距離</p>
              </div>
              <p className="text-xl font-bold text-gray-800">{stats.totalDistanceMeters} <span className="text-xs font-normal text-gray-400">m</span></p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex flex-col justify-center">
              <div className="flex items-center space-x-2 mb-1">
                <div className="p-1.5 bg-green-50 text-green-600 rounded">
                  <Clock size={16} />
                </div>
                <p className="text-xs text-gray-500 font-medium">総時間</p>
              </div>
              <p className="text-xl font-bold text-gray-800">{formatDuration(stats.totalTimeSeconds)}</p>
            </div>
          </>
        )}

        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex flex-col justify-center">
          <div className="flex items-center space-x-2 mb-1">
            <div className="p-1.5 bg-orange-50 text-orange-600 rounded">
              <Zap size={16} />
            </div>
            <p className="text-xs text-gray-500 font-medium">平均速度</p>
          </div>
          <p className="text-xl font-bold text-gray-800">{stats.averageSpeedKmh} <span className="text-xs font-normal text-gray-400">km/h</span></p>
        </div>

        {hasHeartRate && (
           <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex flex-col justify-center">
           <div className="flex items-center space-x-2 mb-1">
             <div className="p-1.5 bg-red-50 text-red-600 rounded">
               <Heart size={16} />
             </div>
             <p className="text-xs text-gray-500 font-medium">平均心拍</p>
           </div>
           <p className="text-xl font-bold text-gray-800">{stats.avgHeartRate} <span className="text-xs font-normal text-gray-400">bpm</span></p>
         </div>
        )}
        
        {hasHeartRate && stats.maxHeartRate && (
           <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex flex-col justify-center">
           <div className="flex items-center space-x-2 mb-1">
             <div className="p-1.5 bg-rose-50 text-rose-600 rounded">
               <Activity size={16} />
             </div>
             <p className="text-xs text-gray-500 font-medium">最大心拍</p>
           </div>
           <p className="text-xl font-bold text-gray-800">{stats.maxHeartRate} <span className="text-xs font-normal text-gray-400">bpm</span></p>
         </div>
        )}
      </div>

      {/* Main Chart */}
      <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center justify-between">
          <div className="flex items-center">
            <Activity className="mr-2" size={20} />
            {hasHeartRate ? '地点ごとの心拍数と速度' : '地点ごとの速度'}
          </div>
          <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-1 rounded">X軸: ポイントID（地点）</span>
        </h3>
        
        <div className="w-full h-[400px] relative block" style={{ minHeight: '400px' }}>
          {chartData.length > 0 && isChartReady ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                
                {/* X Axis is now Point ID (Location) */}
                <XAxis 
                  dataKey="virtualId" 
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tickCount={10}
                  tickFormatter={(val) => `#${Math.floor(val)}`}
                  tick={{fontSize: 11, fill: '#374151'}} 
                  axisLine={{ stroke: '#9ca3af' }}
                  tickLine={{ stroke: '#9ca3af' }}
                  label={{ value: 'マップ地点 (ポイントID)', position: 'bottom', offset: 0, fontSize: 12, fill: '#6b7280' }}
                />

                <YAxis 
                  yAxisId="left"
                  tick={{fontSize: 11, fill: '#1d4ed8'}} 
                  axisLine={{ stroke: '#9ca3af' }}
                  tickLine={{ stroke: '#9ca3af' }}
                  unit=" km/h"
                  label={{ value: '速度', angle: -90, position: 'insideLeft', fill: '#1d4ed8', fontSize: 11, fontWeight: 600 }}
                />
                
                {hasHeartRate && (
                   <YAxis 
                   yAxisId="right"
                   orientation="right"
                   tick={{fontSize: 11, fill: '#b91c1c'}} 
                   axisLine={{ stroke: '#9ca3af' }}
                   tickLine={{ stroke: '#9ca3af' }}
                   unit=" bpm"
                   domain={['dataMin - 10', 'dataMax + 10']}
                   label={{ value: '心拍数', angle: 90, position: 'insideRight', fill: '#b91c1c', fontSize: 11, fontWeight: 600 }}
                 />
                )}
                
                <Tooltip content={<CustomTooltip />} />
                <Legend verticalAlign="top" height={36} iconType="plainline" formatter={(value) => value === 'Speed' ? '速度' : value === 'Heart Rate' ? '心拍数' : value} />
  
                {/* Speed Area/Line */}
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="speed"
                  name="Speed"
                  fill="#eff6ff"
                  stroke="#2563eb"
                  strokeWidth={2}
                  activeDot={{ r: 4, strokeWidth: 0 }}
                />
                
                {/* Heart Rate Line */}
                {hasHeartRate && (
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="heartRate"
                    name="Heart Rate"
                    stroke="#dc2626"
                    strokeWidth={1.5}
                    dot={false}
                    activeDot={{ r: 6, stroke: '#fee2e2', strokeWidth: 4 }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-gray-400 bg-gray-50 rounded-lg">
              {chartData.length === 0 ? "表示するデータが不足しています。" : "チャートを読み込み中..."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};