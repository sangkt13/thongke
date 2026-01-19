
import React, { useState, useMemo, useEffect } from 'react';
import { FileText, Table as TableIcon, Download, Wand2, Trash2, Edit2, ChevronRight, Calculator, Settings, Info, Settings2, CheckCircle2 } from 'lucide-react';
import { DataRow, ApaTableConfig, VariableType, RegressionModelSummary, VariableStats, VariableConfig } from './types';
import { parseCSV, analyzeData } from './utils/stats';
import { performMultivariableRegression } from './utils/statsTest';
import { generateApaDoc } from './utils/docxGenerator';
import { generateNoteWithGemini } from './services/geminiService';
import ApaPreview from './components/ApaPreview';

// Sample Data
const SAMPLE_CSV = `ID\tGroup\tAge\tBMI\tHuyetAp\tDuongHuyet\tGioiTinh\tDiemSo
1\tDieuTri\t45\t24.5\t120\t5.5\tNam\t85
2\tDieuTri\t47\t26.0\t125\t6.1\tNu\t88
3\tChung\t44\t23.0\t118\t5.2\tNam\t80
4\tChung\t46\t25.5\t119\t5.8\tNu\t82
5\tDieuTri\t50\t28.0\t130\t7.0\tNam\t90
6\tDieuTri\t52\t29.2\t128\t7.5\tNu\t87
7\tChung\t43\t22.8\t115\t5.0\tNam\t78
8\tChung\t48\t25.0\t121\t6.0\tNu\t81`;

