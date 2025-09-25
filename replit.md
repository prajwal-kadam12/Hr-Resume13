# Overview

This is an HR Resume Management System built as a full-stack web application. The system allows HR professionals to upload, manage, view, and search through resume documents. It provides a clean, modern interface for handling PDF, DOC, and DOCX resume files with features like drag-and-drop upload, document preview, and comprehensive search functionality.

The application follows a modern web development stack with React on the frontend, Express.js on the backend, and PostgreSQL for data persistence, all tied together with TypeScript for type safety.

# Recent Changes

- **September 25, 2025**: Successfully set up GitHub import in Replit environment
  - Fixed port configuration: Frontend on port 5000, backend uses port 5000, Python service on port 7001
  - Set up PostgreSQL database with Drizzle ORM and pushed schema successfully
  - Installed Node.js dependencies and Python dependencies including spaCy
  - Downloaded and configured spaCy English model (en_core_web_sm)
  - Configured Vite to allow all hosts for Replit proxy support (host: "0.0.0.0", allowedHosts: true)
  - Set up Frontend Server workflow on port 5000 with webview output type
  - Verified database connection and API endpoints working (GET /api/resumes responds correctly)
  - Confirmed AI models can load: name extraction, email extraction, spaCy fallback
  - Set up deployment configuration for autoscale with npm build/start commands
  - Application successfully running and accessible through webview

- **September 25, 2025**: Added comprehensive PostgreSQL query functionality
  - Extended storage interface with 6 new query methods for advanced search and filtering
  - Added 6 new API endpoints with proper validation and error handling:
    - GET /api/resumes/stats - Resume statistics and analytics
    - GET /api/resumes/search/name/:name - Search by candidate name
    - GET /api/resumes/filter/type/:fileType - Filter by file type (pdf, doc, docx)
    - GET /api/resumes/filter/email-domain/:domain - Filter by email domain
    - GET /api/resumes/recent/:days - Get recent uploads (last N days)
    - POST /api/resumes/advanced-search - Multi-criteria search with date ranges
  - Implemented file type mapping between API tokens and MIME types
  - Added Zod schema validation for complex requests
  - Enhanced date validation with proper error handling (400 vs 500 errors)
  - Fixed route ordering to prevent conflicts
  - All endpoints tested and working with proper validation

- **September 24, 2025**: Successfully integrated AI model files for enhanced name and email extraction
  - Created Module folder structure in `python_extractor/Module/`
  - Connected `name_extraction_model.pkl` and `email_extraction_model.pkl` AI models
  - Updated Python microservice to use AI models as primary extraction method
  - Added multi-layered extraction: AI models → spaCy/regex fallbacks
  - Added new `/extract` and `/extract/email` API endpoints
  - All services confirmed working with health checks passing

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Framework**: React 18 with TypeScript using Vite as the build tool
- **UI Library**: Shadcn/UI components built on top of Radix UI primitives
- **Styling**: Tailwind CSS with a custom design system using CSS variables
- **State Management**: TanStack Query (React Query) for server state management
- **Routing**: Wouter for lightweight client-side routing
- **Form Handling**: React Hook Form with Zod validation

## Backend Architecture
- **Runtime**: Node.js with Express.js framework
- **Language**: TypeScript with ES modules
- **File Upload**: Multer middleware for handling multipart/form-data
- **Development Server**: Custom Vite integration for hot module replacement
- **API Design**: RESTful endpoints with structured JSON responses
- **Error Handling**: Centralized error middleware with proper HTTP status codes

## Data Storage
- **Database**: PostgreSQL with Drizzle ORM for type-safe database operations
- **Schema Management**: Drizzle Kit for migrations and schema changes
- **Connection**: Neon Database serverless PostgreSQL
- **Fallback**: In-memory storage implementation for development/testing
- **File Storage**: Local filesystem storage in uploads directory

## Authentication & Security
- **File Validation**: Strict file type checking (PDF, DOC, DOCX only)
- **File Size Limits**: 10MB maximum file size
- **Input Sanitization**: Zod schema validation for all inputs
- **CORS**: Configured for cross-origin requests

## External Dependencies

### Database Services
- **Neon Database**: Serverless PostgreSQL hosting
- **Drizzle ORM**: Type-safe database toolkit with PostgreSQL dialect

### UI & Styling
- **Shadcn/UI**: Pre-built accessible component library
- **Radix UI**: Low-level UI primitives for accessibility
- **Tailwind CSS**: Utility-first CSS framework
- **Lucide React**: Icon library

### Development Tools
- **Vite**: Fast build tool and development server
- **TypeScript**: Static type checking
- **ESBuild**: Fast JavaScript bundler for production

### File Handling
- **Multer**: Node.js middleware for file uploads
- **File System**: Node.js native fs module for file operations

### State Management
- **TanStack Query**: Server state synchronization and caching
- **React Hook Form**: Form state management and validation
- **Zod**: Runtime type validation and parsing