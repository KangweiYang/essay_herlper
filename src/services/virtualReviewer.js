import GeminiClient from './geminiClient.js';
import {
  getMethodologyReviewPrompt,
  getReproducibilityReviewPrompt,
  getComplexityReviewPrompt
} from '../prompts/extractionPrompts.js';

/**
 * Virtual Reviewer Service
 * Generates evidence-based academic reviews with source tracking
 */
class VirtualReviewer {
  constructor() {
    this.gemini = new GeminiClient();
  }

  /**
   * Generate methodology review
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language (default: 'English')
   * @returns {Promise<Object>} Methodology review with evidence links
   */
  async reviewMethodology(pdfPath, language = 'English') {
    console.log(`[VirtualReviewer] Generating methodology review... (Language: ${language})`);
    
    try {
      const response = await this.gemini.analyzeWithPDF(pdfPath, getMethodologyReviewPrompt(language));
      const parsed = this.extractJSON(response);
      
      return {
        reviewType: 'methodology',
        reviewerRole: 'Methods & Theory Specialist',
        ...parsed,
        generatedAt: new Date().toISOString()
      };
    } catch (error) {
      console.error('[VirtualReviewer] Methodology review failed:', error.message);
      throw error;
    }
  }

  /**
   * Generate reproducibility review
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language (default: 'English')
   * @returns {Promise<Object>} Reproducibility review with evidence links
   */
  async reviewReproducibility(pdfPath, language = 'English') {
    console.log(`[VirtualReviewer] Generating reproducibility review... (Language: ${language})`);
    
    try {
      const response = await this.gemini.analyzeWithPDF(pdfPath, getReproducibilityReviewPrompt(language));
      const parsed = this.extractJSON(response);
      
      return {
        reviewType: 'reproducibility',
        reviewerRole: 'Experiments & Data Specialist',
        ...parsed,
        generatedAt: new Date().toISOString()
      };
    } catch (error) {
      console.error('[VirtualReviewer] Reproducibility review failed:', error.message);
      throw error;
    }
  }

  /**
   * Generate complexity and feasibility review
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language (default: 'English')
   * @returns {Promise<Object>} Complexity review with evidence links
   */
  async reviewComplexity(pdfPath, language = 'English') {
    console.log(`[VirtualReviewer] Generating complexity review... (Language: ${language})`);
    
    try {
      const response = await this.gemini.analyzeWithPDF(pdfPath, getComplexityReviewPrompt(language));
      const parsed = this.extractJSON(response);
      
      return {
        reviewType: 'complexity',
        reviewerRole: 'Implementation & Feasibility Specialist',
        ...parsed,
        generatedAt: new Date().toISOString()
      };
    } catch (error) {
      console.error('[VirtualReviewer] Complexity review failed:', error.message);
      throw error;
    }
  }

  /**
   * Generate comprehensive review from all three perspectives
   * @param {string} pdfPath - Path to PDF file
   * @param {string} language - Target language (default: 'English')
   * @returns {Promise<Object>} Comprehensive review report
   */
  async fullReview(pdfPath, language = 'English') {
    console.log(`[VirtualReviewer] Starting comprehensive review... (Language: ${language})`);
    
    // Run all reviews in parallel
    const [methodology, reproducibility, complexity] = await Promise.all([
      this.reviewMethodology(pdfPath, language),
      this.reviewReproducibility(pdfPath, language),
      this.reviewComplexity(pdfPath, language)
    ]);

    // Aggregate reviews
    const allOpinions = [
      ...(methodology.opinions || []),
      ...(reproducibility.opinions || []),
      ...(complexity.opinions || [])
    ];

    // Calculate summary statistics
    const summary = this.calculateSummary(allOpinions);

    return {
      reviews: {
        methodology,
        reproducibility,
        complexity
      },
      summary,
      totalOpinions: allOpinions.length,
      generatedAt: new Date().toISOString()
    };
  }

  /**
   * Calculate review summary statistics
   * @param {Array} opinions - All review opinions
   * @returns {Object} Summary statistics
   */
  calculateSummary(opinions) {
    const severityCounts = { major: 0, minor: 0, positive: 0 };
    const dimensionCounts = {};

    for (const opinion of opinions) {
      // Count by severity
      if (opinion.severity) {
        severityCounts[opinion.severity] = (severityCounts[opinion.severity] || 0) + 1;
      }
      
      // Count by dimension
      if (opinion.dimension) {
        dimensionCounts[opinion.dimension] = (dimensionCounts[opinion.dimension] || 0) + 1;
      }
    }

    // Calculate overall recommendation
    let recommendation = 'Accept';
    if (severityCounts.major > 2) {
      recommendation = 'Reject';
    } else if (severityCounts.major > 0) {
      recommendation = 'Major Revision';
    } else if (severityCounts.minor > 3) {
      recommendation = 'Minor Revision';
    }

    return {
      severityCounts,
      dimensionCounts,
      recommendation,
      majorIssues: severityCounts.major,
      minorIssues: severityCounts.minor,
      positivePoints: severityCounts.positive
    };
  }

  /**
   * Extract JSON from model response
   * @param {string} response - Raw model response
   * @returns {Object} Parsed JSON object
   */
  extractJSON(response) {
    let jsonStr = response;
    
    // Extract from markdown code blocks if present
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }
    
    // Find first { and last }
    const jsonStart = jsonStr.indexOf('{');
    const jsonEnd = jsonStr.lastIndexOf('}');
    
    if (jsonStart !== -1 && jsonEnd !== -1) {
      jsonStr = jsonStr.slice(jsonStart, jsonEnd + 1);
    } else {
      throw new Error('No valid JSON structure found');
    }

    try {
      return JSON.parse(jsonStr);
    } catch (e) {
      // Attempt 1: Fix unescaped backslashes
      try {
        const fixedStr = jsonStr.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
        return JSON.parse(fixedStr);
      } catch (e2) {
        // Attempt 2: Strip control characters (naive)
        try {
          const cleanStr = jsonStr.replace(/[\x00-\x1F\x7F-\x9F]/g, "");
          return JSON.parse(cleanStr);
        } catch (e3) {
          // Attempt 3: JavaScript Object evaluation (handles newlines, trailing commas, comments)
          // Security Note: Validating that it looks like JSON/JS object structure first
          try {
             // Basic sanity check to prevent arbitrary code execution
             if (/^[\s\n]*\{[\s\S]*\}[\s\n]*$/.test(jsonStr) && !/function|=>|class/.test(jsonStr)) {
                return new Function('return ' + jsonStr)();
             }
             throw new Error('Unsafe content for eval');
          } catch (e4) {
             console.error('[ExtractJSON] All parse attempts failed.');
             console.error('[ExtractJSON] Original Error:', e.message);
             console.error('[ExtractJSON] Eval Error:', e4.message);
             console.error('[ExtractJSON] Snippet:', jsonStr.substring(0, 200) + '...');
             throw e; // Throw original error for clarity
          }
        }
      }
    }
  }
}

export default VirtualReviewer;
