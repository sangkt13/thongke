import React, { useState, useMemo, useEffect } from 'react';
import { FileText, Table as TableIcon, Download, Wand2, Trash2, Edit2, ChevronRight, Calculator, Settings, Info, Settings2, CheckCircle2, AlertTriangle, ArrowRightCircle } from 'lucide-react';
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
  const [regressionError, setRegressionError] = useState<string | null>(null);
  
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
      setRegressionError(null);
      
      // Auto-init vars & mappings if empty
      if (Object.keys(data[0]).length > 1) {
         const cols = Object.keys(data[0]);
         
         // Select defaults for descriptive stats
         if (selectedTargetVars.length === 0) {
             const targets = cols.slice(2, 6); 
             setSelectedTargetVars(targets.length > 0 ? targets : [cols[0]]);
             setRegDependentVar(cols[1]); 
         }

         // Initialize configs with intelligent type detection and AUTO-MAPPING
         const initialConfigs: Record<string, VariableConfig> = {};
         
         cols.forEach(col => {
             const rawValues = data.map(d => d[col]);
             const numCount = rawValues.filter(v => typeof v === 'number').length;
             const isQuant = (numCount > rawValues.length * 0.8);
             const type: VariableType = isQuant ? 'QUANTITATIVE' : 'NOMINAL';
             
             // Auto-map categorical text values to numbers (0, 1, 2...) for regression compatibility
             const values: Record<string, number> = {};
             if (!isQuant) {
                 const unique = Array.from(new Set(rawValues.map(v => String(v)))).sort();
                 unique.forEach((u, i) => {
                     values[u] = i; 
                 });
             }
             
             initialConfigs[col] = { type, values };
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
    setRegressionError(null);
    setActiveTab('input');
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
             setRegIndependentVars(selectedTargetVars.filter(v => v !== regDependentVar));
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
      setRegressionError(null);
      if(!regDependentVar || regIndependentVars.length === 0) {
          setRegressionError("Vui lòng chọn biến phụ thuộc và ít nhất một biến độc lập.");
          return;
      }
      
      const baseStats = analyzeData(parsedData, regIndependentVars, variableConfigs, regDependentVar);

      const model = performMultivariableRegression(
          parsedData, 
          regDependentVar, 
          regIndependentVars, 
          {}, 
          variableConfigs // Pass global config with auto-mappings
      );

      if (!model) {
          setRegressionError("Không thể chạy hồi quy. Nguyên nhân có thể: (1) Dữ liệu chứa giá trị không phải số mà chưa được gán mã, (2) Đa cộng tuyến hoàn hảo, hoặc (3) Cỡ mẫu quá nhỏ (N < k+2). Hãy kiểm tra lại cấu hình biến.");
          setCombinedTableStats(null);
          return;
      }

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

  const VariableConfigPanel = ({ variable, compact = false }: { variable: string, compact?: boolean }) => {
      const config = variableConfigs[variable] || { type: 'NOMINAL', values: {} };
      const uniqueVals = getUniqueValues(variable);
      const isExpanded = editingVar === variable;
      const typeLabel = config.type === 'QUANTITATIVE' ? 'Định lượng' : config.type === 'QUALITATIVE' ? 'Định tính' : 'Danh định';
      const typeColor = config.type === 'QUANTITATIVE' ? 'bg-blue-100 text-blue-700' : 'bg-orange-100 text-orange-700';

      return (
          <div className={`mt-2 border rounded-lg transition-all ${isExpanded ? 'bg-white border-blue-300 shadow-md ring-1 ring-blue-100' : 'border-transparent'}`}>
              {!isExpanded ? (
                  <div className="flex justify-between items-center px-2 pb-1">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${typeColor}`}>{typeLabel}</span>
                      <button onClick={() => setEditingVar(variable)} className="text-xs flex items-center gap-1 text-gray-500 hover:text-blue-600 transition-colors">
                          <Settings2 className="w-3 h-3" /> Cấu hình
                      </button>
                  </div>
              ) : (
                  <div className="p-3 bg-gray-50/50 rounded-lg">
                      <div className="flex justify-between items-center mb-3 border-b pb-2">
                          <span className="text-xs font-bold text-gray-700 uppercase flex items-center gap-1"><Settings2 className="w-3 h-3"/> Cấu hình biến</span>
                          <button onClick={() => setEditingVar(null)} className="text-xs text-blue-600 font-bold hover:underline">Đóng</button>
                      </div>
                      
                      <div className="mb-3">
                          <label className="text-xs font-semibold text-gray-500 block mb-1">Loại biến</label>
                          <select 
                            value={config.type} 
                            onChange={(e) => updateVarType(variable, e.target.value as VariableType)}
                            className="w-full p-2 text-sm border border-gray-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-blue-400"
                          >
                              <option value="QUANTITATIVE">Định lượng (Quantitative)</option>
                              <option value="QUALITATIVE">Định tính (Qualitative)</option>
                              <option value="NOMINAL">Danh định (Nominal)</option>
                          </select>
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-1">
                             <label className="text-xs font-semibold text-gray-500">Mã hóa giá trị (Mapping)</label>
                             <span className="text-[10px] text-gray-400 italic">Dùng cho hồi quy</span>
                        </div>
                        
                        <div className="space-y-1 max-h-40 overflow-y-auto custom-scrollbar bg-white border border-gray-200 rounded p-1">
                            {uniqueVals.slice(0, 50).map(val => (
                                <div key={val} className="flex items-center justify-between gap-2 text-sm p-1 hover:bg-gray-50 rounded">
                                    <span className="truncate max-w-[100px] text-gray-700 text-xs" title={val}>{val}</span>
                                    <div className="flex items-center gap-1 bg-gray-100 rounded px-1">
                                        <span className="text-gray-400 text-[10px]">➜</span>
                                        <input 
                                            type="number" 
                                            className="w-12 p-0.5 text-center bg-transparent text-xs outline-none font-medium text-blue-700"
                                            placeholder="#"
                                            value={config.values?.[val] ?? ''}
                                            onChange={(e) => updateVarMapping(variable, val, parseFloat(e.target.value))}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                      </div>
                  </div>
              )}
          </div>
      );
  };

  const NavButton = ({ id, label, icon: Icon }: any) => (
      <button 
        onClick={() => parsedData.length > 0 && handleTabChange(id)}
        disabled={parsedData.length === 0 && id !== 'input'}
        className={`flex flex-col md:flex-row items-center gap-2 px-4 py-3 rounded-xl font-medium transition-all duration-200 flex-1 justify-center border ${
            activeTab === id 
            ? 'bg-blue-600 text-white shadow-md border-blue-600' 
            : 'bg-white text-gray-500 hover:bg-gray-50 border-gray-200'
        } ${parsedData.length === 0 && id !== 'input' ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <Icon className={`w-5 h-5 ${activeTab === id ? 'text-white' : 'text-gray-400'}`} />
        <span className="text-sm md:text-base">{label}</span>
      </button>
  );

  return (
    <div className="min-h-screen bg-gray-50 pb-20 font-sans">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto flex justify-between items-center px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg shadow-lg shadow-blue-200">
                <FileText className="h-5 w-5 text-white" />
            </div>
            <div>
                <h1 className="text-lg font-bold tracking-tight text-gray-900">MedStat APA</h1>
                <div className="text-xs text-gray-500 font-medium">Thống kê y học & Xuất báo cáo</div>
            </div>
          </div>
          <div className="hidden md:flex gap-2">
             <div className="text-xs bg-gray-100 text-gray-600 px-3 py-1 rounded-full border border-gray-200 font-medium">Phiên bản 2.1</div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto mt-6 px-4 sm:px-6">
        
        {/* Navigation */}
        <div className="flex gap-4 mb-8 max-w-3xl mx-auto">
            <NavButton id="input" label="1. Dữ liệu" icon={TableIcon} />
            <ArrowRightCircle className="hidden md:block w-6 h-6 text-gray-300 mt-3" />
            <NavButton id="analysis" label="2. Mô tả (Table 1)" icon={CheckCircle2} />
            <ArrowRightCircle className="hidden md:block w-6 h-6 text-gray-300 mt-3" />
            <NavButton id="regression" label="3. Hồi quy (Table 2)" icon={Calculator} />
        </div>

        {activeTab === 'input' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden animate-fade-in max-w-5xl mx-auto">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                <div>
                    <h2 className="text-lg font-bold text-gray-800">Dữ liệu nghiên cứu</h2>
                    <p className="text-sm text-gray-500 mt-1">Hỗ trợ định dạng CSV hoặc copy từ Excel.</p>
                </div>
                {parsedData.length > 0 && !showRawInput && (
                    <div className="flex gap-2">
                         <button onClick={() => setShowRawInput(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"><Edit2 className="w-4 h-4" />Sửa</button>
                         <button onClick={handleClearData} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"><Trash2 className="w-4 h-4" />Xóa</button>
                    </div>
                )}
            </div>
            <div className="p-6">
                {showRawInput ? (
                    <div className="space-y-4">
                         <div className="relative group">
                            <textarea className="w-full h-80 p-4 border border-gray-300 rounded-xl font-mono text-sm focus:ring-4 focus:ring-blue-50 focus:border-blue-500 outline-none transition-all resize-y shadow-inner" value={rawInput} onChange={(e) => setRawInput(e.target.value)} placeholder={`Dán dữ liệu Excel...`} />
                        </div>
                        <div className="flex justify-end">
                             <button onClick={() => handleParse(rawInput)} className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-2.5 rounded-xl font-semibold shadow-md shadow-blue-200 transition-all transform active:scale-95 flex items-center gap-2">Phân tích dữ liệu <ChevronRight className="w-4 h-4" /></button>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-6">
                        <div className="border border-gray-200 rounded-lg overflow-hidden shadow-sm">
                            <div className="overflow-x-auto max-h-[500px]">
                                <table className="w-full text-sm text-left">
                                    <thead className="text-xs text-gray-700 uppercase bg-gray-50 border-b border-gray-200 sticky top-0">
                                        <tr>{variables.map((header, i) => <th key={i} className="px-6 py-3 font-semibold tracking-wider whitespace-nowrap bg-gray-50">{header}</th>)}</tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {parsedData.map((row, idx) => <tr key={idx} className="bg-white hover:bg-blue-50/30 transition-colors">{variables.map((col, c) => <td key={c} className="px-6 py-3 whitespace-nowrap text-gray-700">{row[col]}</td>)}</tr>)}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        <div className="flex justify-center">
                            <button onClick={() => handleTabChange('analysis')} className="bg-green-600 hover:bg-green-700 text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-green-200 transition-all transform hover:-translate-y-0.5 flex items-center gap-2">Tiếp tục: Thống kê mô tả <ChevronRight className="w-5 h-5" /></button>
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
                <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2 border-b pb-2"><span className="w-1 h-5 bg-blue-500 rounded-full"></span>Biến số (Bảng 1)</h3>
                
                <div className="mb-6">
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Biến phân nhóm (Cột)</label>
                  <select value={selectedGroupVar} onChange={(e) => setSelectedGroupVar(e.target.value)} className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500 transition-colors">
                    <option value="">-- Toàn bộ mẫu (Không phân nhóm) --</option>
                    {variables.map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>

                <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
                    {variables.map(v => {
                        const isSelected = selectedTargetVars.includes(v);
                        return (
                        <div key={v} className={`p-3 rounded-lg border transition-all ${isSelected ? 'bg-blue-50 border-blue-200 shadow-sm' : 'border-gray-100 hover:bg-gray-50'}`}>
                           <div className="flex items-center justify-between mb-1">
                               <div className="flex items-center space-x-3">
                                    <input type="checkbox" checked={isSelected} 
                                        onChange={() => {
                                            setSelectedTargetVars(prev => prev.includes(v) ? prev.filter(i => i !== v) : [...prev, v]);
                                        }} 
                                        className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500" 
                                    />
                                    <span className={`text-sm truncate font-medium ${isSelected ? 'text-blue-900' : 'text-gray-700'}`}>{v}</span>
                               </div>
                           </div>
                           
                           {/* Variable Config Panel - Show when selected */}
                           {isSelected && <VariableConfigPanel variable={v} compact />}
                        </div>
                    )})}
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
                <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2 border-b pb-2"><Settings className="w-4 h-4" />Cấu hình APA</h3>
                <div className="space-y-3">
                    <div>
                        <label className="text-xs font-semibold text-gray-500 block mb-1">Số bảng</label>
                        <input type="text" value={apaConfig.tableNumber} onChange={(e) => setApaConfig({...apaConfig, tableNumber: e.target.value})} className="w-full p-2 border border-gray-200 rounded-lg text-sm" />
                    </div>
                    <div>
                        <label className="text-xs font-semibold text-gray-500 block mb-1">Tiêu đề bảng</label>
                        <input type="text" value={apaConfig.tableTitle} onChange={(e) => setApaConfig({...apaConfig, tableTitle: e.target.value})} className="w-full p-2 border border-gray-200 rounded-lg text-sm" />
                    </div>
                    <div>
                        <div className="flex justify-between items-center mb-1">
                            <label className="text-xs font-semibold text-gray-500">Ghi chú (Note)</label>
                            <button onClick={handleAiNote} disabled={isGeneratingNote} className="text-[10px] bg-purple-50 text-purple-600 px-2 py-0.5 rounded-md hover:bg-purple-100 flex items-center gap-1 transition-colors"><Wand2 className="w-3 h-3" />AI Suggest</button>
                        </div>
                        <textarea value={apaConfig.note} onChange={(e) => setApaConfig({...apaConfig, note: e.target.value})} className="w-full p-2 border border-gray-200 rounded-lg text-sm h-24 outline-none focus:border-blue-400" />
                    </div>
                </div>
              </div>
            </div>
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden min-h-[600px] flex flex-col">
                <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
                  <span className="text-sm font-bold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 bg-green-500 rounded-full"></div>Kết quả Phân tích</span>
                  <button onClick={() => handleExport(statsTable1, uniqueGroupsTable1, false)} disabled={statsTable1.length === 0} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-sm font-semibold shadow-md disabled:opacity-50 transition-transform active:scale-95"><Download className="w-4 h-4" />Xuất Word</button>
                </div>
                <div className="p-8 bg-gray-50/30 flex-1 flex flex-col items-center justify-start">
                  {statsTable1.length > 0 ? (
                    <>
                        <ApaPreview stats={statsTable1} config={apaConfig} groupVariable={selectedGroupVar} groups={uniqueGroupsTable1} />
                        {table1Interpretation}
                    </>
                  ) : (
                    <div className="text-gray-400 mt-20 flex flex-col items-center">
                        <TableIcon className="w-16 h-16 opacity-10 mb-4" />
                        <p>Vui lòng chọn ít nhất một biến số bên trái để xem kết quả.</p>
                    </div>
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
                        <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2 border-b pb-2"><span className="w-1 h-5 bg-orange-500 rounded-full"></span>Cấu hình Hồi quy</h3>
                        
                        <div className="mb-4">
                            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Biến phụ thuộc (Y)</label>
                            <select value={regDependentVar} onChange={(e) => setRegDependentVar(e.target.value)} className="w-full p-2.5 bg-orange-50 border border-orange-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-orange-200 font-medium text-orange-900">
                                {variables.map(v => <option key={v} value={v}>{v}</option>)}
                            </select>
                            {/* Dependent Var Config */}
                            {regDependentVar && <VariableConfigPanel variable={regDependentVar} />}
                        </div>
                        
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Biến độc lập (X)</label>
                            <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                                {variables.filter(v => v !== regDependentVar).map(v => {
                                    const isSelected = regIndependentVars.includes(v);
                                    return (
                                        <div key={v} className={`p-3 rounded-lg border transition-all ${isSelected ? 'bg-orange-50 border-orange-200 shadow-sm' : 'border-gray-100 hover:bg-gray-50'}`}>
                                            <div className="flex items-center space-x-3 mb-1">
                                                <input type="checkbox" checked={isSelected} 
                                                    onChange={() => {
                                                        setRegIndependentVars(prev => prev.includes(v) ? prev.filter(i => i !== v) : [...prev, v]);
                                                    }} 
                                                    className="w-4 h-4 text-orange-600 rounded focus:ring-orange-500" 
                                                />
                                                <span className={`text-sm truncate font-medium ${isSelected ? 'text-orange-900' : 'text-gray-700'}`}>{v}</span>
                                            </div>
                                            {/* Independent Var Config */}
                                            {isSelected && <VariableConfigPanel variable={v} compact />}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>

                        <button onClick={runRegressionAnalysis} className="w-full mt-6 bg-orange-600 hover:bg-orange-700 text-white px-4 py-3 rounded-xl font-bold shadow-lg shadow-orange-200 transition-all flex items-center justify-center gap-2 transform active:scale-95">
                            <Calculator className="w-5 h-5" /> Chạy Hồi quy đa biến
                        </button>
                    </div>
                </div>

                <div className="lg:col-span-8 space-y-6">
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden min-h-[600px] flex flex-col">
                        <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
                            <span className="text-sm font-bold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 bg-orange-500 rounded-full"></div>Kết quả Hồi quy (Bảng 2)</span>
                            {combinedTableStats && (
                                <button onClick={() => handleExport(combinedTableStats, getUniqueValues(regDependentVar), true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-sm font-semibold shadow-md transition-transform active:scale-95"><Download className="w-4 h-4" />Xuất Word</button>
                            )}
                        </div>
                        <div className="p-8 bg-gray-50/30 flex-1 flex items-center justify-center">
                            {regressionError ? (
                                <div className="max-w-md p-6 bg-red-50 border border-red-100 rounded-xl text-center">
                                    <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-3" />
                                    <h3 className="text-red-800 font-bold mb-2">Lỗi phân tích</h3>
                                    <p className="text-sm text-red-600">{regressionError}</p>
                                </div>
                            ) : combinedTableStats ? (
                                <ApaPreview 
                                    stats={combinedTableStats} 
                                    config={apaConfig} 
                                    groupVariable={regDependentVar}
                                    groups={getUniqueValues(regDependentVar)}
                                    showRegressionCols={true}
                                />
                            ) : (
                                <div className="text-center text-gray-400 flex flex-col items-center">
                                    <Calculator className="w-16 h-16 opacity-10 mb-4" />
                                    <p className="max-w-xs mx-auto">Chọn biến phụ thuộc và các biến độc lập bên trái, sau đó nhấn "Chạy Hồi quy".</p>
                                    <p className="text-xs mt-2 text-gray-300">Lưu ý: Các biến định tính sẽ được tự động gán mã số.</p>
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