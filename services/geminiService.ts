import { GoogleGenAI } from "@google/genai";
import { VariableStats } from "../types";

export const generateNoteWithGemini = async (
  stats: VariableStats[], 
  tableTitle: string
): Promise<string> => {
  if (!process.env.API_KEY) {
    console.warn("API Key is missing. Skipping AI generation.");
    return "Vui lòng cấu hình API Key để sử dụng tính năng này.";
  }

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  // Format stats into a readable string for the LLM
  let dataDescription = `Bảng số liệu: "${tableTitle}".\n`;
  stats.forEach(s => {
    dataDescription += `- Biến: ${s.variable}. `;
    if (s.groupStats) {
        Object.entries(s.groupStats).forEach(([group, vals]) => {
             dataDescription += `Nhóm ${group}: ${'mean' in vals ? `Mean=${vals.mean.toFixed(2)}` : `N=${vals.n}`}. `;
        });
        if(s.pValue) dataDescription += `P-value=${s.pValue.toFixed(3)}. `;
    } else {
        dataDescription += `Mean=${s.mean?.toFixed(2) || '-'}, SD=${s.sd?.toFixed(2) || '-'}. `;
    }
    dataDescription += '\n';
  });

  const prompt = `
    Bạn là một chuyên gia thống kê y học. Hãy viết một đoạn "Note" (Ghi chú) ngắn gọn bằng tiếng Việt cho bảng số liệu sau theo phong cách APA 7.
    Giải thích các từ viết tắt (M, SD, n, p) và nhận xét ngắn gọn (1 câu) về kết quả có ý nghĩa thống kê (p < 0.05) nếu có.
    
    Dữ liệu:
    ${dataDescription}
    
    Chỉ trả về nội dung của ghi chú, không cần tiêu đề.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
    });
    return response.text.trim();
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "Không thể tạo ghi chú tự động lúc này. (Lỗi API)";
  }
};