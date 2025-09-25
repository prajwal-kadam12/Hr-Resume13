import pdfParse from 'pdf-parse';
import fs from 'fs';
import { extractCandidateNameFromText } from './textExtractor';

export async function extractCandidateNameFromPDF(filePath: string): Promise<string | null> {
  console.log('PDF fallback extraction called for:', filePath);
  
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
    
    // Extract name using improved text parsing
    const extractedName = extractCandidateNameFromText(text);
    
    if (extractedName) {
      console.log(`Successfully extracted name from PDF: ${extractedName}`);
      return extractedName;
    }
    
    console.log('No name pattern found in PDF content');
    return null;
    
  } catch (error) {
    console.error('Error extracting text from PDF:', error);
    return null;
  }
}

