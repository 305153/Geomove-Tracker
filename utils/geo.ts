import { MovementPoint, MovementStats } from '../types';

export const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371e3; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in meters
};

export const calculateStats = (points: MovementPoint[]): MovementStats => {
  if (points.length < 2) {
    return {
      totalDistanceMeters: 0,
      totalTimeSeconds: 0,
      averageSpeedKmh: 0,
    };
  }

  // Sort by time just in case
  const sortedPoints = [...points].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

  let totalDist = 0;
  let totalHR = 0;
  let maxHR = 0;
  let hrCount = 0;

  for (let i = 0; i < sortedPoints.length; i++) {
    const p = sortedPoints[i];
    if (p.heartRate) {
      totalHR += p.heartRate;
      if (p.heartRate > maxHR) maxHR = p.heartRate;
      hrCount++;
    }

    if (i < sortedPoints.length - 1) {
      totalDist += calculateDistance(
        sortedPoints[i].lat,
        sortedPoints[i].lng,
        sortedPoints[i+1].lat,
        sortedPoints[i+1].lng
      );
    }
  }

  const startTime = sortedPoints[0].timestamp.getTime();
  const endTime = sortedPoints[sortedPoints.length - 1].timestamp.getTime();
  const totalTimeSec = (endTime - startTime) / 1000;

  const avgSpeed = totalTimeSec > 0 ? (totalDist / 1000) / (totalTimeSec / 3600) : 0;

  return {
    totalDistanceMeters: Math.round(totalDist),
    totalTimeSeconds: Math.round(totalTimeSec),
    averageSpeedKmh: parseFloat(avgSpeed.toFixed(2)),
    avgHeartRate: hrCount > 0 ? Math.round(totalHR / hrCount) : undefined,
    maxHeartRate: maxHR > 0 ? maxHR : undefined
  };
};

export const formatDuration = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60); // Ensure integer seconds
  
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
};
