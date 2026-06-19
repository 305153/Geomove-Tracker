export interface MovementPoint {
  id: number;
  lat: number;
  lng: number;
  timestamp: Date;
  address: string;
  originalIndex: number;
  heartRate?: number;
  videoUrl?: string; // URL or Blob URL for the attached video
}

export interface HeartRatePoint {
  timestamp: Date;
  heartRate: number;
}

export interface MovementStats {
  totalDistanceMeters: number;
  totalTimeSeconds: number;
  averageSpeedKmh: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  sport?: string;
  recordingDate?: string;
}

export interface AiAnalysisResult {
  summary: string;
  pattern: string;
  recommendation: string;
}

export enum ViewMode {
  MAP = 'MAP',
  LIST = 'LIST',
  STATS = 'STATS'
}