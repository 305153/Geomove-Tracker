import React, { useState, useEffect } from 'react';
import { calculateStats, calculateDistance } from './utils/geo';
import { MovementPoint, MovementStats, ViewMode, AiAnalysisResult, HeartRatePoint } from './types';
import { MapDisplay } from './components/MapDisplay';
import { StatsPanel } from './components/StatsPanel';
import { DataUploader } from './components/DataUploader';
import { SwingAnalyzer } from './components/SwingAnalyzer'; // Import new component
import { analyzeMovement } from './services/geminiService';
import { Layout, Map as MapIcon, BarChart2, List, BrainCircuit, X, Camera, Video, Target, Maximize, Minimize } from 'lucide-react';
// @ts-ignore
import html2canvas from 'html2canvas';

const App: React.FC = () => {
  const [points, setPoints] = useState<MovementPoint[]>([]);
  const [rawHrPoints, setRawHrPoints] = useState<HeartRatePoint[] | undefined>(undefined);
  const [stats, setStats] = useState<MovementStats | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.MAP);
  const [selectedPointId, setSelectedPointId] = useState<number | null>(null);
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  // Updated to receive metadata and rawHrPoints
  const handlePointsLoaded = (parsedPoints: MovementPoint[], metadata?: { sport?: string, date?: string }, hrData?: HeartRatePoint[]) => {
    if (parsedPoints.length > 0) {
      setPoints(parsedPoints);
      setRawHrPoints(hrData); // Store full high-res HR data

      const calculatedStats = calculateStats(parsedPoints);
      
      // Inject metadata into stats if available
      if (metadata) {
        calculatedStats.sport = metadata.sport;
        calculatedStats.recordingDate = metadata.date;
      }
      
      // Update max HR in stats from raw data if available (more accurate than merged data)
      if (hrData && hrData.length > 0) {
          const maxHr = Math.max(...hrData.map(p => p.heartRate));
          const avgHr = Math.round(hrData.reduce((acc, p) => acc + p.heartRate, 0) / hrData.length);
          calculatedStats.maxHeartRate = maxHr;
          calculatedStats.avgHeartRate = avgHr;
      }

      setStats(calculatedStats);
      setViewMode(ViewMode.MAP);
    } else {
      alert('有効な移動データが見つかりませんでした。');
    }
  };

  const handleAnalyze = async () => {
    if (!stats || points.length === 0) return;
    
    setIsAnalyzing(true);
    setShowAnalysisModal(true);
    try {
      const result = await analyzeMovement(points, stats);
      setAiResult(result);
    } catch (error) {
      console.error(error);
      setAiResult({
        summary: "分析に失敗しました。",
        pattern: "データを取得できませんでした。",
        recommendation: "しばらく経ってから再度お試しください。"
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAttachVideo = (pointId: number, file: File) => {
    const videoUrl = URL.createObjectURL(file);
    setPoints(prev => prev.map(p => {
      if (p.id === pointId) {
        return { ...p, videoUrl };
      }
      return p;
    }));
    // Auto-select the point to show the video
    setSelectedPointId(pointId);
  };

  const handleExport = async () => {
    setIsExporting(true);
    // Slight delay to allow UI to update (spinner etc)
    await new Promise(resolve => setTimeout(resolve, 100));

    const element = document.getElementById('root');
    if (!element) {
      setIsExporting(false);
      return;
    }

    try {
      const canvas = await html2canvas(element, {
        useCORS: true, // Necessary for map tiles
        scale: 2, // Higher resolution
        logging: false,
        backgroundColor: '#f9fafb', // Match bg-gray-50
        ignoreElements: (node: HTMLElement) => {
          // Optional: Ignore specific elements if needed
          return false; 
        }
      });

      const image = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.href = image;
      link.download = `GeoMove-Report-${timestamp}.png`;
      link.click();

    } catch (error) {
      console.error("Export failed:", error);
      alert("画像の保存に失敗しました。");
    } finally {
      setIsExporting(false);
    }
  };

  // Derived state for selected point
  const selectedPoint = points.find(p => p.id === selectedPointId);

  // Helper to find next point for distance calculation
  const getNextPoint = (currentId: number) => {
      const currentIndex = points.findIndex(p => p.id === currentId);
      if (currentIndex !== -1 && currentIndex < points.length - 1) {
          return points[currentIndex + 1];
      }
      return undefined;
  };

  return (
    <div className="h-screen w-screen bg-gray-50 flex flex-col text-slate-900 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 h-16 flex items-center justify-between px-6 shrink-0 z-20">
        <div className="flex items-center space-x-3">
          <div className="bg-blue-600 p-2 rounded-lg text-white">
            <Layout size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-800 leading-tight">GeoMove Tracker</h1>
            {stats?.sport && (
              <p className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">{stats.sport} • {stats.recordingDate}</p>
            )}
          </div>
        </div>
        
        {points.length > 0 && (
          <div className="flex bg-gray-100 p-1 rounded-lg">
            <button
              onClick={() => setViewMode(ViewMode.MAP)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${
                viewMode === ViewMode.MAP ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <div className="flex items-center space-x-2">
                <MapIcon size={16} /> <span>マップ</span>
              </div>
            </button>
            <button
              onClick={() => setViewMode(ViewMode.STATS)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${
                viewMode === ViewMode.STATS ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <div className="flex items-center space-x-2">
                <BarChart2 size={16} /> <span>統計</span>
              </div>
            </button>
            <button
              onClick={() => setViewMode(ViewMode.LIST)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${
                viewMode === ViewMode.LIST ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <div className="flex items-center space-x-2">
                <List size={16} /> <span>データ</span>
              </div>
            </button>
          </div>
        )}

        <div className="flex items-center space-x-2">
          {points.length > 0 && (
            <>
              <button
                onClick={toggleFullscreen}
                className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors border border-transparent hover:border-gray-200"
                title={isFullscreen ? "フルスクリーン解除" : "フルスクリーン"}
              >
                {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
              </button>

               <button
                onClick={handleExport}
                disabled={isExporting}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg shadow-sm transition-all text-sm font-medium border border-gray-200 ${
                  isExporting ? 'bg-gray-100 text-gray-400 cursor-wait' : 'bg-white text-gray-700 hover:bg-gray-50'
                }`}
                title="現在の画面を画像として保存"
              >
                {isExporting ? (
                   <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"></div>
                ) : (
                   <Camera size={18} />
                )}
                <span className="hidden md:inline">{isExporting ? '保存中...' : 'レポート保存'}</span>
              </button>

              <button
                onClick={handleAnalyze}
                className="flex items-center space-x-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-4 py-2 rounded-lg shadow-md transition-all text-sm font-medium"
              >
                <BrainCircuit size={18} />
                <span className="hidden md:inline">AI分析</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-hidden relative">
        {points.length === 0 ? (
          <div className="h-full flex items-center justify-center p-4">
            <DataUploader onPointsParsed={handlePointsLoaded} />
          </div>
        ) : (
          <div className="h-full p-4 md:p-6 overflow-auto">
            
            {viewMode === ViewMode.MAP && (
              <div className="h-full flex flex-col md:flex-row gap-6">
                <div className="flex-1 h-[60vh] md:h-full relative">
                   <MapDisplay 
                    points={points} 
                    selectedPointId={selectedPointId}
                    onSelectPoint={setSelectedPointId} 
                    onAttachVideo={handleAttachVideo}
                  />
                  {/* Overlay Stats Card */}
                  {stats && (
                    <div className="absolute top-4 right-4 bg-white/90 backdrop-blur-md p-4 rounded-xl shadow-lg border border-gray-200 z-[400] max-w-xs">
                      <div className="flex justify-between items-center mb-2">
                        <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">セッション統計</h3>
                      </div>
                      <div className="space-y-2">
                        {stats.sport && (
                          <div className="pb-2 border-b border-gray-100 mb-2">
                             <p className="text-lg font-bold text-indigo-900">{stats.sport}</p>
                             <p className="text-xs text-gray-400">{stats.recordingDate}</p>
                          </div>
                        )}
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-600">距離:</span>
                          <span className="font-semibold">{stats.totalDistanceMeters}m</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-600">平均速度:</span>
                          <span className="font-semibold">{stats.averageSpeedKmh} km/h</span>
                        </div>
                        {stats.avgHeartRate && (
                          <div className="flex justify-between text-sm">
                            <span className="text-gray-600">平均心拍:</span>
                            <span className="font-semibold text-red-500">{stats.avgHeartRate} bpm</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                
                {/* Sidebar List (Visible on large screens in Map mode) */}
                <div className="hidden lg:flex flex-col w-96 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden shrink-0">
                  <div className="p-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                    <div>
                      <h3 className="font-semibold text-gray-700">移動ログ</h3>
                      <p className="text-xs text-gray-500">{points.length} points recorded</p>
                    </div>
                  </div>

                  {/* FEATURED VIDEO / SWING ANALYZER SECTION */}
                  {selectedPoint && selectedPoint.videoUrl && (
                    <div className="shrink-0 p-4 bg-slate-50 border-b border-gray-200">
                         <SwingAnalyzer 
                            point={selectedPoint} 
                            nextPoint={getNextPoint(selectedPoint.id)}
                         />
                    </div>
                  )}

                  <div className="overflow-y-auto flex-1 p-2 space-y-2">
                    {points.map((p) => (
                      <div 
                        key={p.id}
                        onClick={() => setSelectedPointId(p.id)}
                        className={`p-3 rounded-lg cursor-pointer transition-colors border relative ${selectedPointId === p.id ? 'bg-blue-50 border-blue-200 ring-1 ring-blue-300' : 'bg-white border-gray-100 hover:bg-gray-50'}`}
                      >
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-mono text-xs font-bold text-gray-500">#{p.id}</span>
                          <span className="text-xs text-gray-400">{p.timestamp.toLocaleTimeString()}</span>
                        </div>
                        <div className="flex justify-between items-end">
                          <div className="text-sm text-gray-800 truncate max-w-[150px]">{p.address}</div>
                          <div className="flex items-center space-x-2">
                            {p.videoUrl && <Video size={16} className="text-purple-500" />}
                            {p.heartRate && <span className="text-xs font-bold text-red-500">{p.heartRate} bpm</span>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {viewMode === ViewMode.STATS && stats && (
              <div className="max-w-5xl mx-auto">
                <StatsPanel stats={stats} points={points} rawHrPoints={rawHrPoints} />
              </div>
            )}

            {viewMode === ViewMode.LIST && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="p-4 font-medium text-gray-500">ID</th>
                      <th className="p-4 font-medium text-gray-500">日時</th>
                      <th className="p-4 font-medium text-gray-500">座標 (緯度, 経度)</th>
                      <th className="p-4 font-medium text-gray-500">心拍数</th>
                      <th className="p-4 font-medium text-gray-500">メディア</th>
                      <th className="p-4 font-medium text-gray-500">飛距離 (次地点まで)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {points.map((p, index) => {
                       const nextP = points[index + 1];
                       let distanceStr = "-";
                       if (nextP) {
                         const distM = calculateDistance(p.lat, p.lng, nextP.lat, nextP.lng);
                         const distY = Math.round(distM * 1.09361);
                         distanceStr = `${distY} yd`;
                       }

                       return (
                        <tr key={p.id} className="hover:bg-gray-50">
                          <td className="p-4 font-mono text-gray-600">#{p.id}</td>
                          <td className="p-4 text-gray-700">{p.timestamp.toLocaleString()}</td>
                          <td className="p-4 text-gray-600 font-mono text-xs">
                            {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                          </td>
                          <td className="p-4">
                            {p.heartRate ? (
                              <span className="inline-block px-2 py-1 bg-red-50 text-red-600 rounded-full text-xs font-bold">
                                {p.heartRate} bpm
                              </span>
                            ) : (
                              <span className="text-gray-400">-</span>
                            )}
                          </td>
                          <td className="p-4">
                             {p.videoUrl ? <Video size={16} className="text-purple-500" /> : <span className="text-gray-300">-</span>}
                          </td>
                          <td className="p-4 text-gray-700 font-medium">
                            {distanceStr !== "-" ? (
                                <div className="flex items-center space-x-1 text-blue-700">
                                   <Target size={14} />
                                   <span>{distanceStr}</span>
                                </div>
                            ) : (
                                <span className="text-gray-400">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* AI Analysis Panel - Floating Non-modal */}
        {showAnalysisModal && (
          <div className="absolute top-0 right-0 bottom-0 p-4 z-[1000] w-full md:w-[400px] pointer-events-none flex flex-col justify-end md:justify-start">
            <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[80vh] md:max-h-[90%] pointer-events-auto transition-all animate-in slide-in-from-bottom-5 md:slide-in-from-right-5 fade-in duration-300">
              <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-purple-50 to-indigo-50 shrink-0">
                <div className="flex items-center space-x-2 text-indigo-700">
                  <BrainCircuit size={18} />
                  <h3 className="font-bold text-sm">AI インサイト</h3>
                </div>
                <button 
                  onClick={() => setShowAnalysisModal(false)}
                  className="p-1 hover:bg-white/50 rounded-full transition-colors text-gray-500"
                >
                  <X size={18} />
                </button>
              </div>
              
              <div className="p-4 overflow-y-auto custom-scrollbar">
                {isAnalyzing || !aiResult ? (
                  <div className="flex flex-col items-center justify-center py-12 space-y-4">
                    <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-sm text-gray-500 animate-pulse">移動パターンを分析中...</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-100">
                      <h4 className="text-xs font-bold text-indigo-800 uppercase tracking-wide mb-2">概要</h4>
                      <p className="text-indigo-900 text-sm leading-relaxed">{aiResult.summary}</p>
                    </div>

                    <div>
                      <h4 className="text-xs font-bold text-gray-800 flex items-center mb-2">
                        <span className="w-2 h-2 bg-blue-500 rounded-full mr-2"></span> パターン分析
                      </h4>
                      <p className="text-gray-600 text-sm leading-relaxed pl-4 border-l-2 border-gray-100">{aiResult.pattern}</p>
                    </div>

                    <div>
                      <h4 className="text-xs font-bold text-gray-800 flex items-center mb-2">
                        <span className="w-2 h-2 bg-green-500 rounded-full mr-2"></span> AIからのアドバイス
                      </h4>
                      <p className="text-gray-600 text-sm leading-relaxed pl-4 border-l-2 border-gray-100">{aiResult.recommendation}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;