const App: React.FC = () => {
  // State
  const [rawInput, setRawInput] = useState<string>(SAMPLE_CSV);
  const [parsedData, setParsedData] = useState<DataRow[]>([]);
  const [variables, setVariables] = useState<string[]>([]);
  
  // UI State
  const [showRawInput, setShowRawInput] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'input' | 'analysis' | 'regression'>('input');
  
  // Configuration State (The core of the update)
  const [variableConfigs, setVariableConfigs] = useState<Record<string, VariableConfig>>({});

  // Analysis State
  const [selectedGroupVar, setSelectedGroupVar] = useState<string>('');
  const [selectedTargetVars, setSelectedTargetVars] = useState<string[]>([]);
  
  // Regression State
  const [regDependentVar, setRegDependentVar] = useState<string>('');
  const [regIndependentVars, setRegIndependentVars] = useState<string[]>([]);
  
  // Combined Stats
  const [combinedTableStats, setCombinedTableStats] = useState<VariableStats[] | null>(null);

  // APA Config
  const [apaConfig, setApaConfig] = useState<ApaTableConfig>({
    tableNumber: 'Table 1',
    tableTitle: 'Đặc điểm nhân khẩu học và lâm sàng',
    note: 'Giá trị p được tính bằng kiểm định T-test hoặc Chi-square.'
  });

  const [isGeneratingNote, setIsGeneratingNote] = useState(false);
  const [editingVar, setEditingVar] = useState<string | null>(null);

  // Initialize data on load
  useEffect(() => {
    handleParse(SAMPLE_CSV);
  }, []);

  const handleParse = (text: string) => {
    const data = parseCSV(text);
    if (data.length > 0) {
      setParsedData(data);
      setVariables(Object.keys(data[0]));
      setShowRawInput(false);
      
      // Auto-init vars if empty
      if (Object.keys(data[0]).length > 1) {
         const cols = Object.keys(data[0]);
         if (selectedTargetVars.length === 0) {
             const targets = cols.slice(2, 6); 
             setSelectedTargetVars(targets.length > 0 ? targets : [cols[0]]);
             setRegDependentVar(cols[1]); 
         }
         // Initialize configs with default guesses
         const initialConfigs: Record<string, VariableConfig> = {};
         cols.forEach(col => {
             const rawValues = data.map(d => d[col]);
             const numCount = rawValues.filter(v => typeof v === 'number').length;
             const type = (numCount > rawValues.length * 0.8) ? 'QUANTITATIVE' : 'NOMINAL';
             initialConfigs[col] = { type, values: {} };
         });
         setVariableConfigs(prev => ({ ...initialConfigs, ...prev }));
      }
    } else {
      setParsedData([]);
      setVariables([]);
    }
  };

  const handleClearData = () => {
    setRawInput('');
    setParsedData([]);
    setVariables([]);
    setShowRawInput(true);
    setSelectedTargetVars([]);
    setSelectedGroupVar('');
    setVariableConfigs({});
    setRegDependentVar('');
    setRegIndependentVars([]);
    setCombinedTableStats(null);
  };

  // Helper to get unique values for configuration
  const getUniqueValues = (variable: string): string[] => {
      if (!parsedData.length || !variable) return [];
      return Array.from(new Set(parsedData.map(d => String(d[variable])))).sort();
  };

  // Helper to update variable configuration
  const updateVarType = (variable: string, type: VariableType) => {
      setVariableConfigs(prev => ({
          ...prev,
          [variable]: { ...prev[variable], type }
      }));
  };

  const updateVarMapping = (variable: string, val: string, num: number) => {
      setVariableConfigs(prev => ({
          ...prev,
          [variable]: {
              ...prev[variable],
              values: { ...(prev[variable]?.values || {}), [val]: num }
          }
      }));
  };

  // Logic to switch between tabs
  const handleTabChange = (tab: any) => {
      if(tab === 'regression') {
          // Sync regression selections with descriptive if empty
          if(regIndependentVars.length === 0 && selectedTargetVars.length > 0) {
             setRegIndependentVars(selectedTargetVars);
          }
      }
      setActiveTab(tab);
  };

  // --- Statistics Logic ---

  const statsTable1 = useMemo(() => {
    if (!parsedData.length || !selectedTargetVars.length) return [];
    return analyzeData(parsedData, selectedTargetVars, variableConfigs, selectedGroupVar || undefined);
  }, [parsedData, selectedTargetVars, selectedGroupVar, variableConfigs]);

  const uniqueGroupsTable1 = useMemo<string[] | undefined>(() => {
    if (!selectedGroupVar || !parsedData.length) return undefined;
    return Array.from(new Set(parsedData.map(d => String(d[selectedGroupVar])))).sort();
  }, [parsedData, selectedGroupVar]);

  // Interpretation Logic
  const table1Interpretation = useMemo(() => {
    if (activeTab !== 'analysis' || !statsTable1.length || !selectedGroupVar) return null;
    const significant = statsTable1.filter(s => s.pValue !== undefined && s.pValue < 0.05);
    const nonSignificant = statsTable1.filter(s => s.pValue !== undefined && s.pValue >= 0.05);

    if (significant.length === 0 && nonSignificant.length === 0) return null;

    return (
      <div className="max-w-5xl w-full mx-auto mt-6 bg-white p-6 rounded-lg border border-gray-200 shadow-sm animate-fade-in">
        <h4 className="font-bold text-gray-800 mb-3 text-sm flex items-center gap-2 border-b pb-2">
            <Info className="w-4 h-4 text-blue-600" />
            Diễn giải kết quả thống kê (p &lt; 0.05)
        </h4>
        <ul className="space-y-4 text-sm text-gray-700">
          {significant.length > 0 ? (
             <li className="flex gap-3 items-start">
                <div className="mt-0.5 w-5 h-5 rounded-full bg-green-100 flex items-center justify-center shrink-0">
                    <span className="text-green-600 font-bold text-xs">✓</span>
                </div>
                <div>
                  <span className="font-semibold text-gray-900 block mb-1">Có ý nghĩa thống kê:</span>
                  <div className="leading-relaxed text-gray-600">
                      Có sự khác biệt có ý nghĩa thống kê giữa các nhóm đối với biến: {' '}
                      <div className="flex flex-wrap gap-2 mt-1">
                      {significant.map((s, i) => (
                        <span key={s.variable} className="inline-flex items-center gap-1 bg-green-50 text-green-800 px-2 py-0.5 rounded border border-green-100 text-xs font-medium">
                           {s.variable} 
                           <span className="text-green-600/70 opacity-75 text-[10px]">(p={s.pValue! < 0.001 ? '<.001' : s.pValue!.toFixed(3)})</span>
                        </span>
                      ))}
                      </div>
                  </div>
                </div>
             </li>
          ) : (
             <li className="flex gap-3 items-start">
                <div className="mt-0.5 w-5 h-5 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                    <span className="text-gray-400 font-bold text-xs">-</span>
                </div>
                <span className="text-gray-500 italic">Không tìm thấy biến số nào có sự khác biệt ý nghĩa thống kê (p &lt; 0.05) giữa các nhóm.</span>
            </li>
          )}
        </ul>
      </div>
    );
  }, [statsTable1, selectedGroupVar, activeTab]);

  const runRegressionAnalysis = () => {
      if(!regDependentVar || regIndependentVars.length === 0) return;
      
      const baseStats = analyzeData(parsedData, regIndependentVars, variableConfigs, regDependentVar);

      const model = performMultivariableRegression(
          parsedData, 
          regDependentVar, 
          regIndependentVars, 
          {}, 
          variableConfigs // Pass global config
      );

      const mergedStats = baseStats.map(stat => {
          if (model) {
              const regResult = model.coefficients.find(c => c.variable === stat.variable);
              if (regResult) {
                  return {
                      ...stat,
                      regBeta: regResult.b,
                      regCiLower: regResult.ciLower,
                      regCiUpper: regResult.ciUpper,
                      regVif: regResult.vif,
                  };
              }
          }
          return stat;
      });

      setCombinedTableStats(mergedStats);
      setApaConfig(prev => ({
          ...prev,
          tableNumber: "Table 2",
          tableTitle: `Liên quan giữa các yếu tố và ${regDependentVar} (Kết quả Hồi quy)`,
          note: `Biến phụ thuộc: ${regDependentVar}. VIF và 95% CI được tính từ mô hình hồi quy đa biến.`
      }));
  };

  const handleExport = (statsToExport: VariableStats[], groups?: string[], hasReg?: boolean) => {
    generateApaDoc(statsToExport, apaConfig, groups ? (hasReg ? regDependentVar : selectedGroupVar) : undefined, groups, hasReg);
  };

  const handleAiNote = async () => {
    setIsGeneratingNote(true);
    const statsToUse = activeTab === 'regression' ? combinedTableStats : statsTable1;
    if(statsToUse) {
        const note = await generateNoteWithGemini(statsToUse, apaConfig.tableTitle);
        setApaConfig(prev => ({ ...prev, note }));
    }
    setIsGeneratingNote(false);
  };

  // --- Components ---

  const VariableConfigPanel = ({ variable }: { variable: string }) => {
      const config = variableConfigs[variable] || { type: 'NOMINAL', values: {} };
      const uniqueVals = getUniqueValues(variable);
      const isExpanded = editingVar === variable;

      return (
          <div className={`mt-2 border rounded-lg transition-all ${isExpanded ? 'bg-white border-blue-200 shadow-sm' : 'border-transparent'}`}>
              {!isExpanded ? (
                  <button onClick={() => setEditingVar(variable)} className="text-xs flex items-center gap-1 text-gray-500 hover:text-blue-600 px-2 py-1">
                      <Settings2 className="w-3 h-3" /> Cấu hình ({config.type === 'QUANTITATIVE' ? 'Định lượng' : config.type === 'QUALITATIVE' ? 'Định tính' : 'Danh định'})
                  </button>
              ) : (
                  <div className="p-3 bg-blue-50/50 rounded-lg">
                      <div className="flex justify-between items-center mb-2">
                          <label className="text-xs font-bold text-blue-800 uppercase">Loại biến</label>
                          <button onClick={() => setEditingVar(null)} className="text-xs text-blue-600 font-medium hover:underline">Xong</button>
                      </div>
                      <select 
                        value={config.type} 
                        onChange={(e) => updateVarType(variable, e.target.value as VariableType)}
                        className="w-full p-2 mb-3 text-sm border border-blue-200 rounded bg-white focus:outline-none focus:ring-2 focus:ring-blue-400"
                      >
                          <option value="QUANTITATIVE">Định lượng (Quantitative)</option>
                          <option value="QUALITATIVE">Định tính (Qualitative)</option>
                          <option value="NOMINAL">Danh định (Nominal)</option>
                      </select>

                      <label className="text-xs font-bold text-gray-600 uppercase block mb-1">Gán giá trị (Mapping)</label>
                      <p className="text-[10px] text-gray-500 mb-2 italic">Gán số cho các giá trị chữ để dùng trong hồi quy/tính toán.</p>
                      
                      <div className="space-y-1 max-h-32 overflow-y-auto custom-scrollbar">
                          {uniqueVals.slice(0, 10).map(val => (
                              <div key={val} className="flex items-center justify-between gap-2 text-sm bg-white p-1 rounded border border-gray-100">
                                  <span className="truncate max-w-[80px] text-gray-700" title={val}>{val}</span>
                                  <div className="flex items-center gap-1">
                                    <span className="text-gray-400">➜</span>
                                    <input 
                                        type="number" 
                                        className="w-14 p-0.5 text-center border border-gray-300 rounded text-xs"
                                        placeholder="Num"
                                        value={config.values?.[val] ?? ''}
                                        onChange={(e) => updateVarMapping(variable, val, parseFloat(e.target.value))}
                                    />
                                  </div>
                              </div>
                          ))}
                          {uniqueVals.length > 10 && <div className="text-xs text-center text-gray-400 italic">...còn {uniqueVals.length - 10} giá trị</div>}
                      </div>
                  </div>
              )}
          </div>
      );
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-20 font-sans">
      <header className="bg-gradient-to-r from-blue-800 to-blue-600 text-white p-4 shadow-lg sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="bg-white/10 p-2 rounded-lg">
                <FileText className="h-6 w-6 text-white" />
            </div>
            <div>
                <h1 className="text-xl font-bold tracking-tight">MedStat APA Exporter</h1>
                <div className="text-xs text-blue-100 font-medium">Thống kê y học & Xuất báo cáo</div>
            </div>
          </div>
          <div className="hidden md:flex gap-2">
             <div className="text-xs bg-white/10 px-3 py-1 rounded-full border border-white/20">APA 7 Standard</div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto mt-8 px-4 sm:px-6">
        
        <div className="flex justify-center mb-8">
            <div className="bg-white p-1.5 rounded-2xl shadow-sm border border-gray-200 inline-flex">
                {[
                    {id: 'input', label: '1. Dữ liệu'},
                    {id: 'analysis', label: '2. Thống kê mô tả (Bảng 1)'},
                    {id: 'regression', label: '3. Hồi quy & Kiểm định (Bảng 2)'}
                ].map((tab) => (
                    <button 
                        key={tab.id}
                        onClick={() => parsedData.length > 0 && handleTabChange(tab)}
                        disabled={parsedData.length === 0 && tab.id !== 'input'}
                        className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-medium transition-all duration-200 ${
                            activeTab === tab.id 
                            ? 'bg-blue-100 text-blue-700 shadow-sm' 
                            : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                        } ${parsedData.length === 0 && tab.id !== 'input' ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>
        </div>

        {activeTab === 'input' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden animate-fade-in">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                <div>
                    <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                        <TableIcon className="w-5 h-5 text-blue-600" />
                        Dữ liệu nghiên cứu
                    </h2>
                    <p className="text-sm text-gray-500 mt-1">Copy dữ liệu từ Excel và dán vào bên dưới.</p>
                </div>
                {parsedData.length > 0 && !showRawInput && (
                    <div className="flex gap-2">
                         <button onClick={() => setShowRawInput(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"><Edit2 className="w-4 h-4" />Sửa dữ liệu</button>
                         <button onClick={handleClearData} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"><Trash2 className="w-4 h-4" />Xóa</button>
                    </div>
                )}
            </div>
            <div className="p-6">
                {showRawInput ? (
                    <div className="space-y-4">
                         <div className="relative group">
                            <textarea className="w-full h-80 p-4 border-2 border-dashed border-gray-300 rounded-xl font-mono text-sm focus:ring-4 focus:ring-blue-50 focus:border-blue-500 outline-none transition-all resize-y" value={rawInput} onChange={(e) => setRawInput(e.target.value)} placeholder={`Dán dữ liệu Excel...`} />
                        </div>
                        <div className="flex justify-end">
                             <button onClick={() => handleParse(rawInput)} className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-2.5 rounded-xl font-semibold shadow-md shadow-blue-200 transition-all transform active:scale-95 flex items-center gap-2">Xác nhận dữ liệu <ChevronRight className="w-4 h-4" /></button>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-6">
                        <div className="border border-gray-200 rounded-lg overflow-hidden">
                            <div className="overflow-x-auto max-h-[500px]">
                                <table className="w-full text-sm text-left">
                                    <thead className="text-xs text-gray-700 uppercase bg-gray-50 border-b border-gray-200 sticky top-0">
                                        <tr>{variables.map((header, i) => <th key={i} className="px-6 py-3 font-semibold tracking-wider whitespace-nowrap">{header}</th>)}</tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {parsedData.map((row, idx) => <tr key={idx} className="bg-white hover:bg-blue-50/50 transition-colors">{variables.map((col, c) => <td key={c} className="px-6 py-3 whitespace-nowrap text-gray-700">{row[col]}</td>)}</tr>)}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        <div className="flex justify-center">
                            <button onClick={() => handleTabChange('analysis')} className="bg-green-600 hover:bg-green-700 text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-green-200 transition-all transform hover:-translate-y-0.5 flex items-center gap-2">Tiến hành Phân tích <ChevronRight className="w-5 h-5" /></button>
                        </div>
                    </div>
                )}
            </div>
          </div>
        )}

        {activeTab === 'analysis' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in">
            <div className="lg:col-span-4 space-y-6">
              <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
                <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2"><span className="w-1 h-6 bg-blue-500 rounded-full"></span>Biến số (Bảng 1)</h3>
                
                <div className="mb-6">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Biến phân nhóm (Cột)</label>
                  <select value={selectedGroupVar} onChange={(e) => setSelectedGroupVar(e.target.value)} className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none">
                    <option value="">-- Toàn bộ mẫu --</option>
                    {variables.map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>

                <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1 custom-scrollbar">
                    {variables.map(v => {
                        const isSelected = selectedTargetVars.includes(v);
                        return (
                        <div key={v} className={`p-3 rounded-lg border transition-all ${isSelected ? 'bg-blue-50 border-blue-200' : 'border-gray-100 hover:bg-gray-50'}`}>
                           <div className="flex items-center space-x-3">
                                <input type="checkbox" checked={isSelected} 
                                    onChange={() => {
                                        setSelectedTargetVars(prev => prev.includes(v) ? prev.filter(i => i !== v) : [...prev, v]);
                                    }} 
                                    className="w-4 h-4 text-blue-600 rounded" 
                                />
                                <span className={`text-sm truncate font-medium ${isSelected ? 'text-blue-800' : 'text-gray-700'}`}>{v}</span>
                           </div>
                           
                           {/* Variable Config Panel - Show when selected */}
                           {isSelected && <VariableConfigPanel variable={v} />}
                        </div>
                    )})}
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
                <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2"><Settings className="w-4 h-4" />Cấu hình APA</h3>
                <input type="text" value={apaConfig.tableNumber} onChange={(e) => setApaConfig({...apaConfig, tableNumber: e.target.value})} className="w-full p-2 border border-gray-200 rounded-lg text-sm mb-2" />
                <input type="text" value={apaConfig.tableTitle} onChange={(e) => setApaConfig({...apaConfig, tableTitle: e.target.value})} className="w-full p-2 border border-gray-200 rounded-lg text-sm mb-2" />
                <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-medium text-gray-500 uppercase">Ghi chú</label>
                    <button onClick={handleAiNote} disabled={isGeneratingNote} className="text-[10px] bg-purple-50 text-purple-600 px-2 py-0.5 rounded-md hover:bg-purple-100 flex items-center gap-1"><Wand2 className="w-3 h-3" />AI Generate</button>
                </div>
                <textarea value={apaConfig.note} onChange={(e) => setApaConfig({...apaConfig, note: e.target.value})} className="w-full p-2 border border-gray-200 rounded-lg text-sm h-24 outline-none" />
              </div>
            </div>
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
                <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
                  <span className="text-sm font-bold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 bg-green-500 rounded-full"></div>Kết quả</span>
                  <button onClick={() => handleExport(statsTable1, uniqueGroupsTable1, false)} disabled={statsTable1.length === 0} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-sm font-semibold shadow-md disabled:opacity-50"><Download className="w-4 h-4" />Xuất Word</button>
                </div>
                <div className="p-8 bg-gray-50/30 min-h-[300px] flex flex-col items-center justify-center">
                  {statsTable1.length > 0 ? (
                    <>
                        <ApaPreview stats={statsTable1} config={apaConfig} groupVariable={selectedGroupVar} groups={uniqueGroupsTable1} />
                        {table1Interpretation}
                    </>
                  ) : (
                    <div className="text-gray-400">Vui lòng chọn biến số.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'regression' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in">
                <div className="lg:col-span-4 space-y-6">
                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
                        <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2"><span className="w-1 h-6 bg-orange-500 rounded-full"></span>Cấu hình Hồi quy</h3>
                        
                        <div className="mb-4">
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Biến phụ thuộc (Dependent Var)</label>
                            <select value={regDependentVar} onChange={(e) => setRegDependentVar(e.target.value)} className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none">
                                {variables.map(v => <option key={v} value={v}>{v}</option>)}
                            </select>
                            {/* Dependent Var Config */}
                            {regDependentVar && <VariableConfigPanel variable={regDependentVar} />}
                        </div>
                        
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Biến độc lập (Independent Vars)</label>
                            <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1 custom-scrollbar">
                                {variables.filter(v => v !== regDependentVar).map(v => {
                                    const isSelected = regIndependentVars.includes(v);
                                    return (
                                        <div key={v} className={`p-3 rounded-lg border transition-all ${isSelected ? 'bg-orange-50 border-orange-200' : 'border-gray-100 hover:bg-gray-50'}`}>
                                            <div className="flex items-center space-x-3">
                                                <input type="checkbox" checked={isSelected} 
                                                    onChange={() => {
                                                        setRegIndependentVars(prev => prev.includes(v) ? prev.filter(i => i !== v) : [...prev, v]);
                                                    }} 
                                                    className="w-4 h-4 text-orange-600 rounded" 
                                                />
                                                <span className={`text-sm truncate font-medium ${isSelected ? 'text-orange-900' : 'text-gray-700'}`}>{v}</span>
                                            </div>
                                            {/* Independent Var Config */}
                                            {isSelected && <VariableConfigPanel variable={v} />}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>

                        <button onClick={runRegressionAnalysis} className="w-full mt-6 bg-orange-600 hover:bg-orange-700 text-white px-4 py-3 rounded-xl font-bold shadow-lg shadow-orange-200 transition-all flex items-center justify-center gap-2">
                            <Calculator className="w-5 h-5" /> Tính toán & Xuất bảng
                        </button>
                    </div>
                </div>

                <div className="lg:col-span-8 space-y-6">
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
                        <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
                            <span className="text-sm font-bold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 bg-orange-500 rounded-full"></div>Kết quả Phân tích (Table 2)</span>
                            {combinedTableStats && (
                                <button onClick={() => handleExport(combinedTableStats, getUniqueValues(regDependentVar), true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-sm font-semibold shadow-md"><Download className="w-4 h-4" />Xuất Word</button>
                            )}
                        </div>
                        <div className="p-8 min-h-[300px] flex items-center justify-center bg-gray-50/30">
                            {combinedTableStats ? (
                                <ApaPreview 
                                    stats={combinedTableStats} 
                                    config={apaConfig} 
                                    groupVariable={regDependentVar}
                                    groups={getUniqueValues(regDependentVar)}
                                    showRegressionCols={true}
                                />
                            ) : (
                                <div className="text-center text-gray-400">
                                    <Calculator className="w-12 h-12 mx-auto mb-2 opacity-20" />
                                    Vui lòng cấu hình biến và gán giá trị để chạy phân tích.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        )}

      </main>
    </div>
  );
};

export default App;
