import type { Express, Request } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertResumeSchema } from "@shared/schema";
import multer, { type MulterError } from "multer";
import path from "path";
import fs from "fs";
import { z } from "zod";
import { extractTextFromDocx, extractCandidateNameFromText, extractNameFromFilename, extractEmailFromText, extractTextFromPdf } from "./textExtractor";

// Extend Express Request to include file property
interface MulterRequest extends Request {
  file?: Express.Multer.File;
}

// Configure multer for file uploads
const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Python name extraction service configuration
const EXTRACTOR_URL = process.env.EXTRACTOR_URL || 'http://127.0.0.1:8008';

/**
 * Extract name and email from file using Python AI service
 */
async function extractNameFromFile(filePath: string): Promise<{name: string | null, email: string | null} | null> {
  try {
    // Use native Node.js modules instead of undici for better compatibility
    const fs = await import('fs');
    const form = new FormData();
    
    // Create a file blob from the file path
    const fileBuffer = fs.readFileSync(filePath);
    const fileName = filePath.split('/').pop() || 'resume.pdf';
    const blob = new Blob([fileBuffer], { type: 'application/pdf' });
    
    form.append('file', blob, fileName);
    
    const response = await fetch(`${EXTRACTOR_URL}/extract`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(5001), // 5 second timeout
    });
    
    if (!response.ok) {
      throw new Error(`Python service responded with ${response.status}`);
    }
    
    const result = await response.json();
    return {
      name: result.name || null,
      email: result.email || null
    };
  } catch (error) {
    console.error('Python AI extraction service error:', error);
    throw error;
  }
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req: Request, file: Express.Multer.File, cb: (error: Error | null, destination: string) => void) => {
      cb(null, uploadDir);
    },
    filename: (req: Request, file: Express.Multer.File, cb: (error: Error | null, filename: string) => void) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
  }),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const allowedTypes = ['.pdf', '.doc', '.docx'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, DOC, and DOCX files are allowed'));
    }
  }
});

