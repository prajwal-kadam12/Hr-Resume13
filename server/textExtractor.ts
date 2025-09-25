import mammoth from 'mammoth';
import fs from 'fs';
import path from 'path';
import pdfParse from 'pdf-parse';

/**
 * Extract text content from Word documents (.docx)
 */
export async function extractTextFromDocx(filePath: string): Promise<string> {
  try {
    const buffer = fs.readFileSync(filePath);
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  } catch (error) {
    console.error('Error extracting text from DOCX:', error);
    throw error;
  }
}

/**
 * Extract candidate name from text content using various strategies
 */
export function extractCandidateNameFromText(text: string): string | null {
  if (!text || text.trim().length === 0) {
    return null;
  }

  const lines = text.split('\n').map(line => line.trim()).filter(line => line.length > 0);
  
  // Strategy 1: Look for name patterns at the beginning of the document
  const namePatterns = [
    // Full name pattern (2-4 words, title case, reasonable length)
    /^([A-Z][a-z]+(?: [A-Z][a-z]+){1,3})$/,
    // Name with middle initial
    /^([A-Z][a-z]+ [A-Z]\. [A-Z][a-z]+)$/,
    // Name with possible suffix
    /^([A-Z][a-z]+(?: [A-Z][a-z]+){1,3})(?: (?:Jr|Sr|III|PhD|MD))?$/
  ];

  // Check first few lines for potential names
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const line = lines[i];
    
    // Skip lines that are obviously not names
    if (
      line.toLowerCase().includes('resume') ||
      line.toLowerCase().includes('curriculum') ||
      line.toLowerCase().includes('vitae') ||
      line.toLowerCase().includes('cv') ||
      line.toLowerCase().includes('phone') ||
      line.toLowerCase().includes('email') ||
      line.toLowerCase().includes('@') ||
      line.includes('http') ||
      line.length > 50 ||
      line.length < 4
    ) {
      continue;
    }

    // Test against name patterns
    for (const pattern of namePatterns) {
      const match = line.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }

    // Fallback: If line looks like a name (2-4 title-case words)
    const words = line.split(' ').filter(word => word.length > 0);
    if (words.length >= 2 && words.length <= 4) {
      const allTitleCase = words.every(word => 
        /^[A-Z][a-z]*$/.test(word) && word.length > 1
      );
      if (allTitleCase) {
        return words.join(' ');
      }
    }
  }

  // Strategy 2: Look for "Name:" or similar labels
  const nameLabels = [
    /Name:\s*([A-Z][a-z]+(?: [A-Z][a-z]+){1,3})/i,
    /Full Name:\s*([A-Z][a-z]+(?: [A-Z][a-z]+){1,3})/i,
    /Candidate:\s*([A-Z][a-z]+(?: [A-Z][a-z]+){1,3})/i
  ];

  const fullText = lines.join(' ');
  for (const pattern of nameLabels) {
    const match = fullText.match(pattern);
    if (match) {
      return match[1].trim();
    }
  }

  return null;
}

/**
 * Extract text content from PDF documents
 */
export async function extractTextFromPdf(filePath: string): Promise<string | null> {
  try {
    // Read the PDF file
    const pdfBuffer = fs.readFileSync(filePath);
    
    // Parse the PDF to extract text
    const pdfData = await pdfParse(pdfBuffer);
    const text = pdfData.text;
    
    if (!text || text.trim().length === 0) {
      console.log('No text found in PDF');
      return null;
    }
    
    return text.trim();
  } catch (error) {
    console.error('Error extracting text from PDF:', error);
    return null;
  }
}

/**
 * Extract email address from text using regex patterns
 */
export function extractEmailFromText(text: string): string | null {
  if (!text || text.trim().length === 0) {
    return null;
  }

  try {
    // Email regex pattern
    const emailPattern = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
    const emails = text.match(emailPattern);
    
    if (emails && emails.length > 0) {
      // Return the first valid email found, convert to lowercase
      const email = emails[0].toLowerCase();
      
      // Additional validation to ensure it's a reasonable email
      if (email.length > 5 && email.length < 100) {
        console.log(`Extracted email: ${email}`);
        return email;
      }
    }
    
    return null;
  } catch (error) {
    console.error('Error extracting email from text:', error);
    return null;
  }
}

/**
 * Improved filename-based name extraction
 */
