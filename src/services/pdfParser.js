import GeminiClient from './geminiClient.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getPaperStructurePrompt,
  getWirelessDomainPackPrompt,
  getImageAnalysisPrompt,
  getDomainCheckPrompt,
  getSimulationParamsPrompt
} from '../prompts/extractionPrompts.js';

/**
 * PDF Parser Service
 * Extracts structured content from academic papers using Gemini AI
 */
class PdfParser {
  constructor() {
    this.gemini = new GeminiClient();
    
    // Setup Cache Directory
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    this.cacheDir = path.join(__dirname, '../../uploads/cache');
    
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  /**
   * Get Cached Result
   */
  getCache(filePath, language) {
    try {
      const fileBuffer = fs.readFileSync(filePath);
      const hash = crypto.createHash('md5').update(fileBuffer).digest('hex');
      const cacheKey = `${hash}_${language}.json`;
      const cachePath = path.join(this.cacheDir, cacheKey);
      
      if (fs.existsSync(cachePath)) {
        console.log(`[PdfParser] Cache HIT for: ${path.basename(filePath)} (${language})`);
        return JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      }
    } catch (e) {
      console.error('[PdfParser] Cache read failed:', e.message);
    }
    return null;
  }

  /**
   * Save Cache
   */
  saveCache(filePath, language, data) {
    try {
      const fileBuffer = fs.readFileSync(filePath);
      const hash = crypto.createHash('md5').update(fileBuffer).digest('hex');
      const cacheKey = `${hash}_${language}.json`;
      const cachePath = path.join(this.cacheDir, cacheKey);
      
      fs.writeFileSync(cachePath, JSON.stringify(data));
      console.log(`[PdfParser] Cache SAVED: ${cacheKey}`);
    } catch (e) {
      console.error('[PdfParser] Cache write failed:', e.message);
    }
  }

  /**
   * Validate if the paper is relevant to Wireless Communications
   * @param {string} pdfPath - Path to PDF file
   * @returns {Promise<Object>} Validation result { isRelevant, reasoning }
   */
  async validateDomain(pdfPath) {
    console.log(`[PdfParser] Validating domain relevance for: ${pdfPath}`);
    try {
      const response = await this.gemini.analyzeWithPDF(pdfPath, getDomainCheckPrompt());
      const result = this.extractJSON(response);
      console.log(`[PdfParser] Domain validation result: ${JSON.stringify(result)}`);
      return result;
    } catch (error) {
      console.error('[PdfParser] Domain validation failed:', error.message);
      // Fail open if check fails, but log it
      return { isRelevant: true, reasoning: "Domain check failed, proceeding with caution." };
    }
  }

  /**
   * Extract simulation-ready parameters for channel modeling
   * This is the core of the ECE enhancement - Paper-to-Simulation pipeline
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language for output (default: 'English')
   * @returns {Promise<Object>} Simulation configuration parameters
   */
  async extractSimulationParams(pdfPath, language = 'English') {
    console.log(`[PdfParser] Extracting simulation parameters from: ${pdfPath} (Language: ${language})`);
    
    try {
      const response = await this.gemini.analyzeWithPDF(pdfPath, getSimulationParamsPrompt(language));
      const parsed = this.extractJSON(response);
      
      // Log extraction summary
      const summary = parsed.extractionSummary || {};
      console.log(`[PdfParser] Simulation params extracted: ${summary.totalParamsExtracted || 0}/${summary.totalParamsRequired || 20}`);
      console.log(`[PdfParser] Simulation readiness score: ${summary.simulationReadinessScore || 0}%`);
      console.log(`[PdfParser] Can run simulation: ${summary.canRunSimulation ? 'YES' : 'NO'}`);
      
      if (summary.missingCriticalParams?.length > 0) {
        console.log(`[PdfParser] Missing critical params: ${summary.missingCriticalParams.join(', ')}`);
      }
      
      return parsed;
    } catch (error) {
      console.error('[PdfParser] Simulation params extraction failed:', error.message);
      throw error;
    }
  }

  /**
   * Parse PDF and extract basic structure
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language for output (default: 'English')
   * @returns {Promise<Object>} Parsed paper structure
   */
  async parseStructure(pdfPath, language = 'English') {
    console.log(`[PdfParser] Parsing structure from: ${pdfPath} (Language: ${language})`);
    
    try {
      const response = await this.gemini.analyzeWithPDF(pdfPath, getPaperStructurePrompt(language));
      const parsed = this.extractJSON(response);
      
      console.log(`[PdfParser] Successfully extracted structure for: ${parsed.PaperMeta?.title || 'Unknown'}`);
      return parsed;
    } catch (error) {
      console.error('[PdfParser] Structure parsing failed:', error.message);
      throw error;
    }
  }

  /**
   * Extract wireless domain-specific parameters
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language for output (default: 'English')
   * @returns {Promise<Object>} Domain-specific parameters
   */
  async extractDomainElements(pdfPath, language = 'English') {
    console.log(`[PdfParser] Extracting domain elements from: ${pdfPath} (Language: ${language})`);
    
    try {
      const response = await this.gemini.analyzeWithPDF(pdfPath, getWirelessDomainPackPrompt(language));
      const parsed = this.extractJSON(response);
      
      // Handle new DomainPackage structure
      let domainData = parsed;
      if (parsed.DomainPackage) {
        const pkg = parsed.DomainPackage;
        // Flatten for backward compatibility while preserving new structure
        domainData = {
          // New hierarchical fields
          DomainPackage: pkg,
          completenessScore: pkg.completenessScore || 0,
          // Flatten for legacy access
          SystemModel: pkg.coreEntities?.SystemModel || {},
          ChannelModel: pkg.coreEntities?.ChannelModel || {},
          SimulationParams: pkg.configurationValues?.SimulationParams || {},
          Metrics: pkg.configurationValues?.Metrics || {},
          Assumptions: pkg.metadata?.Assumptions || {},
          ReproducibilityInfo: pkg.metadata?.ReproducibilityInfo || {}
        };
      }
      
      // Normalize units
      this.normalizeUnits(domainData);
      
      console.log(`[PdfParser] Successfully extracted domain elements (completeness: ${domainData.completenessScore || 'N/A'})`);
      return domainData;
    } catch (error) {
      console.error('[PdfParser] Domain extraction failed:', error.message);
      throw error;
    }
  }

  /**
   * Full paper analysis - combines structure and domain extraction
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language for output (default: 'English')
   * @returns {Promise<Object>} Complete paper analysis
   */
  async fullAnalysis(pdfPath, language = 'English') {
    console.log(`[PdfParser] Starting full analysis of: ${pdfPath} (Language: ${language})`);
    
    // 1. Check Cache
    const cached = this.getCache(pdfPath, language);
    if (cached) {
      cached.isCached = true;
      return cached;
    }

    // 2. Run Analysis (No Cache)
    console.log('[PdfParser] Cache MISS, running fresh analysis...');
    
    // Run structure and domain extraction in parallel
    const [structure, domainElements] = await Promise.all([
      this.parseStructure(pdfPath, language),
      this.extractDomainElements(pdfPath, language)
    ]);

    // 3. Build result, save to cache, then return
    const result = {
      ...structure,
      DomainElements: domainElements,
      analyzedAt: new Date().toISOString()
    };

    this.saveCache(pdfPath, language, result);

    return result;
  }

  /**
   * Extract JSON from model response (handles markdown code blocks)
   * @param {string} response - Raw model response
   * @returns {Object} Parsed JSON object
   */
  extractJSON(response) {
    let jsonStr = response;
    
    // Try to extract JSON from markdown code blocks
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }
    
    // Try to find JSON object directly
    const jsonStart = jsonStr.indexOf('{');
    const jsonEnd = jsonStr.lastIndexOf('}');
    
    if (jsonStart !== -1 && jsonEnd !== -1) {
      jsonStr = jsonStr.slice(jsonStart, jsonEnd + 1);
    } else {
      throw new Error('No valid JSON found in response');
    }

    try {
      return JSON.parse(jsonStr);
    } catch (e) {
      // Attempt 1: Fix unescaped backslashes
      try {
        const fixedStr = jsonStr.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
        return JSON.parse(fixedStr);
      } catch (e2) {
        // Attempt 2: JavaScript Object evaluation
        try {
           if (/^[\s\n]*\{[\s\S]*\}[\s\n]*$/.test(jsonStr) && !/function|=>|class/.test(jsonStr)) {
              return new Function('return ' + jsonStr)();
           }
           throw new Error('Unsafe content for eval');
        } catch (e3) {
           console.error('[PdfParser] JSON Parse Error:', e.message);
           console.error('[PdfParser] Eval Error:', e3.message);
           throw e;
        }
      }
    }
  }

  /**
   * Normalize units to standard format
   * @param {Object} data - Domain elements data
   */
  normalizeUnits(data) {
    if (!data.SimulationParams) return;
    
    const params = data.SimulationParams;
    
    // Normalize frequency to Hz
    if (params.carrierFrequency?.value && params.carrierFrequency?.unit) {
      const multipliers = { 'Hz': 1, 'kHz': 1e3, 'MHz': 1e6, 'GHz': 1e9 };
      const mult = multipliers[params.carrierFrequency.unit] || 1;
      params.carrierFrequency.valueHz = params.carrierFrequency.value * mult;
    }
    
    // Normalize bandwidth to Hz
    if (params.bandwidth?.value && params.bandwidth?.unit) {
      const multipliers = { 'Hz': 1, 'kHz': 1e3, 'MHz': 1e6, 'GHz': 1e9 };
      const mult = multipliers[params.bandwidth.unit] || 1;
      params.bandwidth.valueHz = params.bandwidth.value * mult;
    }
  }
}

export default PdfParser;