// File type mapping for API
const FILE_TYPE_MAP: Record<string, string> = {
  'pdf': 'application/pdf',
  'doc': 'application/msword', 
  'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

// Validation schemas
const advancedSearchSchema = z.object({
  name: z.string().optional(),
  email: z.string().optional(),
  fileType: z.enum(['pdf', 'doc', 'docx']).optional(),
  position: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional()
});

export async function registerRoutes(app: Express): Promise<Server> {
  // Get all resumes
  app.get("/api/resumes", async (req, res) => {
    try {
      const resumes = await storage.getAllResumes();
      res.json(resumes);
    } catch (error) {
      console.error("Error fetching resumes:", error);
      res.status(500).json({ message: "Failed to fetch resumes" });
    }
  });

  // Get resume statistics - MOVED ABOVE :id route
  app.get("/api/resumes/stats", async (req, res) => {
    try {
      const stats = await storage.getResumeStats();
      res.json(stats);
    } catch (error) {
      console.error("Error getting resume stats:", error);
      res.status(500).json({ message: "Failed to get resume statistics" });
    }
  });

  // Search resumes by candidate name
  app.get("/api/resumes/search/name/:name", async (req, res) => {
    try {
      const resumes = await storage.searchByName(req.params.name);
      res.json(resumes);
    } catch (error) {
      console.error("Error searching by name:", error);
      res.status(500).json({ message: "Failed to search resumes by name" });
    }
  });

  // Filter resumes by file type - with proper MIME type mapping
  app.get("/api/resumes/filter/type/:fileType", async (req, res) => {
    try {
      const fileType = req.params.fileType.toLowerCase();
      const mimeType = FILE_TYPE_MAP[fileType];
      
      if (!mimeType) {
        return res.status(400).json({ message: "Invalid file type. Supported: pdf, doc, docx" });
      }
      
      const resumes = await storage.filterByFileType(mimeType);
      res.json(resumes);
    } catch (error) {
      console.error("Error filtering by file type:", error);
      res.status(500).json({ message: "Failed to filter resumes by file type" });
    }
  });

  // Filter resumes by email domain
  app.get("/api/resumes/filter/email-domain/:domain", async (req, res) => {
    try {
      const resumes = await storage.filterByEmailDomain(req.params.domain);
      res.json(resumes);
    } catch (error) {
      console.error("Error filtering by email domain:", error);
      res.status(500).json({ message: "Failed to filter resumes by email domain" });
    }
  });

  // Get recent uploads (last N days)
  app.get("/api/resumes/recent/:days?", async (req, res) => {
    try {
      const days = parseInt(req.params.days || '7');
      if (isNaN(days) || days < 1) {
        return res.status(400).json({ message: "Days must be a positive number" });
      }
      const resumes = await storage.getRecentUploads(days);
      res.json(resumes);
    } catch (error) {
      console.error("Error getting recent uploads:", error);
      res.status(500).json({ message: "Failed to get recent uploads" });
    }
  });

  // Search resumes (general search)
  app.get("/api/resumes/search/:query", async (req, res) => {
    try {
      const resumes = await storage.searchResumes(req.params.query);
      res.json(resumes);
    } catch (error) {
      res.status(500).json({ message: "Failed to search resumes" });
    }
  });

  // Advanced search with multiple filters - with validation
  app.post("/api/resumes/advanced-search", async (req, res) => {
    try {
      const validatedFilters = advancedSearchSchema.parse(req.body);
      
      // Check if at least one filter is provided
      const hasFilters = Object.values(validatedFilters).some(value => value !== undefined && value !== '');
      if (!hasFilters) {
        return res.status(400).json({ message: "At least one search filter must be provided" });
      }
      
      // Convert to proper storage interface types
      const filters: {
        name?: string;
        email?: string;
        fileType?: string;
        position?: string;
        dateFrom?: Date;
        dateTo?: Date;
      } = { ...validatedFilters };
      
      // Convert file type to MIME type if provided
      if (validatedFilters.fileType) {
        filters.fileType = FILE_TYPE_MAP[validatedFilters.fileType];
      }
      
      // Convert and validate date strings
      if (validatedFilters.dateFrom) {
        const dateFrom = new Date(validatedFilters.dateFrom);
        if (!isFinite(dateFrom.getTime())) {
          return res.status(400).json({ message: "Invalid dateFrom format. Use ISO date string (YYYY-MM-DD)" });
        }
        filters.dateFrom = dateFrom;
      }
      
      if (validatedFilters.dateTo) {
        const dateTo = new Date(validatedFilters.dateTo);
        if (!isFinite(dateTo.getTime())) {
          return res.status(400).json({ message: "Invalid dateTo format. Use ISO date string (YYYY-MM-DD)" });
        }
        filters.dateTo = dateTo;
      }
      
      // Validate date range if both dates provided
      if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
        return res.status(400).json({ message: "dateFrom must be before or equal to dateTo" });
      }
      
      const resumes = await storage.advancedSearch(filters);
      res.json(resumes);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid search filters", errors: error.errors });
      }
      console.error("Error in advanced search:", error);
      res.status(500).json({ message: "Failed to perform advanced search" });
    }
  });

  // Get specific resume
  app.get("/api/resumes/:id", async (req, res) => {
    try {
      const resume = await storage.getResume(req.params.id);
      if (!resume) {
        return res.status(404).json({ message: "Resume not found" });
      }
      res.json(resume);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch resume" });
    }
  });

  // Upload resume
  app.post("/api/resumes/upload", upload.single('resume'), async (req: MulterRequest, res) => {
    try {
      console.log('Upload route called');
      if (!req.file) {
        console.error('No file uploaded');
        return res.status(400).json({ message: "No file uploaded" });
      }

      let candidateName = req.body.candidateName || null;
      let candidateEmail = req.body.candidateEmail || null;
      
      // Multi-stage extraction process using AI models
      
      // Stage 1: Try AI-based extraction for both name and email
      if ((!candidateName || !candidateEmail) && (req.file.mimetype === 'application/pdf' || req.file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')) {
        try {
          const extractionResult = await extractNameFromFile(req.file.path);
          if (extractionResult) {
            if (!candidateName && extractionResult.name) {
              candidateName = extractionResult.name;
              console.log(`AI service extracted name: ${candidateName}`);
            }
            if (!candidateEmail && extractionResult.email) {
              candidateEmail = extractionResult.email;
              console.log(`AI service extracted email: ${candidateEmail}`);
            }
          }
        } catch (err) {
          console.error('Error extracting data using AI service:', err);
        }
      }

      // Stage 2: Document-specific text extraction (for both name and email)
      if (!candidateName || !candidateEmail) {
        try {
          let documentText = '';
          
          if (req.file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
            // Extract text from Word document
            console.log('Attempting DOCX text extraction for:', req.file.path);
            documentText = await extractTextFromDocx(req.file.path);
          } else if (req.file.mimetype === 'application/pdf') {
            // Extract text from PDF for both name and email
            console.log('PDF fallback extraction called for:', req.file.path);
            documentText = await extractTextFromPdf(req.file.path) || '';
            
            // Also use the existing specialized PDF name extraction as backup
            if (!candidateName) {
              const { extractCandidateNameFromPDF } = await import('./extractName');
              const extractedName = await extractCandidateNameFromPDF(req.file.path);
              if (extractedName) {
                candidateName = extractedName;
                console.log(`Extracted name from PDF content: ${candidateName}`);
              }
            }
          }
          
          // Extract name and email from document text (primarily for DOCX)
          if (documentText) {
            if (!candidateName) {
              const extractedName = extractCandidateNameFromText(documentText);
              if (extractedName) {
                candidateName = extractedName;
                console.log(`Extracted name from DOCX content: ${candidateName}`);
              }
            }
            
            if (!candidateEmail) {
              const extractedEmail = extractEmailFromText(documentText);
              if (extractedEmail) {
                candidateEmail = extractedEmail;
                console.log(`Extracted email from DOCX content: ${candidateEmail}`);
              }
            }
          }
        } catch (textExtractionErr) {
          console.error('Document text extraction failed:', textExtractionErr);
        }
      }

      // Stage 3: Improved filename-based extraction as final fallback
      if (!candidateName && req.file.originalname) {
        try {
          const extractedName = extractNameFromFilename(req.file.originalname);
          if (extractedName) {
            candidateName = extractedName;
            console.log(`Extracted name from filename: ${candidateName}`);
          }
        } catch (fallbackErr) {
          console.error('Filename-based name extraction failed:', fallbackErr);
        }
      }
      const resumeData = {
        fileName: req.file.filename,
        originalName: req.file.originalname,
        fileSize: req.file.size,
        fileType: req.file.mimetype,
        candidateName,
        email: candidateEmail,
        position: req.body.position || null,
        filePath: req.file.path,
      };
      console.log('Resume data:', resumeData);

      let validatedData;
      try {
        validatedData = insertResumeSchema.parse(resumeData);
      } catch (zodError) {
        console.error('Zod validation error:', zodError);
        const zErr = zodError instanceof z.ZodError ? zodError : undefined;
        return res.status(400).json({ message: "Invalid resume data", errors: zErr ? zErr.errors : zodError });
      }

      let resume;
      try {
        resume = await storage.createResume(validatedData);
        console.log('Resume inserted:', resume);
      } catch (dbError) {
        console.error('DB Insert Error:', dbError);
        return res.status(500).json({ message: "Database insert failed", error: dbError instanceof Error ? dbError.message : String(dbError) });
      }
      res.status(201).json(resume);
    } catch (error) {
      console.error('General upload error:', error);
      res.status(500).json({ message: "Failed to upload resume", error: error instanceof Error ? error.message : String(error) });
    }
  });

  // Delete resume
  app.delete("/api/resumes/:id", async (req, res) => {
    try {
      const resume = await storage.getResume(req.params.id);
      if (!resume) {
        return res.status(404).json({ message: "Resume not found" });
      }

      // Delete file from filesystem
      if (fs.existsSync(resume.filePath)) {
        fs.unlinkSync(resume.filePath);
      }

      await storage.deleteResume(req.params.id);
      res.json({ message: "Resume deleted successfully" });
    } catch (error) {
      res.status(500).json({ message: "Failed to delete resume" });
    }
  });


  // Serve uploaded files - Fixed security vulnerability
  app.get("/api/files/:filename", (req, res) => {
    const filename = req.params.filename;
    
    // Security: Prevent path traversal attacks
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return res.status(400).json({ message: "Invalid filename" });
    }
    
    const filePath = path.join(uploadDir, filename);
    
    // Check if file exists
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: "File not found" });
    }
    
    // Set appropriate headers for different file types
    const ext = path.extname(filename).toLowerCase();
    if (ext === '.pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="' + filename + '"');
      // Security: Prevent clickjacking attacks
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
      res.setHeader('Cache-Control', 'private, max-age=3600'); // Private cache for security
      res.setHeader('Accept-Ranges', 'bytes');
      // Security: No wildcard CORS for sensitive files
      res.setHeader('X-Content-Type-Options', 'nosniff');
    } else if (ext === '.doc') {
      res.setHeader('Content-Type', 'application/msword');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    } else if (ext === '.docx') {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
    
    // Use res.sendFile with root option for security
    res.sendFile(filename, { root: uploadDir }, (err) => {
      if (err && !res.headersSent) {
        res.status(404).json({ message: "File not found" });
      }
    });
  });

  const httpServer = createServer(app);
  return httpServer;
}
