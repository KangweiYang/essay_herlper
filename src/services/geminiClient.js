import { GoogleGenerativeAI } from '@google/generative-ai';
import fs from 'fs';

/**
 * Gemini API Client using the official @google/generative-ai SDK
 */
class GeminiClient {
  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    this.hasApiKey = Boolean(apiKey);
    this.genAI = this.hasApiKey ? new GoogleGenerativeAI(apiKey) : null;
    this.model = this.genAI
      ? this.genAI.getGenerativeModel({ model: 'gemini-3-flash-preview' })
      : null;
  }

  ensureConfigured() {
    if (!this.model) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Paper analysis endpoints are disabled until this env var is set.'
      );
    }
  }

  /**
   * Convert file to base64 encoding object for SDK
   */
  fileToPart(filePath, mimeType) {
    return {
      inlineData: {
        data: Buffer.from(fs.readFileSync(filePath)).toString("base64"),
        mimeType
      },
    };
  }

  /**
   * Send multimodal request to Gemini API with PDF
   */
  async analyzeWithPDF(pdfPath, prompt) {
    try {
      this.ensureConfigured();
      console.log(`[GeminiClient] Analyzing PDF with gemini-3-flash-preview...`);
      
      const pdfPart = this.fileToPart(pdfPath, "application/pdf");
      
      const result = await this.model.generateContent([prompt, pdfPart]);
      const response = await result.response;
      return response.text();
    } catch (error) {
      console.error('Gemini SDK Error (PDF):', error.message);
      throw error;
    }
  }

  /**
   * Send multimodal request with an image
   */
  async analyzeImage(imagePath, prompt) {
    try {
      this.ensureConfigured();
      const ext = imagePath.split('.').pop().toLowerCase();
      const mimeType = {
        'png': 'image/png',
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'webp': 'image/webp'
      }[ext] || 'image/png';

      const imagePart = this.fileToPart(imagePath, mimeType);
      
      const result = await this.model.generateContent([prompt, imagePart]);
      const response = await result.response;
      return response.text();
    } catch (error) {
      console.error('Gemini SDK Error (Image):', error.message);
      throw error;
    }
  }

  /**
   * Send text-only prompt to Gemini
   */
  async generateText(prompt) {
    try {
      this.ensureConfigured();
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      return response.text();
    } catch (error) {
      console.error('Gemini SDK Error (Text):', error.message);
      throw error;
    }
  }

  /**
   * Compatibility layer for older calls
   */
  parseStreamResponse(data) {
    // If the data is already a string (from SDK), return it.
    // If it's the old axios response format, this handles it.
    if (typeof data === 'string') return data;
    
    // Legacy parsing logic if needed (Line 180 region from old code)
    try {
      const lines = data.split('\n').filter(line => line.trim());
      let fullText = '';
      for (const line of lines) {
        let jsonStr = line.startsWith('data:') ? line.slice(5).trim() : line;
        if (!jsonStr || jsonStr === '[DONE]') continue;
        const parsed = JSON.parse(jsonStr);
        if (parsed.candidates) {
          fullText += parsed.candidates[0]?.content?.parts[0]?.text || '';
        }
      }
      return fullText;
    } catch (e) {
      return data;
    }
  }
}

export default GeminiClient;