export function extractNameFromFilename(filename: string): string | null {
  try {
    const baseName = path.basename(filename, path.extname(filename));
    
    // Remove common prefixes and suffixes
    const cleanName = baseName
      .replace(/^(resume|cv|curriculum|vitae)[-_\s]*/i, '')
      .replace(/[-_\s]*(resume|cv|curriculum|vitae)$/i, '')
      .replace(/[-_\s]*(updated|latest|final|new|\d+)$/i, '')
      .replace(/[-_\s]*\(\d+\)[-_\s]*(copy)?$/i, '')
      .replace(/[-_]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanName || cleanName.length < 4) {
      return null;
    }

    // Convert to title case
    const titleCase = cleanName
      .toLowerCase()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');

    // Check if it looks like a name (2-4 words, reasonable length)
    const words = titleCase.split(' ').filter(word => word.length > 1);
    if (words.length >= 2 && words.length <= 4 && titleCase.length <= 50) {
      
      // Extended list of non-name words (job titles, roles, technical terms, etc.)
      const nonNameWords = [
        // Resume-related terms
        'Resume', 'Curriculum', 'Vitae', 'Updated', 'Latest', 'Final', 'New', 'Copy', 'Document', 'File', 'Version',
        // Job titles and roles
        'Manager', 'Engineer', 'Developer', 'Analyst', 'Director', 'Executive', 'Officer', 'Lead', 'Senior', 'Junior',
        'Assistant', 'Associate', 'Specialist', 'Coordinator', 'Consultant', 'Advisor', 'Representative', 'Agent',
        'Administrator', 'Supervisor', 'Principal', 'Chief', 'Head', 'Vice', 'President', 'Owner', 'Founder',
        // Business and departments
        'Business', 'Development', 'Marketing', 'Sales', 'Finance', 'Operations', 'Human', 'Resources', 'Technology',
        'Information', 'Customer', 'Service', 'Support', 'Quality', 'Assurance', 'Product', 'Project', 'Program',
        'Strategic', 'Research', 'Design', 'Creative', 'Content', 'Digital', 'Social', 'Media', 'Communications',
        // Technical terms
        'Software', 'Hardware', 'Database', 'Network', 'System', 'Application', 'Web', 'Mobile', 'Frontend', 
        'Backend', 'Fullstack', 'Data', 'Analytics', 'Science', 'Machine', 'Learning', 'Artificial', 'Intelligence',
        'Cloud', 'Security', 'DevOps', 'Testing', 'Automation', 'Infrastructure', 'Architecture', 'Platform',
        // Common job descriptors
        'It', 'Hr', 'Ceo', 'Cto', 'Cfo', 'Coo', 'Vp', 'Svp', 'Evp', 'Md', 'Gm', 'Pm', 'Am', 'Sm', 'Tm',
        'Entry', 'Level', 'Experienced', 'Professional', 'Expert', 'Intern', 'Trainee', 'Graduate', 'Student'
      ];
      
      // Check if any word is a job title/role (case insensitive)
      const hasJobTitle = words.some(word => 
        nonNameWords.some(jobWord => word.toLowerCase() === jobWord.toLowerCase())
      );
      
      if (hasJobTitle) {
        console.log(`Rejected filename "${titleCase}" - contains job title/role words`);
        return null;
      }
      
      // Additional validation: check for common patterns that indicate non-names
      const fullText = titleCase.toLowerCase();
      const invalidPatterns = [
        /\b(it|hr|ceo|cto|cfo|coo|vp|svp|evp|md|gm|pm|am|sm|tm)\b/,
        /\b(frontend|backend|fullstack|devops|ui|ux|qa|ba|sa|ta)\b/,
        /\b(java|python|javascript|react|angular|vue|node|sql|html|css)\b/,
        /\b(entry|level|senior|junior|lead|principal|staff|intern)\b/,
        /\b(years?|experience|skilled|expert|professional)\b/,
        /\b(job|position|role|opportunity|opening|vacancy)\b/
      ];
      
      for (const pattern of invalidPatterns) {
        if (pattern.test(fullText)) {
          console.log(`Rejected filename "${titleCase}" - matches invalid pattern: ${pattern}`);
          return null;
        }
      }
      
      // Filter out the explicit non-name words
      const filteredWords = words.filter(word => 
        !nonNameWords.some(jobWord => word.toLowerCase() === jobWord.toLowerCase())
      );
      
      if (filteredWords.length >= 2) {
        // Final validation: ensure it still looks like a proper name
        const candidateName = filteredWords.slice(0, 4).join(' ');
        
        // Check if remaining words look like actual names (mostly alphabetic)
        const validNameWords = filteredWords.every(word => /^[A-Za-z]+$/.test(word));
        if (!validNameWords) {
          console.log(`Rejected filename "${candidateName}" - contains non-alphabetic characters`);
          return null;
        }
        
        return candidateName;
      }
    }

    console.log(`Rejected filename "${titleCase}" - doesn't meet name criteria`);
    return null;
  } catch (error) {
    console.error('Error extracting name from filename:', error);
    return null;
  }
}