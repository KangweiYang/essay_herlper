import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import apiRoutes from './routes/api.js';

// Load environment variables
dotenv.config();

// ES Module __dirname equivalent
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure required directories exist
const uploadsDir = path.join(__dirname, '../uploads');
const backupsDir = path.join(__dirname, '../backups');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  console.log('[Server] Created uploads directory');
}
if (!fs.existsSync(backupsDir)) {
  fs.mkdirSync(backupsDir, { recursive: true });
  console.log('[Server] Created backups directory');
}

// Initialize Express app
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static files for uploads
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use('/backups', express.static(path.join(__dirname, '../backups')));

// Serve frontend static files
app.use(express.static(path.join(__dirname, '../frontend')));

// API Routes
app.use('/api', apiRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    name: 'ECE Intelligent Paper Reading Assistant',
    version: '1.0.0',
    description: 'AI-powered academic paper analysis for wireless communications',
    endpoints: {
      health: 'GET /api/health',
      upload: 'POST /api/upload',
      parse: 'POST /api/parse',
      parseStructure: 'POST /api/parse/structure',
      parseDomain: 'POST /api/parse/domain',
      review: 'POST /api/review',
      reviewMethodology: 'POST /api/review/methodology',
      reviewReproducibility: 'POST /api/review/reproducibility',
      reviewComplexity: 'POST /api/review/complexity',
      fullAnalysis: 'POST /api/analyze',
      recoveryRun: 'POST /api/recovery/run'
    },
    documentation: 'Upload a PDF file to any parse or review endpoint to analyze it.'
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('[Server Error]:', err.message);
  
  if (err.message === 'Only PDF files are allowed') {
    return res.status(400).json({ error: err.message });
  }
  
  res.status(500).json({ 
    error: 'Internal server error', 
    message: err.message 
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║     ECE Intelligent Paper Reading Assistant                ║
║     Server running on http://localhost:${PORT}                ║
╠════════════════════════════════════════════════════════════╣
║  Endpoints:                                                ║
║  • POST /api/parse       - Parse PDF structure & domain    ║
║  • POST /api/review      - Generate virtual review         ║
║  • POST /api/analyze     - Full analysis (parse + review)  ║
╚════════════════════════════════════════════════════════════╝
  `);
});

export default app;
