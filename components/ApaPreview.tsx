
import React from 'react';
import { VariableStats, ApaTableConfig } from '../types';

interface ApaPreviewProps {
  stats: VariableStats[];
  config: ApaTableConfig;
  groupVariable?: string;
  groups?: string[];
  showRegressionCols?: boolean;
}

const ApaPreview: React.FC<ApaPreviewProps> = ({ stats, config, groupVariable, groups, showRegressionCols }) => {
  
  // Helper to render value based on type
  const renderCellData = (stat: VariableStats, isGroup = false, groupKey?: string) => {
    let data: any = stat;
    if (isGroup && groupKey && stat.groupStats) {
      data = stat.groupStats[groupKey];
    }
    
    if (!data) return "-";

    // Check for Mean (Quantitative) vs N (Qualitative/Nominal)
    if (stat.type === 'QUANTITATIVE' && 'mean' in data) {
       return `${data.mean.toFixed(2)} (${data.sd?.toFixed(2)})`;
    } else if ('n' in data) {
        if (isGroup) {
           return `${data.n} (${data.percentage?.toFixed(1)}%)`; 
        }
        return `${data.n} (${data.percentage?.toFixed(1) || '100'}%)`;
    }
    return "-";
  };

  return (
    <div className="bg-white p-8 shadow-lg border border-gray-200 max-w-5xl mx-auto my-6 font-apa">
      {/* Table Number */}
      <div className="font-bold text-lg mb-1">{config.tableNumber}</div>
      
      {/* Table Title */}
      <div className="italic text-lg mb-4">{config.tableTitle}</div>

      {/* The Table */}
      <table className="w-full border-collapse text-left text-base">
        <thead>
          {/* Top Header Row */}
          <tr className="border-t-2 border-black">
            <th rowSpan={2} className="py-2 pr-4 align-bottom border-b border-black">Biến số</th>
            <th rowSpan={2} className="py-2 px-4 text-center align-bottom border-b border-black">Total</th>
            
            {groupVariable && groups && (
               <th colSpan={groups.length} className="py-2 px-4 text-center border-b border-black">{groupVariable}</th>
            )}
            
            <th rowSpan={2} className="py-2 px-4 text-center align-bottom border-b border-black">Test Value</th>
            <th rowSpan={2} className="py-2 px-4 text-center align-bottom border-b border-black italic">p</th>
            
            {showRegressionCols && (
              <>
                 <th rowSpan={2} className="py-2 px-4 text-center align-bottom border-b border-black">VIF</th>
                 <th rowSpan={2} className="py-2 px-4 text-center align-bottom border-b border-black">95% CI</th>
              </>
            )}
          </tr>
          
          {/* Sub Header Row for Groups */}
          <tr className="border-b border-black">
             {groupVariable && groups && groups.map(g => (
               <th key={g} className="py-2 px-4 text-center font-normal">{g}</th>
             ))}
          </tr>
        </thead>
        
        <tbody className="border-b-2 border-black">
          {stats.map((stat, idx) => {
             // Determine superscript based on type
             const superscript = stat.type === 'QUANTITATIVE' ? '1' : '2';
             
             return (
              <tr key={idx} className="border-none hover:bg-gray-50">
                <td className="py-2 pr-4">
                  {stat.variable}<sup>{superscript}</sup>
                </td>
                
                {/* Total */}
                <td className="py-2 px-4 text-center">
                   {renderCellData(stat)}
                </td>

                {/* Groups */}
                {groupVariable && groups && groups.map(g => (
                   <td key={g} className="py-2 px-4 text-center">
                      {renderCellData(stat, true, g)}
                   </td>
                ))}

                {/* Test Value */}
                <td className="py-2 px-4 text-center">
                    {stat.testValue ? stat.testValue.toFixed(2) : "-"}
                </td>

                {/* P Value (Bivariate) */}
                <td className="py-2 px-4 text-center">
                  {stat.pValue !== undefined 
                      ? (stat.pValue < 0.001 ? "< .001" : stat.pValue.toFixed(3)) 
                      : "-"}
                </td>

                {/* Regression Cols */}
                {showRegressionCols && (
                  <>
                    <td className="py-2 px-4 text-center">
                       {stat.regVif ? stat.regVif.toFixed(2) : ""}
                    </td>
                    <td className="py-2 px-4 text-center whitespace-nowrap">
                       {stat.regCiLower !== undefined && stat.regCiUpper !== undefined 
                         ? `[${stat.regCiLower.toFixed(2)}; ${stat.regCiUpper.toFixed(2)}]`
                         : ""}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Note */}
      <div className="mt-2 text-sm">
        <div className="italic mb-1">Note.</div>
        <div className="mb-1">{config.note}</div>
        <div className="text-gray-600 text-xs">
          <sup>1</sup> Trung bình (Độ lệch chuẩn); <sup>2</sup> Tần số (Phần trăm).
          {showRegressionCols && <span> VIF: Variance Inflation Factor; 95% CI: 95% Confidence Interval.</span>}
        </div>
      </div>
    </div>
  );
};

export default ApaPreview;
