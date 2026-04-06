import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import PdfParser from '../services/pdfParser.js';
import VirtualReviewer from '../services/virtualReviewer.js';
import { generateMindMapSVG, generateMindMapPNG } from '../services/svgGenerator.js';

// ES Module __dirname equivalent
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Configure multer for file uploads with absolute paths
const uploadsDir = path.join(__dirname, '../../uploads');
const cacheDir = path.join(__dirname, '../../uploads/cache');

// Ensure cache directory exists
if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Chinese Filename Fix: Use safe ASCII name for storage, but keep original name in metadata
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  }
});

// Service instances
const pdfParser = new PdfParser();
const virtualReviewer = new VirtualReviewer();

/**
 * POST /api/upload
 * Upload a PDF file
 */
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  res.json({
    success: true,
    file: {
      filename: req.file.filename,
      originalName: req.file.originalname,
      path: req.file.path,
      size: req.file.size
    }
  });
});

/**
 * POST /api/parse
 * Upload and parse a PDF paper (structure + domain elements)
 */
router.post('/parse', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    console.log(`[API] Parsing file: ${req.file.originalname}`);
    // 1. Domain Check
    const domainCheck = await pdfParser.validateDomain(req.file.path);
    if (!domainCheck.isRelevant) {
      // Return 200 with warning, frontend should handle this gracefully
      return res.json({
        success: false,
        warning: true,
        filename: req.file.originalname,
        reason: domainCheck.reasoning || "Paper is not related to Wireless Communications."
      });
    }

    const result = await pdfParser.fullAnalysis(req.file.path);
    
    res.json({
      success: true,
      filename: req.file.originalname,
      ...result
    });
  } catch (error) {
    console.error('[API] Parse error:', error.message);
    res.status(500).json({ 
      error: 'Failed to parse PDF', 
      details: error.message 
    });
  }
});

/**
 * POST /api/parse/structure
 * Extract only paper structure (faster)
 */
router.post('/parse/structure', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    const result = await pdfParser.parseStructure(req.file.path);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ error: 'Failed to parse structure', details: error.message });
  }
});

/**
 * POST /api/parse/domain
 * Extract domain-specific elements only
 */
router.post('/parse/domain', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    const result = await pdfParser.extractDomainElements(req.file.path);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ error: 'Failed to extract domain elements', details: error.message });
  }
});

/**
 * POST /api/review
 * Generate full virtual review
 */
router.post('/review', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    console.log(`[API] Generating review for: ${req.file.originalname}`);
    const result = await virtualReviewer.fullReview(req.file.path);
    
    res.json({
      success: true,
      filename: req.file.originalname,
      ...result
    });
  } catch (error) {
    console.error('[API] Review error:', error.message);
    res.status(500).json({ 
      error: 'Failed to generate review', 
      details: error.message 
    });
  }
});

/**
 * POST /api/review/methodology
 * Generate methodology-focused review
 */
router.post('/review/methodology', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    const result = await virtualReviewer.reviewMethodology(req.file.path);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate methodology review', details: error.message });
  }
});

/**
 * POST /api/review/reproducibility
 * Generate reproducibility-focused review
 */
router.post('/review/reproducibility', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    const result = await virtualReviewer.reviewReproducibility(req.file.path);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate reproducibility review', details: error.message });
  }
});

/**
 * POST /api/review/complexity
 * Generate complexity-focused review
 */
router.post('/review/complexity', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    const result = await virtualReviewer.reviewComplexity(req.file.path);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate complexity review', details: error.message });
  }
});

/**
 * POST /api/analyze
 * Full analysis: parse + review in one call
 */

