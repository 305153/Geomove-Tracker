import { GoogleGenAI, Type } from '@google/genai';
import { MovementPoint, MovementStats, AiAnalysisResult } from '../types';

export const analyzeMovement = async (points: MovementPoint[], stats: MovementStats): Promise<AiAnalysisResult> => {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("API Key is missing. Please set VITE_GEMINI_API_KEY.");
  }

  const ai = new GoogleGenAI({ apiKey });

  // Prepare a summarized dataset to avoid token limits if many points
  // We take every Nth point if list is too long, but keep start/end
  const sampleSize = 50;
  const step = Math.ceil(points.length / sampleSize);
  const sampledPoints = points.filter((_, index) => index % step === 0 || index === points.length - 1).map(p => ({
    time: p.timestamp.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }), // JST formatted string
    lat: p.lat,
    lng: p.lng,
    addr: p.address,
    hr: p.heartRate // Include Heart Rate for correlation analysis
  }));

  const prompt = `
    以下の移動データ（緯度・経度・タイムスタンプ・心拍数）を分析してください。
    ユーザーはスポーツ（ゴルフ、ランニングなど）や散策を記録しています。
    
    【重要：Explainable AI (説明可能性) の観点】
    分析結果には、必ずその判断の根拠となる「具体的な時刻」や「心拍数・速度の数値」を引用してください。
    抽象的な感想（例：「後半疲れが見えます」）だけで終わらせず、証拠（例：「**14:30頃に心拍数が160bpmを超えた後、速度が低下しているため**、後半に疲れが見えます」）を提示してください。
    
    分析の焦点:
    **「位置情報（移動）」と「心拍数（身体負荷）」の相関関係**
    
    ※注意: タイムスタンプは日本時間 (JST) です。
    
    統計データ:
    総移動距離: ${stats.totalDistanceMeters} メートル
    総時間: ${stats.totalTimeSeconds} 秒
    平均速度: ${stats.averageSpeedKmh} km/h
    平均心拍数: ${stats.avgHeartRate ? stats.avgHeartRate + ' bpm' : 'データなし'}
    最大心拍数: ${stats.maxHeartRate ? stats.maxHeartRate + ' bpm' : 'データなし'}
    
    サンプリングされたデータポイント (時系列):
    ${JSON.stringify(sampledPoints)}
    
    以下のJSON形式でレスポンスを生成してください。**言語は必ず日本語でお願いします**。
    
    出力フォーマット:
    1. "summary": アクティビティの全体像。具体的な数値（平均心拍や総距離）を引用しながら要約してください。
    2. "pattern": 具体的な場面における移動と心拍数の連動性。「XX時XX分頃、〇〇地点にて〜」のように、特定のデータポイントを指し示して説明してください。
    3. "recommendation": データに基づいた改善点。ここでも「最大心拍がXXだったので」のように数値を根拠にアドバイスしてください。
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            pattern: { type: Type.STRING },
            recommendation: { type: Type.STRING },
          },
          required: ['summary', 'pattern', 'recommendation'],
        }
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from AI");
    
    return JSON.parse(text) as AiAnalysisResult;
  } catch (error) {
    console.error("AI Analysis failed:", error);
    throw new Error("Failed to analyze movement data.");
  }
};