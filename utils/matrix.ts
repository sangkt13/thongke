// Simple Matrix implementation for Linear Regression (OLS)

export class Matrix {
  rows: number;
  cols: number;
  data: number[][];

  constructor(rows: number, cols: number, data?: number[][]) {
    this.rows = rows;
    this.cols = cols;
    this.data = data || Array.from({ length: rows }, () => Array(cols).fill(0));
  }

  static fromArray(arr: number[]): Matrix {
    return new Matrix(arr.length, 1, arr.map(v => [v]));
  }

  transpose(): Matrix {
    const result = new Matrix(this.cols, this.rows);
    for (let i = 0; i < this.rows; i++) {
      for (let j = 0; j < this.cols; j++) {
        result.data[j][i] = this.data[i][j];
      }
    }
    return result;
  }

  multiply(other: Matrix): Matrix {
    if (this.cols !== other.rows) throw new Error("Matrix dimensions mismatch for multiplication");
    const result = new Matrix(this.rows, other.cols);
    for (let i = 0; i < this.rows; i++) {
      for (let j = 0; j < other.cols; j++) {
        let sum = 0;
        for (let k = 0; k < this.cols; k++) {
          sum += this.data[i][k] * other.data[k][j];
        }
        result.data[i][j] = sum;
      }
    }
    return result;
  }

  // Gaussian elimination for inverse
  inverse(): Matrix {
    if (this.rows !== this.cols) throw new Error("Matrix must be square to invert");
    const n = this.rows;
    // Create augmented matrix [A | I]
    const aug = this.data.map(row => [...row]);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        aug[i].push(i === j ? 1 : 0);
      }
    }

    // Gaussian elimination
    for (let i = 0; i < n; i++) {
      let pivot = aug[i][i];
      if (Math.abs(pivot) < 1e-10) {
          // Swap rows if pivot is 0
          let swapped = false;
          for(let k = i + 1; k < n; k++){
              if(Math.abs(aug[k][i]) > 1e-10){
                  [aug[i], aug[k]] = [aug[k], aug[i]];
                  pivot = aug[i][i];
                  swapped = true;
                  break;
              }
          }
          if(!swapped) throw new Error("Matrix is singular (not invertible) - Check for perfect multicollinearity");
      }
      
      for (let j = 0; j < 2 * n; j++) {
        aug[i][j] /= pivot;
      }
      for (let k = 0; k < n; k++) {
        if (k !== i) {
          const factor = aug[k][i];
          for (let j = 0; j < 2 * n; j++) {
            aug[k][j] -= factor * aug[i][j];
          }
        }
      }
    }

    // Extract inverse
    const result = new Matrix(n, n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        result.data[i][j] = aug[i][j + n];
      }
    }
    return result;
  }
}