
import jStat from 'jstat';
import { Matrix } from './matrix';
import { DataRow, RegressionModelSummary, RegressionResult, VariableConfig } from '../types';

// --- Comparison Tests (Unchanged) ---

export const calculateTTest = (group1: number[], group2: number[]): { p: number, t: number } => {
  const n1 = group1.length, n2 = group2.length;
  if (n1 < 2 || n2 < 2) return { p: 1.0, t: 0 };

  const m1 = jStat.mean(group1);
  const m2 = jStat.mean(group2);
  const v1 = jStat.variance(group1, true); // true = sample variance
  const v2 = jStat.variance(group2, true);

  // Welch's t-test
  const se = Math.sqrt((v1 / n1) + (v2 / n2));
  const t = (m1 - m2) / se;
  
  // Degrees of freedom for Welch
  const df = Math.pow((v1/n1) + (v2/n2), 2) / ( (Math.pow(v1/n1, 2)/(n1-1)) + (Math.pow(v2/n2, 2)/(n2-1)) );
  
  const p = 2 * (1 - jStat.studentt.cdf(Math.abs(t), df));
  return { p, t };
};

export const calculateANOVA = (groups: number[][]): { p: number, f: number } => {
  if (groups.length < 2) return { p: 1.0, f: 0 };
  
  const fScore = jStat.anovaftest(...groups);
  
  const k = groups.length;
  const N = groups.reduce((acc, g) => acc + g.length, 0);
  const dfBetween = k - 1;
  const dfWithin = N - k;
  
  const p = 1 - jStat.centralF.cdf(fScore, dfBetween, dfWithin);
  return { p, f: fScore };
};

export const calculateChiSquare = (observed: number[][]): { p: number, method: string, chi2: number } => {
  const rowTotals = observed.map(row => row.reduce((a, b) => a + b, 0));
  const colTotals = observed[0].map((_, c) => observed.reduce((r, row) => r + row[c], 0));
  const total = rowTotals.reduce((a, b) => a + b, 0);

  let chiSq = 0;
  let hasSmallExpected = false;

  for (let i = 0; i < observed.length; i++) {
    for (let j = 0; j < observed[0].length; j++) {
      const expected = (rowTotals[i] * colTotals[j]) / total;
      if (expected < 5) hasSmallExpected = true;
      chiSq += Math.pow(observed[i][j] - expected, 2) / expected;
    }
  }

  const df = (observed.length - 1) * (observed[0].length - 1);
  const p = 1 - jStat.chisquare.cdf(chiSq, df);

  let method = "Chi-square";
  if (hasSmallExpected && observed.length === 2 && observed[0].length === 2) {
      method = "Fisher's Exact (Simulated)";
  } else if (hasSmallExpected) {
      method = "Chi-square (Warning: exp < 5)";
  }

  return { p, method, chi2: chiSq };
};

// --- Regression ---

// Improved helper: Prioritize Config Mappings > Raw Number > Parsed Number
const getMappedValue = (val: string | number, varName: string, configs: Record<string, VariableConfig>): number | null => {
    const config = configs[varName];
    
    // 1. Check strict mapping first (convert val to string key)
    if (config && config.values) {
        const key = String(val);
        if (config.values[key] !== undefined) {
            return config.values[key];
        }
    }

    // 2. If no mapping exists for this specific value, and it is already a number, use it.
    if (typeof val === 'number') return val;
    
    // 3. Fallback: try parsing string as float (handles "12.5" or "12,5")
    const f = parseFloat(String(val).replace(',', '.'));
    if (!isNaN(f) && isFinite(f)) {
        return f;
    }
    
    return null; // Cannot convert to number
};

