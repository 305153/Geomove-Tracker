import { MovementPoint, HeartRatePoint } from '../types';

interface ParsedHeartRateData {
  points: HeartRatePoint[];
  metadata: {
    sport?: string;
    dateStr?: string;
  };
}

const splitCsvLine = (line: string): string[] => {
  const result: string[] = [];
  let currentField = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(currentField.trim().replace(/^"|"$/g, ''));
      currentField = '';
    } else {
      currentField += char;
    }
  }
  result.push(currentField.trim().replace(/^"|"$/g, ''));
  return result;
};

const normalizeHeader = (h: string) => h.toLowerCase().trim().replace(/['".,()]/g, '');

const findColumnIndex = (headers: string[], possibleNames: string[], excludeNames: string[] = []): number => {
  const normalizedHeaders = headers.map(normalizeHeader);
  const normalizedNames = possibleNames.map(normalizeHeader);
  const normalizedExcludes = excludeNames.map(normalizeHeader);
  
  // 1. Try exact match first
  let idx = normalizedHeaders.findIndex(h => {
      if (normalizedExcludes.some(ex => h.includes(ex))) return false;
      return normalizedNames.includes(h);
  });
  if (idx !== -1) return idx;

  // 2. Try 'starts with' or contained match
  return normalizedHeaders.findIndex(h => {
    if (normalizedExcludes.some(ex => h.includes(ex))) return false;
    return normalizedNames.some(name => {
      if (name.length < 4 && h.length > name.length + 2) return false;
      return h.includes(name);
    });
  });
};

const getHeaderRowIndex = (lines: string[], keywords: string[]): number => {
  for (let i = 0; i < Math.min(lines.length, 50); i++) {
    const line = lines[i].toLowerCase();
    let matchCount = 0;
    keywords.forEach(k => {
      if (line.includes(k)) matchCount++;
    });
    if (matchCount >= 1) {
       const cols = splitCsvLine(lines[i]).map(normalizeHeader);
       const keywordMatches = keywords.some(k => cols.some(c => c.includes(k)));
       if (keywordMatches) return i;
    }
  }
  return -1;
};

const guessColumnsByContent = (lines: string[], startIndex: number) => {
  const maxRowsToCheck = 15;
  const colStats: { 
    [key: number]: { 
      min: number, max: number, isFloat: boolean, 
      isDate: number, isTime: number, 
      count: number 
    } 
  } = {};

  for(let i = startIndex; i < Math.min(lines.length, startIndex + maxRowsToCheck); i++) {
    const cols = splitCsvLine(lines[i]);
    cols.forEach((valStr, idx) => {
        if (!colStats[idx]) colStats[idx] = { min: Infinity, max: -Infinity, isFloat: false, isDate: 0, isTime: 0, count: 0 };
        
        const val = parseFloat(valStr);
        if (!isNaN(val)) {
            colStats[idx].min = Math.min(colStats[idx].min, val);
            colStats[idx].max = Math.max(colStats[idx].max, val);
            if (valStr.includes('.')) colStats[idx].isFloat = true;
        }

        if (valStr.length > 8 && (valStr.includes('-') || valStr.includes('/')) && valStr.includes(':')) {
           colStats[idx].isDate++;
        }
        if (valStr.match(/^\d{1,2}:\d{2}(:\d{2})?$/)) {
           colStats[idx].isTime++;
        }

        colStats[idx].count++;
    });
  }

  let bestLatIdx = -1;
  let bestLngIdx = -1;
  let bestTimeIdx = -1;
  let bestScore = -Infinity;

  const indices = Object.keys(colStats).map(Number);
  
  let maxDateScore = 0;
  for (const idx of indices) {
      if (colStats[idx].isDate > 0 || colStats[idx].isTime > 0) {
          const score = colStats[idx].isDate * 2 + colStats[idx].isTime;
          if (score > maxDateScore) {
              maxDateScore = score;
              bestTimeIdx = idx;
          }
      }
  }

  for (const latIdx of indices) {
      for (const lngIdx of indices) {
          if (latIdx === lngIdx) continue;
          if (latIdx === bestTimeIdx || lngIdx === bestTimeIdx) continue;
          
          const lat = colStats[latIdx];
          const lng = colStats[lngIdx];
          
          if (lat.min < -90 || lat.max > 90) continue;
          if (lng.min < -180 || lng.max > 180) continue;

          let score = 0;
          
          if (lat.isFloat) score += 5;
          if (lng.isFloat) score += 5;
          if (lat.max - lat.min > 0.0001) score += 2;
          if (lng.max - lng.min > 0.0001) score += 2;

          const latInJapan = lat.min >= 20 && lat.max <= 46;
          const lngInJapan = lng.min >= 122 && lng.max <= 154;
          
          if (latInJapan) score += 10;
          if (lngInJapan) score += 10;

          if (!lat.isFloat && (lat.max - lat.min) > 1 && (lat.max - lat.min) < 100) score -= 10;

          if (score > bestScore) {
              bestScore = score;
              bestLatIdx = latIdx;
              bestLngIdx = lngIdx;
          }
      }
  }

  return { latIdx: bestLatIdx, lngIdx: bestLngIdx, timeIdx: bestTimeIdx };
};

const extractMetadataDate = (lines: string[]): Date | null => {
  for (let i = 0; i < Math.min(lines.length, 20); i++) {
      const row = splitCsvLine(lines[i]).map(normalizeHeader);
      const dateIdx = row.findIndex(c => c === 'date' || c === '日付');
      const timeIdx = row.findIndex(c => c === 'starttime' || c === 'start time' || c === '開始時刻' || c === 'time');
      
      if (dateIdx !== -1 && i + 1 < lines.length) {
          const valRow = splitCsvLine(lines[i+1]);
          const dateStr = valRow[dateIdx];
          const timeStr = (timeIdx !== -1) ? valRow[timeIdx] : null;
          
          let datePart: Date | null = null;
          if (dateStr) {
             const parts = dateStr.match(/(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})/);
             if (parts) {
                 let y, m, d;
                 if (parts[1].length === 4) { y = +parts[1]; m = +parts[2]; d = +parts[3]; }
                 else { d = +parts[1]; m = +parts[2]; y = +parts[3]; }
                 if (y < 100) y += 2000;
                 datePart = new Date(y, m - 1, d);
             }
          }

          if (datePart && timeStr) {
              const timeParts = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
              if (timeParts) {
                  datePart.setHours(+timeParts[1], +timeParts[2], +timeParts[3] || 0);
              }
              return datePart;
          }
          if (datePart) return datePart;
      }
  }

  const dateLine = lines.slice(0, 20).find(l => l.match(/^(?:date|日付)[:\s]/i));
  if (dateLine) {
    const dateString = dateLine.match(/\d{2,4}[-/]\d{1,2}[-/]\d{1,4}/)?.[0];
    if (dateString) return new Date(dateString);
  }

  return null;
};

const extractMetadata = (lines: string[]): { sport?: string, dateStr?: string } => {
  const meta: { sport?: string, dateStr?: string } = {};
  const headerIdx = lines.findIndex(l => l.toLowerCase().startsWith('name,sport'));
  if (headerIdx !== -1 && headerIdx + 1 < lines.length) {
    const headers = splitCsvLine(lines[headerIdx]).map(normalizeHeader);
    const values = splitCsvLine(lines[headerIdx + 1]);
    
    if (values.length > 0) {
      const sportIdx = headers.indexOf('sport');
      if (sportIdx !== -1 && values[sportIdx]) meta.sport = values[sportIdx];

      const dateIdx = headers.indexOf('date');
      if (dateIdx !== -1 && values[dateIdx]) meta.dateStr = values[dateIdx];
    }
  }
  return meta;
};

const parseDateFromRow = (cols: string[], timeIdx: number, baseDate: Date | null): Date => {
  const cell = cols[timeIdx];
  if (!cell) return new Date(NaN);

  if (cell.match(/^\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?$/)) {
    const parts = cell.split(':');
    const h = parseInt(parts[0]);
    const m = parseInt(parts[1]);
    const s = parseFloat(parts[2] || '0');
    
    const referenceDate = baseDate ? new Date(baseDate) : new Date();
    
    if (!baseDate) {
      referenceDate.setHours(h, m, Math.floor(s), (s % 1) * 1000);
      return referenceDate;
    }
    const secondsFromStart = h * 3600 + m * 60 + s;
    return new Date(referenceDate.getTime() + secondsFromStart * 1000);
  }

  if (cell.match(/^\d+(\.\d+)?$/)) {
    const val = parseFloat(cell);
    if (val > 946684800) return new Date(val * 1000); 
    if (val > 30000 && val < 80000) { 
        const excelBase = new Date(Date.UTC(1899, 11, 30));
        return new Date(excelBase.getTime() + val * 86400 * 1000);
    }
    if (baseDate) return new Date(baseDate.getTime() + val * 1000);
  }

  let timestamp = new Date(cell);
  if (!isNaN(timestamp.getTime())) return timestamp;

  return new Date(NaN);
};

export const parseCSV = (csvText: string): MovementPoint[] => {
  let text = csvText.trim();
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = text.split(/\r\n|\n|\r/);
  const points: MovementPoint[] = [];
  if (lines.length === 0) return [];

  const keywords = ['lat', '緯度', 'lng', 'lon', '经度'];
  let headerRowIndex = getHeaderRowIndex(lines, keywords);
  
  let latIdx = -1;
  let lngIdx = -1;
  let timeIdx = -1;
  let hrIdx = -1;
  let addrIdx = -1;
  let idIdx = -1;

  if (headerRowIndex !== -1) {
    const headerLine = lines[headerRowIndex];
    const headers = splitCsvLine(headerLine);
    console.log("Detected headers:", headers);

    latIdx = findColumnIndex(headers, ['lat', 'latitude', '緯度']);
    lngIdx = findColumnIndex(headers, ['lng', 'lon', 'longitude', '经度', '経度']);
    timeIdx = findColumnIndex(headers, ['time', 'date', '日時', 'timestamp', 'start']);
    hrIdx = findColumnIndex(headers, ['hr', 'bpm', 'heart', '心拍', 'pulse'], ['sample']); // Explicitly exclude sample
    addrIdx = findColumnIndex(headers, ['address', '住所', 'location']);
    idIdx = findColumnIndex(headers, ['id', '番号', 'index', 'no']);
  }

  let suspicious = false;
  if (latIdx !== -1 && lngIdx !== -1) {
      const testRowIdx = headerRowIndex + 1;
      if (testRowIdx < lines.length) {
          const cols = splitCsvLine(lines[testRowIdx]);
          const latVal = parseFloat(cols[latIdx]);
          if (!isNaN(latVal) && Math.abs(latVal) <= 10 && Number.isInteger(latVal)) {
              suspicious = true;
          }
      }
  }

  if (latIdx === -1 || lngIdx === -1 || suspicious) {
    console.log("Headers missing or suspicious. Attempting content-based column detection...");
    const startScan = headerRowIndex !== -1 ? headerRowIndex + 1 : 0;
    const guessed = guessColumnsByContent(lines, startScan);
    if (guessed.latIdx !== -1 && guessed.lngIdx !== -1) {
       latIdx = guessed.latIdx;
       lngIdx = guessed.lngIdx;
       if (guessed.timeIdx !== -1) timeIdx = guessed.timeIdx; 
       console.log(`Guessed Lat/Lng indices: ${latIdx}, ${lngIdx}. Time Index: ${timeIdx}`);
    }
  }

  if (latIdx === -1 || lngIdx === -1) {
    console.warn("Could not detect Lat/Lng columns.");
    return [];
  }

  const baseDate = extractMetadataDate(lines);
  const defaultBaseTime = baseDate ? baseDate.getTime() : new Date().setHours(12,0,0,0);
  const startRow = headerRowIndex !== -1 ? headerRowIndex + 1 : 0;

  for (let i = startRow; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    
    const cols = splitCsvLine(line);
    if (cols[latIdx] === undefined || cols[lngIdx] === undefined) continue;

    const lat = parseFloat(cols[latIdx]);
    const lng = parseFloat(cols[lngIdx]);
    
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        continue;
    }

    let timestamp = new Date();
    if (timeIdx !== -1) {
      timestamp = parseDateFromRow(cols, timeIdx, baseDate); 
    }
    
    if (timeIdx === -1 || isNaN(timestamp.getTime())) {
        timestamp = new Date(defaultBaseTime + (i - startRow) * 1000);
    }

    const id = (idIdx !== -1 && !isNaN(parseInt(cols[idIdx]))) ? parseInt(cols[idIdx]) : i;
    const address = addrIdx !== -1 ? cols[addrIdx] : '';
    const hr = hrIdx !== -1 ? parseFloat(cols[hrIdx]) : undefined;

    points.push({
      id,
      lat,
      lng,
      timestamp,
      address,
      originalIndex: i,
      heartRate: !isNaN(Number(hr)) ? Number(hr) : undefined
    });
  }

  return points.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
};