// Helper to generate Mermaid
const generateMMD = (paper) => {
  const clean = (str) => (str || 'N/A').toString().replace(/[()\[\]{}"'`;]/g, '').replace(/\s+/g, ' ').substring(0, 40).trim();
  const domain = paper.DomainElements || {};
  
  let mmd = `mindmap\n  root(("${clean(paper.PaperMeta?.title)}"))\n    Structure\n`;
  (paper.Sections || []).slice(0, 8).forEach((s, i) => mmd += `      ${clean(s.title)}\n`);
  
  mmd += `    Wireless Pack\n      System Model\n`;
  mmd += `        MIMO: ${clean(domain.SystemModel?.mimoConfig)}\n        Wave: ${clean(domain.SystemModel?.waveform)}\n`;
  mmd += `      Channel\n        ${clean(domain.ChannelModel?.type)}\n`;
  
  return mmd;
};

router.post('/analyze', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    const language = req.body.language || 'English';
    console.log(`[API] Full analysis for: ${req.file.originalname} (Target Language: ${language})`);
    
    // 0. Check Full Response Cache (based on file content hash + language)
    const fileBuffer = fs.readFileSync(req.file.path);
    const fileHash = crypto.createHash('md5').update(fileBuffer).digest('hex');
    const cacheKey = `${fileHash}_${language}_full.json`;
    const cachePath = path.join(cacheDir, cacheKey);
    
    if (fs.existsSync(cachePath)) {
      console.log(`[API] CACHE HIT for: ${req.file.originalname} (${language})`);
      const cachedResponse = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      cachedResponse.isCached = true;
      cachedResponse.filename = req.file.originalname; // Update filename to current
      return res.json(cachedResponse);
    }
    
    console.log(`[API] CACHE MISS, running fresh analysis...`);

    // 1. Domain Check
    const domainCheck = await pdfParser.validateDomain(req.file.path);
    if (!domainCheck.isRelevant) {
      return res.json({
        success: false,
        warning: true,
        filename: req.file.originalname,
        reason: domainCheck.reasoning || "Paper is not related to Wireless Communications."
      });
    }

    // Run parsing and review in parallel
    const results = await Promise.allSettled([
      pdfParser.fullAnalysis(req.file.path, language),
      virtualReviewer.fullReview(req.file.path, language)
    ]);
    
    // Extract results
    const parseResult = results[0].status === 'fulfilled' ? results[0].value : { error: results[0].reason?.message };
    const reviewResult = results[1].status === 'fulfilled' ? results[1].value : { error: results[1].reason?.message };

    // Create Backup
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupsDir = path.join(__dirname, '../../backups');
    const backupBase = path.join(backupsDir, `${timestamp}_${req.file.filename}`);
    
    // Generate visualization files if parse success
    let svgContent = null;
    if (!parseResult.error) {
      try {
        // Generate SVG with language support (browser renders this with proper fonts)
        svgContent = generateMindMapSVG(parseResult, language);
        await fs.promises.writeFile(`${backupBase}.svg`, svgContent, 'utf8');
        console.log('[API] SVG MindMap generated successfully');
        
        // Also save MMD for debugging
        await fs.promises.writeFile(`${backupBase}.mmd`, generateMMD(parseResult));
      } catch (e) {
        console.error('Failed to generate visualization files:', e);
      }
    }

    // SVG URL for frontend (browser will render with correct fonts)
    const mindMapUrl = svgContent ? `/backups/${encodeURIComponent(path.basename(backupBase) + '.svg')}` : null;

    // Save JSON (including SVG content and PNG URL for frontend)
    const fullData = { 
      filename: req.file.originalname, 
      paper: parseResult, 
      review: reviewResult,
      mindMapSVG: svgContent,
      mindMapUrl: mindMapUrl
    };
    await fs.promises.writeFile(`${backupBase}.json`, JSON.stringify(fullData, null, 2));
    
    console.log(`[API] Backup saved to: ${backupBase}`);
    
    const responseData = {
      success: true,
      filename: req.file.originalname,
      paper: parseResult,
      review: reviewResult,
      mindMapSVG: svgContent,
      mindMapUrl: mindMapUrl,
      analyzedAt: new Date().toISOString(),
      backupPath: backupBase
    };
    
    // Save to cache ONLY if paper was parsed successfully (no error)
    if (!parseResult.error) {
      try {
        fs.writeFileSync(cachePath, JSON.stringify(responseData));
        console.log(`[API] Response cached: ${cacheKey}`);
      } catch (e) {
        console.error('[API] Cache save failed:', e.message);
      }
    } else {
      console.log(`[API] Skipping cache (paper parse failed)`);
    }
    
    res.json(responseData);
  } catch (error) {
    console.error('[API] Analysis error:', error.message);
    res.status(500).json({ error: 'Failed to complete analysis', details: error.message });
  }
});

/**
 * POST /api/simulate
 * Extract simulation-ready parameters from a paper
 * This is the core ECE enhancement endpoint
 */
router.post('/simulate', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  try {
    const language = req.body.language || 'English';
    console.log(`[API] Extracting simulation params for: ${req.file.originalname} (Language: ${language})`);
    
    // Extract simulation parameters
    const simParams = await pdfParser.extractSimulationParams(req.file.path, language);
    
    // Calculate additional metrics
    const summary = simParams.extractionSummary || {};
    const config = simParams.SimulationConfig || {};
    
    res.json({
      success: true,
      filename: req.file.originalname,
      simulationConfig: config,
      extractionSummary: summary,
      sourceReferences: simParams.sourceReferences || [],
      
      // ECE Metrics (for thesis)
      eceMetrics: {
        parameterExtractionRate: summary.extractionRate || 0,
        simulationReadinessScore: summary.simulationReadinessScore || 0,
        canRunSimulation: summary.canRunSimulation || false,
        missingCriticalParams: summary.missingCriticalParams || []
      },
      
      analyzedAt: new Date().toISOString()
    });
  } catch (error) {
    console.error('[API] Simulation params extraction error:', error.message);
    res.status(500).json({ 
      error: 'Failed to extract simulation parameters', 
      details: error.message 
    });
  }
});

/**
 * GET /api/health
 * Health check endpoint
 */
router.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'ECE Paper Assistant',
    timestamp: new Date().toISOString()
  });
});

export default router;