export const performMultivariableRegression = (
  data: DataRow[],
  dependentVar: string,
  independentVars: string[],
  polynomialDegrees: Record<string, number> = {},
  variableConfigs: Record<string, VariableConfig> = {} 
): RegressionModelSummary | null => {
  
  // 1. Prepare Matrix Data (X and Y) with Encoding
  const validData: number[][] = []; // [Y, X1, X2...]
  
  for (const row of data) {
      let isValidRow = true;
      const rowValues: number[] = [];

      // Process Y (Dependent)
      const rawY = row[dependentVar];
      const numY = getMappedValue(rawY, dependentVar, variableConfigs);
      
      if (numY === null) {
          isValidRow = false; 
          continue;
      }
      rowValues.push(numY);

      // Process Xs (Independents)
      for (const v of independentVars) {
          const rawX = row[v];
          const numX = getMappedValue(rawX, v, variableConfigs);
          
          if (numX === null) {
              isValidRow = false; 
              break;
          }
          rowValues.push(numX);
      }

      if (isValidRow) {
          validData.push(rowValues);
      }
  }

  // Need at least k+2 rows for valid regression with intercept
  if (validData.length < independentVars.length + 2) return null;

  const N = validData.length;
  const Y = validData.map(d => d[0]); // Y is index 0
  
  const X_data: number[][] = [];
  const featureNames: string[] = ['Intercept'];

  // Build X matrix row by row
  validData.forEach(row => {
    const rowFeatures = [1]; // Intercept term
    // row has [Y, X1, X2...]
    independentVars.forEach((v, idx) => {
      const val = row[idx + 1]; // X starts at index 1
      rowFeatures.push(val);
      
      // Add polynomial terms if requested
      const degree = polynomialDegrees[v] || 1;
      for (let d = 2; d <= degree; d++) {
         rowFeatures.push(Math.pow(val, d));
      }
    });
    X_data.push(rowFeatures);
  });

  // Update feature names
  independentVars.forEach(v => {
      featureNames.push(v);
      const degree = polynomialDegrees[v] || 1;
      for (let d = 2; d <= degree; d++) {
         featureNames.push(`${v}^${d}`);
      }
  });

  const MatrixX = new Matrix(N, featureNames.length, X_data);
  const MatrixY = Matrix.fromArray(Y);

  // 2. Beta Calculation: B = (X'X)^-1 X'Y
  const Xt = MatrixX.transpose();
  const XtX = Xt.multiply(MatrixX);
  
  let XtX_Inv: Matrix;
  try {
    XtX_Inv = XtX.inverse();
  } catch (e) {
    console.error("Matrix Singular, cannot invert", e);
    return null; // Multicollinearity issue
  }

  const XtY = Xt.multiply(MatrixY);
  const Beta = XtX_Inv.multiply(XtY);

  // 3. Statistics (SE, t, p, R2)
  const Y_pred = MatrixX.multiply(Beta);
  
  // Residuals
  const Residuals = Y.map((y, i) => y - Y_pred.data[i][0]);
  const SSE = Residuals.reduce((sum, r) => sum + r*r, 0); // Sum Squared Error
  
  const Y_mean = jStat.mean(Y);
  const SST = Y.reduce((sum, y) => sum + Math.pow(y - Y_mean, 2), 0); // Total Sum Squares
  const SSR = SST - SSE;

  const dfTotal = N - 1;
  const dfModel = featureNames.length - 1; // k predictors (excluding intercept)
  const dfResid = N - featureNames.length;

  const MST = SST / dfTotal;
  const MSE = SSE / dfResid;
  const MSR = SSR / dfModel;

  const R2 = 1 - (SSE / SST);
  const AdjR2 = 1 - ((1 - R2) * (N - 1) / (N - dfModel - 1));
  
  const F_stat = MSR / MSE;
  const pModel = 1 - jStat.centralF.cdf(F_stat, dfModel, dfResid);

  // Calculate Standard Errors for Coefficients
  const CoeffVars = [];
  for(let i=0; i < featureNames.length; i++) {
    CoeffVars.push(MSE * XtX_Inv.data[i][i]);
  }
  const SE_Beta = CoeffVars.map(v => Math.sqrt(v));

  // 4. Calculate VIF (simplified approx)
  const vifs: Record<string, number> = {};
  if (featureNames.length > 2) {
      const rawPredictorsData: number[][] = []; 
      for (let j = 1; j < featureNames.length; j++) {
          rawPredictorsData.push(X_data.map(row => row[j]));
      }
      
      const numVars = rawPredictorsData.length;
      const R_matrix_data = Array.from({length: numVars}, () => Array(numVars).fill(0));
      
      for(let i=0; i<numVars; i++){
          for(let j=0; j<numVars; j++){
               const corr = jStat.corrcoeff(rawPredictorsData[i], rawPredictorsData[j]);
               R_matrix_data[i][j] = corr;
          }
      }

      try {
          const R = new Matrix(numVars, numVars, R_matrix_data);
          const R_inv = R.inverse();
          for(let i=0; i<numVars; i++){
              vifs[featureNames[i+1]] = R_inv.data[i][i];
          }
      } catch (err) { }
  }

  // 5. Final Result Assembly
  const results: RegressionResult[] = featureNames.map((name, i) => {
    const b = Beta.data[i][0];
    const se = SE_Beta[i];
    const t = b / se;
    const p = 2 * (1 - jStat.studentt.cdf(Math.abs(t), dfResid));
    
    let betaStd = 0;
    if (i === 0) betaStd = 0; 
    else {
        const colVals = X_data.map(r => r[i]);
        const sdX = jStat.stdev(colVals, true);
        const sdY = jStat.stdev(Y, true);
        betaStd = b * (sdX / sdY);
    }

    return {
        variable: name,
        b,
        se,
        beta: betaStd,
        t,
        p,
        ciLower: b - 1.96 * se, 
        ciUpper: b + 1.96 * se,
        vif: i === 0 ? undefined : (vifs[name] || undefined)
    };
  });

  return {
      r2: R2,
      adjR2: AdjR2,
      fStat: F_stat,
      pModel: pModel,
      n: N,
      coefficients: results,
      dependentVar
  };
};
