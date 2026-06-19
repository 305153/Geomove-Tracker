import React, { useState } from 'react';
import { Merge } from 'lucide-react';
import { MovementPoint, HeartRatePoint } from '../types';
import { parseCSV, parseHeartRateCSV, mergeHeartRateData } from '../utils/csv';

interface DataUploaderProps {
  onPointsParsed: (points: MovementPoint[], metadata?: { sport?: string, date?: string }, rawHrPoints?: HeartRatePoint[]) => void;
}

export const DataUploader: React.FC<DataUploaderProps> = ({ onPointsParsed }) => {
  const [locText, setLocText] = useState('');
  const [hrText, setHrText] = useState('');
  const [locFileName, setLocFileName] = useState('');
  const [hrFileName, setHrFileName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const handleFileRead = (file: File, callback: (text: string, name: string) => void) => {
    const reader = new FileReader();
    
    reader.onload = (event) => {
      const buffer = event.target?.result as ArrayBuffer;
      if (!buffer) return;

      let text = '';
      
      try {
        const decoderUtf8 = new TextDecoder('utf-8', { fatal: true });
        text = decoderUtf8.decode(buffer);
      } catch (e) {
        console.log("UTF-8 decoding failed, trying Shift-JIS");
        const decoderSjis = new TextDecoder('sjis');
        text = decoderSjis.decode(buffer);
      }

      if (text.includes('\uFFFD') && text.split('\uFFFD').length > 10) {
         console.log("Too many replacement chars, retrying Shift-JIS force.");
         const decoderSjis = new TextDecoder('sjis');
         text = decoderSjis.decode(buffer);
      }

      callback(text, file.name);
    };

    reader.readAsArrayBuffer(file);
  };

  const tryMergeWithOffset = (gpsPoints: MovementPoint[], hrPoints: HeartRatePoint[], offsetMs: number) => {
    const shiftedHr = hrPoints.map(p => ({
        ...p,
        timestamp: new Date(p.timestamp.getTime() + offsetMs)
    }));
    const merged = mergeHeartRateData(gpsPoints, shiftedHr);
    const count = merged.filter(p => p.heartRate !== undefined).length;
    return { count, points: merged, offset: offsetMs, shiftedHr };
  };

  const processMerge = () => {
    if (!locText) {
      alert("位置情報データファイル（GPS）をアップロードしてください。");
      return;
    }
    if (!hrText) {
      alert("心拍数データファイルをアップロードしてください。");
      return;
    }

    setIsProcessing(true);
    setTimeout(() => {
      try {
        const locPoints = parseCSV(locText);
        const hrData = parseHeartRateCSV(hrText);
        
        if (locPoints.length === 0) {
          alert("位置情報を解析できませんでした。ヘッダー（Lat, Lng, Time）を確認してください。");
          setIsProcessing(false);
          return;
        }
        if (hrData.points.length === 0) {
          alert("心拍数データを解析できませんでした。ヘッダー（Time, HR/BPM）を確認してください。\n※'Sample rate'列は無視されます。");
          setIsProcessing(false);
          return;
        }

        // Warning for sparse HR data (e.g. if only Sample Rate value was picked up by mistake)
        if (hrData.points.length < 5) {
             alert(`警告: 心拍数データが ${hrData.points.length} 件しか見つかりませんでした。フォーマットが誤解釈されている可能性があります（例: Sample rateを心拍数として読んでいるなど）。ヘッダーを確認してください。`);
        }

        const gpsStart = locPoints[0].timestamp;
        const hrStart = hrData.points[0].timestamp;

        const isSameDay = 
          gpsStart.getFullYear() === hrStart.getFullYear() &&
          gpsStart.getMonth() === hrStart.getMonth() &&
          gpsStart.getDate() === hrStart.getDate();

        let adjustedHrPoints = hrData.points;

        if (!isSameDay) {
          const gpsDayStart = new Date(gpsStart.getFullYear(), gpsStart.getMonth(), gpsStart.getDate());
          const hrDayStart = new Date(hrStart.getFullYear(), hrStart.getMonth(), hrStart.getDate());
          const diffTime = gpsDayStart.getTime() - hrDayStart.getTime();

          adjustedHrPoints = hrData.points.map(p => ({
            ...p,
            timestamp: new Date(p.timestamp.getTime() + diffTime)
          }));
        }

        // --- Smart Merge Strategy ---
        let bestResult = tryMergeWithOffset(locPoints, adjustedHrPoints, 0);
        let appliedStrategy = "直接マッチ";

        const matchThreshold = Math.max(10, locPoints.length * 0.1);

        if (bestResult.count < matchThreshold) {
            const offsetsToTry = [
                { ms: 9 * 3600 * 1000, name: "JST補正 (+9h)" },
                { ms: -9 * 3600 * 1000, name: "JST補正 (-9h)" },
            ];
            
            for (const tryOpt of offsetsToTry) {
                const res = tryMergeWithOffset(locPoints, adjustedHrPoints, tryOpt.ms);
                if (res.count > bestResult.count) {
                    bestResult = res;
                    appliedStrategy = tryOpt.name;
                }
            }
        }

        if (bestResult.count < matchThreshold) {
             const startOffset = locPoints[0].timestamp.getTime() - adjustedHrPoints[0].timestamp.getTime();
             const res = tryMergeWithOffset(locPoints, adjustedHrPoints, startOffset);
             if (res.count > bestResult.count) {
                 bestResult = res;
                 appliedStrategy = "自動調整 (開始時刻合わせ)";
             }
        }

        if (bestResult.count < matchThreshold) {
            const gpsEnd = locPoints[locPoints.length - 1].timestamp.getTime();
            const hrEnd = adjustedHrPoints[adjustedHrPoints.length - 1].timestamp.getTime();
            const endOffset = gpsEnd - hrEnd;
            const res = tryMergeWithOffset(locPoints, adjustedHrPoints, endOffset);
            if (res.count > bestResult.count) {
                bestResult = res;
                appliedStrategy = "自動調整 (終了時刻合わせ)";
             }
        }

        console.log(`Merge Result: ${appliedStrategy}, Matched: ${bestResult.count}`);

        let message = "";
        if (bestResult.count === 0) {
          message = `警告: ファイルをマージしましたが、時間が一致するデータが0件でした。\n\n` + 
                    `GPS開始: ${locPoints[0].timestamp.toLocaleTimeString()}\n` + 
                    `心拍開始(補正後): ${adjustedHrPoints[0].timestamp.toLocaleTimeString()}\n\n` +
                    `解析された心拍数データ: ${hrData.points.length}件`;
        } else {
          message = `成功！ ${locPoints.length}件の位置情報と ${bestResult.count}件の心拍数データを結合しました。`;
          if (appliedStrategy !== "直接マッチ") {
              message += `\n適用された補正: ${appliedStrategy}`;
          }
        }
        
        alert(message);

        onPointsParsed(
            bestResult.points, 
            { sport: hrData.metadata.sport, date: hrData.metadata.dateStr },
            bestResult.shiftedHr // Pass the full high-res HR data (time-shifted correctly)
        );

      } catch (e) {
        console.error(e);
        alert("マージ処理中にエラーが発生しました。コンソールを確認してください。");
      } finally {
        setIsProcessing(false);
      }
    }, 100);
  };

  return (
    <div className="w-full max-w-2xl mx-auto bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      <div className="p-8">
          <div className="space-y-8">
            <div className="text-center mb-6">
              <div className="h-16 w-16 bg-gradient-to-br from-blue-50 to-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm border border-indigo-100">
                <Merge size={32} />
              </div>
              <h3 className="text-2xl font-bold text-gray-800 mb-2">データのアップロード</h3>
              <p className="text-gray-500 max-w-md mx-auto">
                位置情報（GPS）ファイルと心拍数ファイルを別々にアップロードして、移動と身体負荷を統合・可視化します。
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Location Uploader */}
              <div className={`border-2 border-dashed rounded-xl p-6 text-center transition-all duration-200 group ${locText ? 'border-green-400 bg-green-50/50' : 'border-gray-200 hover:border-indigo-300 hover:bg-indigo-50/30'}`}>
                <div className="mb-3">
                    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold mb-2 ${locText ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>1</span>
                    <p className="font-bold text-gray-700">位置情報データ</p>
                </div>
                <p className="text-xs text-gray-400 mb-5">Lat, Lng, Timestampを含むCSV</p>
                
                <label className="cursor-pointer inline-flex items-center px-4 py-2 bg-white border border-gray-200 shadow-sm rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 hover:text-indigo-600 transition-colors">
                  {locFileName ? 'ファイルを変更' : 'CSVを選択'}
                  <input 
                    type="file" 
                    className="hidden" 
                    accept=".csv,.txt"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if(file) handleFileRead(file, (text, name) => {
                        setLocText(text);
                        setLocFileName(name);
                      });
                    }} 
                  />
                </label>
                {locFileName && (
                    <div className="mt-3 flex items-center justify-center text-xs text-green-600 font-medium bg-white/60 py-1 rounded">
                        <span className="truncate max-w-[150px]">{locFileName}</span>
                    </div>
                )}
              </div>

              {/* Heart Rate Uploader */}
              <div className={`border-2 border-dashed rounded-xl p-6 text-center transition-all duration-200 group ${hrText ? 'border-red-400 bg-red-50/50' : 'border-gray-200 hover:border-rose-300 hover:bg-rose-50/30'}`}>
                <div className="mb-3">
                    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold mb-2 ${hrText ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500'}`}>2</span>
                    <p className="font-bold text-gray-700">心拍数データ</p>
                </div>
                <p className="text-xs text-gray-400 mb-5">Timestamp, BPMを含むCSV</p>

                <label className="cursor-pointer inline-flex items-center px-4 py-2 bg-white border border-gray-200 shadow-sm rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 hover:text-rose-600 transition-colors">
                  {hrFileName ? 'ファイルを変更' : 'CSVを選択'}
                  <input 
                    type="file" 
                    className="hidden" 
                    accept=".csv,.txt"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if(file) handleFileRead(file, (text, name) => {
                        setHrText(text);
                        setHrFileName(name);
                      });
                    }} 
                  />
                </label>
                {hrFileName && (
                    <div className="mt-3 flex items-center justify-center text-xs text-red-600 font-medium bg-white/60 py-1 rounded">
                        <span className="truncate max-w-[150px]">{hrFileName}</span>
                    </div>
                )}
              </div>
            </div>

            <button
              onClick={processMerge}
              disabled={!locText || !hrText || isProcessing}
              className={`w-full py-4 rounded-xl font-bold text-white shadow-lg transition-all transform active:scale-[0.98] ${
                (!locText || !hrText) ? 'bg-gray-300 cursor-not-allowed shadow-none' : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 hover:shadow-indigo-200'
              }`}
            >
              {isProcessing ? (
                  <span className="flex items-center justify-center">
                      <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      処理中...
                  </span>
              ) : '結合して可視化する'}
            </button>
          </div>
      </div>
    </div>
  );
};