export const parseHeartRateCSV = (csvText: string): ParsedHeartRateData => {
  let text = csvText.trim();
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  
  const lines = text.split(/\r\n|\n|\r/);
  const hrPoints: HeartRatePoint[] = [];
  
  if (lines.length === 0) return { points: [], metadata: {} };

  const metadata = extractMetadata(lines);
  const baseDate = extractMetadataDate(lines);

  let bestHeaderRowIndex = -1;
  let bestScore = -Infinity;

  const timeKeywords = ['time', 'timestamp', 'date', 'duration', '日時'];
  const hrKeywords = ['bpm', 'hr', 'heart', '心拍', 'pulse']; // Removed 'rate' completely

  for (let i = 0; i < Math.min(lines.length, 50); i++) {
    const lineLower = lines[i].toLowerCase();
    const headers = splitCsvLine(lines[i]);
    const tIdx = findColumnIndex(headers, timeKeywords);
    
    // Explicitly scan for HR column that is NOT "sample rate"
    let hIdx = -1;
    for (let k = 0; k < headers.length; k++) {
        const h = normalizeHeader(headers[k]);
        if (h.includes('sample')) continue; // Skip sample rate
        if (hrKeywords.some(kw => h.includes(kw))) {
            hIdx = k;
            break;
        }
    }

    if (tIdx !== -1 && hIdx !== -1) {
      let score = 0;
      
      if (lineLower.includes('sample rate')) {
          score += 50; 
      }

      if (!lineLower.includes('sample rate') && (lineLower.includes('average') || lineLower.includes('total') || lineLower.includes('max'))) {
          score -= 50; 
      }

      if (i + 1 < lines.length) {
        const nextRowCols = splitCsvLine(lines[i+1]);
        if (nextRowCols[hIdx]) {
           const hrVal = parseFloat(nextRowCols[hIdx]);
           if (!isNaN(hrVal) && hrVal > 30 && hrVal < 250) {
             score += 30;
           }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestHeaderRowIndex = i;
      }
    }
  }
  
  if (bestHeaderRowIndex === -1) {
    return { points: [], metadata };
  }

  const headerLine = lines[bestHeaderRowIndex];
  const headers = splitCsvLine(headerLine);

  const timeIdx = findColumnIndex(headers, timeKeywords);
  
  // Re-run explicit finding logic to ensure we get the right index
  let hrIdx = -1;
  for (let k = 0; k < headers.length; k++) {
      const h = normalizeHeader(headers[k]);
      if (h.includes('sample')) continue;
      if (hrKeywords.some(kw => h.includes(kw))) {
          hrIdx = k;
          break;
      }
  }

  if (timeIdx === -1 || hrIdx === -1) return { points: [], metadata };

  for (let i = bestHeaderRowIndex + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = splitCsvLine(line);
    
    if (cols[timeIdx] === undefined || cols[hrIdx] === undefined) continue;

    const timestamp = parseDateFromRow(cols, timeIdx, baseDate);
    const hr = parseFloat(cols[hrIdx]);

    if (!isNaN(timestamp.getTime()) && !isNaN(hr)) {
      hrPoints.push({ timestamp, heartRate: hr });
    }
  }

  return { 
    points: hrPoints.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()),
    metadata
  };
};

