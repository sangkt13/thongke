
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, BorderStyle, HeadingLevel, AlignmentType, VerticalAlign } from "docx";
import { VariableStats, ApaTableConfig, RegressionModelSummary } from "../types";

const saveAs = (blob: Blob, fileName: string) => {
  const link = document.createElement("a");
  link.href = window.URL.createObjectURL(blob);
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(link.href);
};

// --- Table Generator ---
export const generateApaDoc = async (
  stats: VariableStats[], 
  config: ApaTableConfig, 
  groupVariable?: string,
  groups?: string[],
  showRegressionCols?: boolean
) => {
  const tableRows: TableRow[] = [];

  // 1. Header Row 1 (Main Headers with merges)
  const headerCellsRow1: TableCell[] = [];
  
  // Variable
  headerCellsRow1.push(new TableCell({
      children: [new Paragraph({ text: "Biến số", font: "Times New Roman", bold: true })],
      rowSpan: 2,
      verticalAlign: VerticalAlign.BOTTOM,
      borders: { bottom: { style: BorderStyle.SINGLE, size: 4 }, top: { style: BorderStyle.SINGLE, size: 8 } },
  }));

  // Total
  headerCellsRow1.push(new TableCell({
      children: [new Paragraph({ text: "Total", alignment: AlignmentType.CENTER, font: "Times New Roman", bold: true })],
      rowSpan: 2,
      verticalAlign: VerticalAlign.BOTTOM,
      borders: { bottom: { style: BorderStyle.SINGLE, size: 4 }, top: { style: BorderStyle.SINGLE, size: 8 } },
  }));

  // Group Header (Merged)
  if (groupVariable && groups) {
      headerCellsRow1.push(new TableCell({
          children: [new Paragraph({ text: groupVariable, alignment: AlignmentType.CENTER, font: "Times New Roman", bold: true })],
          columnSpan: groups.length,
          borders: { bottom: { style: BorderStyle.SINGLE, size: 4 }, top: { style: BorderStyle.SINGLE, size: 8 } },
      }));
  }

  // Test Value
  headerCellsRow1.push(new TableCell({
      children: [new Paragraph({ text: "Test Value", alignment: AlignmentType.CENTER, font: "Times New Roman", bold: true })],
      rowSpan: 2,
      verticalAlign: VerticalAlign.BOTTOM,
      borders: { bottom: { style: BorderStyle.SINGLE, size: 4 }, top: { style: BorderStyle.SINGLE, size: 8 } },
  }));

  // P Value
  headerCellsRow1.push(new TableCell({
      children: [new Paragraph({ text: "p", alignment: AlignmentType.CENTER, font: "Times New Roman", italics: true, bold: true })],
      rowSpan: 2,
      verticalAlign: VerticalAlign.BOTTOM,
      borders: { bottom: { style: BorderStyle.SINGLE, size: 4 }, top: { style: BorderStyle.SINGLE, size: 8 } },
  }));

  // Regression Cols
  if (showRegressionCols) {
      headerCellsRow1.push(new TableCell({
          children: [new Paragraph({ text: "VIF", alignment: AlignmentType.CENTER, font: "Times New Roman", bold: true })],
          rowSpan: 2,
          verticalAlign: VerticalAlign.BOTTOM,
          borders: { bottom: { style: BorderStyle.SINGLE, size: 4 }, top: { style: BorderStyle.SINGLE, size: 8 } },
      }));
      headerCellsRow1.push(new TableCell({
          children: [new Paragraph({ text: "95% CI", alignment: AlignmentType.CENTER, font: "Times New Roman", bold: true })],
          rowSpan: 2,
          verticalAlign: VerticalAlign.BOTTOM,
          borders: { bottom: { style: BorderStyle.SINGLE, size: 4 }, top: { style: BorderStyle.SINGLE, size: 8 } },
      }));
  }

  tableRows.push(new TableRow({ children: headerCellsRow1 }));

  // 2. Header Row 2 (Sub headers for groups)
  const headerCellsRow2: TableCell[] = [];
  if (groupVariable && groups) {
      groups.forEach(group => {
          headerCellsRow2.push(new TableCell({
              children: [new Paragraph({ text: group, alignment: AlignmentType.CENTER, font: "Times New Roman" })],
              borders: { bottom: { style: BorderStyle.SINGLE, size: 4 } },
          }));
      });
      // Important: Since other cells rowSpan=2, we only add the group cells here.
      // But docx library logic typically requires defining the row fully or letting the merger handle it. 
      // In 'docx' library, if rowSpan is defined in previous row, we skip those cells in this row.
      tableRows.push(new TableRow({ children: headerCellsRow2 }));
  }

  // 3. Data Rows
  stats.forEach((stat, index) => {
    const isLastRow = index === stats.length - 1;
    const bottomBorder = isLastRow ? { style: BorderStyle.SINGLE, size: 4 } : { style: BorderStyle.NONE, size: 0, color: "auto" };
    
    const rowCells: TableCell[] = [];
    
    // Variable Name with Superscript logic
    const superscript = stat.type === 'QUANTITATIVE' ? "1" : "2";
    rowCells.push(new TableCell({
      children: [new Paragraph({ 
          children: [
              new TextRun({ text: stat.variable, font: "Times New Roman" }),
              new TextRun({ text: superscript, font: "Times New Roman", superScript: true })
          ]
      })],
      borders: { bottom: bottomBorder, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } },
    }));

    // Helper to format data
    const formatCell = (s: VariableStats, isGroup: boolean, gKey?: string) => {
        let d: any = s;
        if (isGroup && gKey && s.groupStats) d = s.groupStats[gKey];
        if (!d) return "-";
        
        if (s.type === 'QUANTITATIVE' && 'mean' in d) return `${d.mean.toFixed(2)} (${d.sd?.toFixed(2)})`;
        if ('n' in d) {
            if(isGroup) return `${d.n} (${d.percentage?.toFixed(1)}%)`;
            return `${d.n} (${d.percentage?.toFixed(1) || 100}%)`;
        }
        return "-";
    };

    // Total Data
    rowCells.push(new TableCell({
        children: [new Paragraph({ text: formatCell(stat, false), alignment: AlignmentType.CENTER, font: "Times New Roman" })],
        borders: { bottom: bottomBorder },
    }));

    // Group Data
    if (groupVariable && groups) {
      groups.forEach(group => {
        rowCells.push(new TableCell({
          children: [new Paragraph({ text: formatCell(stat, true, group), alignment: AlignmentType.CENTER, font: "Times New Roman" })],
          borders: { bottom: bottomBorder },
        }));
      });
    }

    // Test Value
    const statVal = stat.testValue ? stat.testValue.toFixed(2) : "-";
    rowCells.push(new TableCell({
      children: [new Paragraph({ text: statVal, alignment: AlignmentType.CENTER, font: "Times New Roman" })],
      borders: { bottom: bottomBorder },
    }));

    // P-value
    const pVal = stat.pValue !== undefined ? (stat.pValue < 0.001 ? "< .001" : stat.pValue.toFixed(3)) : "-";
    rowCells.push(new TableCell({
      children: [new Paragraph({ text: pVal, alignment: AlignmentType.CENTER, font: "Times New Roman" })],
      borders: { bottom: bottomBorder },
    }));

    // Regression Columns
    if (showRegressionCols) {
        rowCells.push(new TableCell({
            children: [new Paragraph({ text: stat.regVif ? stat.regVif.toFixed(2) : "-", alignment: AlignmentType.CENTER, font: "Times New Roman" })],
            borders: { bottom: bottomBorder },
        }));
        
        const ciText = (stat.regCiLower !== undefined && stat.regCiUpper !== undefined) 
            ? `[${stat.regCiLower.toFixed(2)}; ${stat.regCiUpper.toFixed(2)}]` 
            : "-";
            
        rowCells.push(new TableCell({
            children: [new Paragraph({ text: ciText, alignment: AlignmentType.CENTER, font: "Times New Roman" })],
            borders: { bottom: bottomBorder },
        }));
    }

    tableRows.push(new TableRow({ children: rowCells }));
  });

  const doc = new Document({
    sections: [{
        children: [
          new Paragraph({ text: config.tableNumber, style: "ApaTableNumber" }),
          new Paragraph({ text: config.tableTitle, style: "ApaTableTitle", spacing: { after: 200 } }),
          new Table({ rows: tableRows, width: { size: 100, type: WidthType.PERCENTAGE }, borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE }, insideHorizontal: { style: BorderStyle.NONE } } }),
          new Paragraph({ children: [new TextRun({ text: "Note. ", italics: true, font: "Times New Roman" }), new TextRun({ text: config.note, font: "Times New Roman" })], spacing: { before: 200 } }),
          new Paragraph({ 
              children: [
                  new TextRun({ text: "1", superScript: true, font: "Times New Roman" }), 
                  new TextRun({ text: " Trung bình (Độ lệch chuẩn); ", font: "Times New Roman" }),
                  new TextRun({ text: "2", superScript: true, font: "Times New Roman" }), 
                  new TextRun({ text: " Tần số (Phần trăm).", font: "Times New Roman" }),
              ] 
          })
        ],
    }],
    styles: { paragraphStyles: [
        { id: "ApaTableNumber", name: "APA Table Number", run: { bold: true, font: "Times New Roman", size: 24 }, paragraph: { spacing: { after: 120 } } },
        { id: "ApaTableTitle", name: "APA Table Title", run: { italics: true, font: "Times New Roman", size: 24 }, paragraph: { spacing: { after: 120 } } }
    ]}
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, "ket_qua_thong_ke_apa.docx");
};
