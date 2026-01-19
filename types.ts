
export interface DataRow {
  [key: string]: string | number;
}

// Updated types based on user request: Định lượng, Định tính, Danh định
export type VariableType = 'QUANTITATIVE' | 'QUALITATIVE' | 'NOMINAL';

export interface VariableConfig {
  type: VariableType;
  // Mapping from string value to numeric value (e.g., "Nam": 1, "Nữ": 0)
  values: Record<string, number>; 
}

export interface VariableStats {
  variable: string;
  mean?: number;
  sd?: number;
  n?: number;
  percentage?: number;
  type: VariableType;
  groupStats?: Record<string, { mean: number; sd: number; n: number } | { n: number; percentage: number }>;
  pValue?: number;
  testUsed?: string; // e.g., "T-test", "ANOVA", "Chi-square", "Fisher"
  testValue?: number; // The statistic value (t, F, chi2)
  testName?: string; // The symbol (t, F, χ²)
  // Regression fields
  regBeta?: number;
  regCiLower?: number;
  regCiUpper?: number;
  regVif?: number;
  regP?: number;
}

export interface ApaTableConfig {
  tableNumber: string;
  tableTitle: string;
  note: string;
}

export enum AnalysisType {
  DESCRIPTIVE = 'DESCRIPTIVE',
  GROUP_COMPARISON = 'GROUP_COMPARISON',
  REGRESSION = 'REGRESSION'
}

export interface RegressionResult {
  variable: string;
  b: number;      // Coefficient
  se: number;     // Standard Error
  beta: number;   // Standardized Coefficient
  t: number;      // T-value
  p: number;      // P-value
  ciLower: number;// 95% CI Lower
  ciUpper: number;// 95% CI Upper
  vif?: number;   // Variance Inflation Factor
}

export interface RegressionModelSummary {
  r2: number;
  adjR2: number;
  fStat: number;
  pModel: number;
  n: number;
  coefficients: RegressionResult[];
  dependentVar: string;
}