export const mergeHeartRateData = (movementPoints: MovementPoint[], hrPoints: HeartRatePoint[]): MovementPoint[] => {
  if (hrPoints.length === 0 || movementPoints.length === 0) return movementPoints;
  
  const sortedMove = [...movementPoints].sort((a,b) => a.timestamp.getTime() - b.timestamp.getTime());
  const sortedHr = [...hrPoints].sort((a,b) => a.timestamp.getTime() - b.timestamp.getTime());
  
  // Initialize mergedPoints with existing data
  const mergedPoints = sortedMove.map(p => ({ ...p, heartRate: undefined as number | undefined }));
  const threshold = 15000; // 15 seconds allowed gap

  let moveIndex = 0;

  // NEAREST NEIGHBOR LOGIC:
  // For each HR point, find the nearest GPS point.
  // This ensures that if we have a GPS point at 10:00:00, we find the HR closest to 10:00:00.
  // We do NOT prioritize Max value here anymore, respecting the "heart rate at that time" requirement.
  
  // We iterate through GPS points and find the closest HR for each (more logical for "Map Points" perspective)
  let hrIndex = 0;
  for (let i = 0; i < mergedPoints.length; i++) {
      const gpsTime = mergedPoints[i].timestamp.getTime();
      
      let bestHrVal: number | undefined = undefined;
      let minDiff = Infinity;

      // Scan HR points window
      // Start from previous hrIndex to optimize
      while(hrIndex < sortedHr.length && sortedHr[hrIndex].timestamp.getTime() < gpsTime - threshold) {
          hrIndex++;
      }

      // Check points in valid window
      for (let j = hrIndex; j < sortedHr.length; j++) {
          const hrTime = sortedHr[j].timestamp.getTime();
          const diff = Math.abs(hrTime - gpsTime);
          
          if (diff > threshold) {
              // If we went past the window, break (since sorted)
              if (hrTime > gpsTime) break; 
              continue;
          }

          if (diff < minDiff) {
              minDiff = diff;
              bestHrVal = sortedHr[j].heartRate;
          }
      }

      if (bestHrVal !== undefined) {
          mergedPoints[i].heartRate = bestHrVal;
      }
  }

  return mergedPoints;
};