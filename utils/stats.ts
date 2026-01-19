
import { DataRow, VariableStats, VariableType, VariableConfig } from '../types';
import { calculateTTest, calculateANOVA, calculateChiSquare } from './statsTest';

// Helper to check if a string is numeric (handles both dot and comma decimals)
const isNumericString = (str: any) => {
  if (typeof str !== 'string') return typeof str === 'number';
  const normalized = str.trim().replace(',', '.');
  return !isNaN(parseFloat(normalized)) && isFinite(Number(normalized));
};

// Helper to convert raw value to number based on config
const getValue = (raw: string | number, config?: VariableConfig): number | null => {
  if (typeof raw === 'number') return raw;
  if (config && config.values && config.values[raw] !== undefined) {
    return config.values[raw];
  }
  if (isNumericString(raw)) {
     return parseFloat(String(raw).replace(',', '.'));
  }
  return null;
};

// Calculate Mean
export const calculateMean = (data: number[]): number => {
  if (data.length === 0) return 0;
  const sum = data.reduce((a, b) => a + b, 0);
  return sum / data.length;
};

// Calculate Standard Deviation
export const calculateSD = (data: number[]): number => {
  if (data.length <= 1) return 0;
  const mean = calculateMean(data);
  const squareDiffs = data.map((value) => Math.pow(value - mean, 2));
  const avgSquareDiff = squareDiffs.reduce((a, b) => a + b, 0) / (data.length - 1); // Sample SD
  return Math.sqrt(avgSquareDiff);
};

// Parse CSV/TSV Text to JSON
export const parseCSV = (text: string): DataRow[] => {
  const lines = text.trim().split('\n').filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const firstLine = lines[0];
  const isTabDelimited = firstLine.includes('\t');
  const delimiter = isTabDelimited ? '\t' : ',';

  const headers = firstLine.split(delimiter).map(h => h.trim());
  const result: DataRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const currentLine = lines[i].split(delimiter).map(c => c.trim());
    if (currentLine.length > 0) {
      const obj: DataRow = {};
      headers.forEach((header, index) => {
        let val = currentLine[index] || "";
        // Try to auto-convert obvious numbers, but keep string if ambiguous
        if (isNumericString(val)) {
            if (typeof val === 'string' && isTabDelimited) {
                obj[header] = parseFloat(val.replace(',', '.'));
            } else {
                obj[header] = parseFloat(val as string);
            }
        } else {
            obj[header] = val;
        }
      });
      result.push(obj);
    }
  }
  return result;
};

// Main Analysis Function
export const analyzeData = (
  data: DataRow[],
  targetVariables: string[],
  variableConfigs: Record<string, VariableConfig>, // Replaces simple VariableType map
  groupVariable?: string
): VariableStats[] => {
  const results: VariableStats[] = [];

  targetVariables.forEach(variable => {
    // 1. Determine Type from Config or Auto-detect
    const config = variableConfigs[variable];
    let type: VariableType = config?.type || 'QUANTITATIVE';
    
    // Auto-detect if no config
    if (!config) {
        const rawValues = data.map(d => d[variable]);
        const numericValues = rawValues.filter(v => typeof v === 'number') as number[];
        // If mostly numbers, default to Quantitative, else Nominal
        const isLikelyContinuous = numericValues.length > 0 && numericValues.length > rawValues.length * 0.8;
        type = isLikelyContinuous ? 'QUANTITATIVE' : 'NOMINAL';
    }

    const isQuantitative = type === 'QUANTITATIVE';

    // 2. Prepare Data (Apply Mappings)
    // For Quantitative: map text -> number. For Categorical: keep raw or map if needed for internal logic (but usually n/%)
    const rawValuesAll = data.map(d => d[variable]);
    
    // Overall Stats
    const overallStats: any = {};
    
    if (isQuantitative) {
        // Convert all to numbers using mapping if available
        const numericValues = rawValuesAll
            .map(v => getValue(v, config))
            .filter(v => v !== null) as number[];
            
        overallStats.mean = calculateMean(numericValues);
        overallStats.sd = calculateSD(numericValues);
        overallStats.n = numericValues.length;
    } else {
        // Qualitative / Nominal
        overallStats.n = rawValuesAll.length;
        overallStats.percentage = 100;
    }

    if (!groupVariable) {
      results.push({
        variable,
        type,
        ...overallStats
      });
    } else {
      // Group Comparison
      const groups = [...new Set(data.map(d => String(d[groupVariable])))].sort();
      const groupStats: Record<string, any> = {};
      let pValue = 1.0;
      let testUsed = "";
      let testValue = 0;
      let testName = "";

      // Group Data Collection
      // Store arrays of values for testing
      const groupNumericArrays: number[][] = []; 
      const groupRawArrays: any[][] = [];

      groups.forEach(group => {
        const groupData = data.filter(d => String(d[groupVariable]) === group);
        const groupRawValues = groupData.map(d => d[variable]);
        groupRawArrays.push(groupRawValues);

        if (isQuantitative) {
           const nums = groupRawValues
                .map(v => getValue(v, config))
                .filter(v => v !== null) as number[];
           
           groupNumericArrays.push(nums);
           
           groupStats[group] = {
             mean: calculateMean(nums),
             sd: calculateSD(nums),
             n: nums.length
           };
        } else {
           // Categorical
           let count = groupRawValues.length; 
           groupStats[group] = {
             n: count,
             percentage: (count / data.length) * 100 
           };
        }
      });

      // --- RUN TESTS ---
      if (isQuantitative) {
          if (groups.length === 2) {
              const tRes = calculateTTest(groupNumericArrays[0], groupNumericArrays[1]);
              pValue = tRes.p;
              testValue = tRes.t;
              testUsed = "T-test";
              testName = "t";
          } else if (groups.length > 2) {
              const fRes = calculateANOVA(groupNumericArrays);
              pValue = fRes.p;
              testValue = fRes.f;
              testUsed = "ANOVA";
              testName = "F";
          }
      } else {
          // Categorical -> Chi-Square
          // We use raw values (strings) for Chi-square, mapping doesn't affect counts
          const allValues = [...new Set(data.map(d => d[variable]))];
          const observed: number[][] = [];
          
          allValues.forEach(val => {
              const rowCounts: number[] = [];
              groups.forEach(group => {
                  const count = data.filter(d => String(d[groupVariable]) === group && d[variable] === val).length;
                  rowCounts.push(count);
              });
              observed.push(rowCounts);
          });
          
          if (observed.length >= 2 && observed[0].length >= 2) {
              const res = calculateChiSquare(observed);
              pValue = res.p;
              testUsed = res.method;
              testValue = res.chi2;
              testName = "χ²";
          } else {
              testUsed = "N/A";
              pValue = 1.0;
              testName = "-";
          }
      }

      results.push({
        variable,
        type,
        groupStats,
        pValue,
        testUsed,
        testValue,
        testName,
        ...overallStats 
      });
    }
  });

  return results;
};
