import os
import tempfile
import re
from flask import Flask, request, jsonify
import fitz  # PyMuPDF
import docx2txt
import joblib
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 10 * 1024 * 1024  # 10MB max file size

# AI Model paths in Module folder
BASE_DIR = os.path.dirname(__file__)
MODULE_DIR = os.path.join(BASE_DIR, 'Module')
NAME_MODEL_PATH = os.path.join(MODULE_DIR, 'name_extraction_model.pkl')
EMAIL_MODEL_PATH = os.path.join(MODULE_DIR, 'email_extraction_model.pkl')

# Load AI models
name_model = None
email_model = None
nlp = None

try:
    # Load the name extraction AI model
    if os.path.exists(NAME_MODEL_PATH):
        name_model = joblib.load(NAME_MODEL_PATH)
        print("AI name extraction model loaded successfully from Module folder")
    else:
        print(f"Warning: Name extraction model not found at {NAME_MODEL_PATH}")
except Exception as e:
    print(f"Warning: Could not load name extraction AI model: {e}")

try:
    # Load the email extraction AI model
    if os.path.exists(EMAIL_MODEL_PATH):
        email_model = joblib.load(EMAIL_MODEL_PATH)
        print("AI email extraction model loaded successfully from Module folder")
    else:
        print(f"Warning: Email extraction model not found at {EMAIL_MODEL_PATH}")
except Exception as e:
    print(f"Warning: Could not load email extraction AI model: {e}")

try:
    # Load spaCy as fallback for name extraction
    import spacy
    nlp = spacy.load('en_core_web_sm')
    print("spaCy model (en_core_web_sm) loaded successfully as fallback")
except Exception as e:
    print(f"Warning: Could not load spaCy model: {e}")

def extract_text_from_pdf(pdf_path):
    """Extract text from PDF using PyMuPDF"""
    text = ""
    try:
        doc = fitz.open(pdf_path)
        for page in doc:
            text += page.get_text()
        doc.close()
        return text.strip()
    except Exception as e:
        raise Exception(f"Error extracting text from PDF: {str(e)}")

def extract_text_from_docx(docx_path):
    """Extract text from DOCX using docx2txt"""
    try:
        text = docx2txt.process(docx_path)
        return text.strip()
    except Exception as e:
        raise Exception(f"Error extracting text from DOCX: {str(e)}")

def is_likely_not_person_name(text):
    """Check if the extracted text is likely NOT a person's name (job title, company, skill, location, etc.)"""
    if not text or len(text.strip()) == 0:
        return True
        
    text_lower = text.lower().strip()
    
    # Job titles and roles
    job_keywords = [
        'manager', 'director', 'engineer', 'developer', 'analyst', 'specialist',
        'consultant', 'coordinator', 'assistant', 'associate', 'executive',
        'officer', 'lead', 'senior', 'junior', 'intern', 'trainee',
        'supervisor', 'administrator', 'representative', 'technician',
        'success', 'support', 'sales', 'marketing', 'finance', 'hr',
        'customer', 'business', 'operations', 'product', 'project',
        'software', 'data', 'web', 'mobile', 'frontend', 'backend',
        'fullstack', 'devops', 'qa', 'tester', 'designer', 'architect'
    ]
    
    # Company names and brands
    company_keywords = [
        'meta', 'google', 'facebook', 'amazon', 'microsoft', 'apple',
        'netflix', 'uber', 'airbnb', 'twitter', 'linkedin', 'instagram',
        'ads', 'advertising', 'marketing', 'solutions', 'technologies',
        'systems', 'services', 'corporation', 'company', 'inc', 'ltd',
        'pvt', 'private', 'limited'
    ]
    
    # Technical skills and processes
    skill_keywords = [
        'optimization', 'optimisation', 'performance', 'automation',
        'testing', 'debugging', 'deployment', 'integration', 'development',
        'programming', 'coding', 'scripting', 'analysis', 'research',
        'implementation', 'maintenance', 'troubleshooting'
    ]
    
    # Financial and business terms  
    finance_keywords = [
        'balance sheet', 'income statement', 'cash flow', 'profit', 'loss',
        'revenue', 'accounting', 'finance', 'budget', 'investment',
        'portfolio', 'audit', 'tax', 'banking'
    ]
    
    # Location indicators
    location_keywords = [
        'pune', 'mumbai', 'delhi', 'bangalore', 'hyderabad', 'chennai',
        'kolkata', 'ahmedabad', 'phase', 'sector', 'block', 'area',
        'city', 'town', 'village', 'district', 'state', 'country',
        'street', 'road', 'lane', 'avenue', 'market', 'plaza'
    ]
    
    # Educational institutions
    education_keywords = [
        'university', 'college', 'institute', 'school', 'academy',
        'lit', 'iit', 'nit', 'bits', 'mit', 'stanford', 'harvard'
    ]
    
    # All keyword lists combined
    all_keywords = (job_keywords + company_keywords + skill_keywords + 
                   finance_keywords + location_keywords + education_keywords)
    
    # Check if any keywords are present
    for keyword in all_keywords:
        if keyword in text_lower:
            return True
    
    # Check for common non-name patterns
    non_name_patterns = [
        r'\b(sr|jr|lead|head of|vp|ceo|cto|cfo|coo)\b',
        r'\d+',  # Contains numbers
        r'[.,]',  # Contains punctuation like commas or periods
        r'\b(phase|sector|block)\s+\d+',  # Address patterns
        r'\([^)]+\)',  # Contains parentheses
        r'^[A-Z]+$',  # All uppercase (likely acronym)
        r'\b(and|&|the|of|in|at|on|for|with|by)\b',  # Common prepositions
    ]
    
    for pattern in non_name_patterns:
        if re.search(pattern, text_lower):
            return True
    
    # Check if it's too short or too long for a typical name
    if len(text) < 3 or len(text) > 50:
        return True
        
    # Check if it has too many words (addresses often do)
    words = text.split()
    if len(words) > 4:
        return True
        
    return False

def extract_name_with_ai_model(text):
    """Extract name using AI model with improved validation"""
    if name_model is None:
        return None, "AI name model not available"
    
    try:
        # Prepare text for AI model (you may need to adjust this based on your model's requirements)
        # For now, using basic preprocessing
        lines = text.split('\n')[:10]  # First 10 lines where name usually appears
        processed_text = ' '.join(lines).strip()
        
        # Use the AI model to predict/extract name
        # Note: The exact method depends on your model type (sklearn, etc.)
        prediction = name_model.predict([processed_text])
        
        if prediction and len(prediction) > 0:
            extracted_name = str(prediction[0]).strip()
            
            # Validate the extracted name
            if len(extracted_name) > 2:
                # Check if it's likely NOT a person name
                if is_likely_not_person_name(extracted_name):
                    print(f"AI model extracted non-name text: '{extracted_name}', skipping...")
                    return None, "AI extracted non-name text instead of person name"
                
                # Additional validation: check if it looks like a proper name
                # Should have 2-4 words, each starting with capital letter
                words = extracted_name.split()
                if len(words) >= 2 and len(words) <= 4:
                    # Check if all words start with capital letters
                    if all(word[0].isupper() and word[1:].islower() for word in words if len(word) > 0):
                        print(f"AI model extracted valid name: '{extracted_name}'")
                        return extracted_name, None
                    else:
                        print(f"AI model extracted invalid name format: '{extracted_name}'")
                        return None, "AI extracted invalid name format"
        
        return None, None
    except Exception as e:
        return None, f"Error with AI name model: {str(e)}"

def extract_email_with_ai_model(text):
    """Extract email using AI model"""
    if email_model is None:
        return None, "AI email model not available"
    
    try:
        # Use AI model for email extraction
        prediction = email_model.predict([text])
        
        if prediction and len(prediction) > 0:
            extracted_email = str(prediction[0]).strip()
            # Validate email format
            email_pattern = r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b'
            if re.match(email_pattern, extracted_email):
                return extracted_email, None
        
        return None, None
    except Exception as e:
        return None, f"Error with AI email model: {str(e)}"

def extract_email_with_regex(text):
    """Extract email using regex patterns as fallback"""
    try:
        # Look for email patterns in the text
        email_pattern = r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b'
        emails = re.findall(email_pattern, text)
        
        if emails:
            # Return the first valid email found
            return emails[0].lower(), None
        
        return None, None
    except Exception as e:
        return None, f"Error extracting email with regex: {str(e)}"

def extract_name_from_filename(filename):
    """Extract name from filename as a reliable fallback"""
    try:
        print(f"Attempting to extract name from filename: '{filename}'")
        
        # Remove file extension and clean up
        base_name = filename.replace('.pdf', '').replace('.docx', '').replace('.doc', '')
        base_name = re.sub(r'\s*\([^)]*\)', '', base_name)  # Remove parentheses content
        
        # Enhanced patterns for resume filenames
        patterns = [
            # CV/Resume patterns
            r'(?:cv|resume)\s*[-_\s]*([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)',
            r'([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*[-_\s]*(?:cv|resume)',
            # Name followed by underscore/dash
            r'^([A-Z][a-z]+\s*[_\s]+[A-Z][a-z]+(?:\s*[_\s]+[A-Z][a-z]+)?)\s*[-_]',
            # Name at the beginning
            r'^([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*[-_\.]',
            # Just the name
            r'^([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)$'
        ]
        
        for i, pattern in enumerate(patterns):
            match = re.search(pattern, base_name, re.IGNORECASE)
            if match:
                extracted_name = match.group(1).strip()
                # Clean up underscores and extra spaces
                extracted_name = re.sub(r'[_\s]+', ' ', extracted_name).strip()
                
                # Validate it's a proper name
                if not is_likely_not_person_name(extracted_name):
                    print(f"Filename pattern {i+1} extracted: '{extracted_name}'")
                    return extracted_name
                else:
                    print(f"Filename pattern {i+1} filtered out: '{extracted_name}'")
        
        print("No valid name found in filename")
        return None
    except Exception as e:
        print(f"Error extracting name from filename: {e}")
        return None

def extract_name_from_text(text):
    """Extract name using AI model with improved spaCy fallback"""
    # Try AI model first
    name, error = extract_name_with_ai_model(text)
    if name:
        return name, None
    
    print(f"AI model failed: {error}, trying spaCy fallback...")
    
    # Fallback to spaCy if AI model fails
    if nlp is None:
        return None, "No extraction models available"
    
    try:
        doc = nlp(text)
        # Look for PERSON entities (names) in the first few lines
        lines = text.split('\n')[:15]  # Check first 15 lines for candidate name
        first_part = '\n'.join(lines)
        doc_partial = nlp(first_part)
        
        # Get all person entities and filter them more strictly
        potential_names = []
        for ent in doc_partial.ents:
            if ent.label_ == "PERSON":
                name_candidate = ent.text.strip()
                # Apply strict validation
                if (len(name_candidate.split()) >= 2 and 
                    len(name_candidate.split()) <= 4 and 
                    len(name_candidate) > 3 and 
                    not is_likely_not_person_name(name_candidate)):
                    potential_names.append(name_candidate)
                else:
                    print(f"spaCy filtered out potential name: '{name_candidate}'")
        
        # Return the first valid name found
        if potential_names:
            print(f"spaCy extracted name: '{potential_names[0]}'")
            return potential_names[0], None
        
        # Enhanced fallback: look for patterns like "Name: John Doe" or capitalized words at start
        for i, line in enumerate(lines[:5]):
            line = line.strip()
            if not line:
                continue
                
            # Look for explicit name patterns
            name_patterns = [
                r'(?:name|candidate|applicant)[:\s]+([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)',
                r'^([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*$',  # Line with just a name
                r'^([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*[,|]'  # Name followed by comma
            ]
            
            for pattern in name_patterns:
                name_match = re.search(pattern, line, re.IGNORECASE)
                if name_match:
                    extracted_name = name_match.group(1).strip()
                    if not is_likely_not_person_name(extracted_name):
                        print(f"Pattern extracted name: '{extracted_name}'")
                        return extracted_name, None
                    else:
                        print(f"Pattern filtered out non-name: '{extracted_name}'")
        
        return None, None
    except Exception as e:
        return None, f"Error extracting name: {str(e)}"

def extract_email_from_text(text):
    """Extract email using AI model with regex fallback"""
    # Try AI model first
    email, error = extract_email_with_ai_model(text)
    if email:
        return email, None
    
    # Fallback to regex extraction
    return extract_email_with_regex(text)

@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    spacy_status = "loaded" if nlp is not None else "not_loaded"
    ai_name_status = "loaded" if name_model is not None else "not_loaded"
    ai_email_status = "loaded" if email_model is not None else "not_loaded"
    
    return jsonify({
        "status": "healthy",
        "spacy_model_status": spacy_status,
        "ai_name_model_status": ai_name_status,
        "ai_email_model_status": ai_email_status,
        "service": "ai_extractor",
        "module_folder": MODULE_DIR
    })

@app.route('/extract', methods=['POST'])
def extract_data():
    """Extract name and email from uploaded file with improved multi-stage extraction"""
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    # Check file extension
    original_filename = file.filename or ''
    filename = secure_filename(original_filename)
    file_ext = filename.rsplit('.', 1)[1].lower() if '.' in filename else ''
    
    if file_ext not in ['pdf', 'docx']:
        return jsonify({'error': 'Unsupported file type. Only PDF and DOCX are supported.'}), 415
    
    # Save file temporarily
    with tempfile.NamedTemporaryFile(delete=False, suffix=f'.{file_ext}') as temp_file:
        try:
            file.save(temp_file.name)
            
            # Extract text based on file type
            if file_ext == 'pdf':
                text = extract_text_from_pdf(temp_file.name)
            else:  # docx
                text = extract_text_from_docx(temp_file.name)
            
            extraction_methods = []
            name = None
            name_error = None
            
            # Stage 1: Extract name using AI model with improved validation
            name, name_error = extract_name_from_text(text)
            if name:
                extraction_methods.append('ai_model_with_validation')
                print(f"Successfully extracted name using AI+validation: '{name}'")
            else:
                extraction_methods.append('ai_model_failed')
                print(f"AI model failed to extract name: {name_error}")
                
                # Stage 2: Fallback to filename-based extraction
                filename_name = extract_name_from_filename(original_filename)
                filename_name = extract_name_from_filename(original_filename)
                if filename_name and not is_likely_not_person_name(filename_name):
                    name = filename_name
                    extraction_methods.append('filename_extraction')
                    print(f"Successfully extracted name from filename: '{name}'")
                else:
                    extraction_methods.append('filename_extraction_failed')
                    print("Filename-based extraction also failed or returned non-name")
            
            # Extract email using AI model
            email, email_error = extract_email_from_text(text)
            
            # Determine the primary extraction method used
            primary_method = 'ai_models'
            if 'filename_extraction' in extraction_methods:
                primary_method = 'filename_fallback'
            
            response = {
                'name': name,
                'email': email,
                'method': primary_method,
                'extraction_methods': extraction_methods,
                'text_length': len(text) if text else 0,
                'original_filename': original_filename,
                'ai_models_available': {
                    'name_model': name_model is not None,
                    'email_model': email_model is not None
                }
            }
            
            if name_error and not name:
                response['name_error'] = name_error
            if email_error:
                response['email_error'] = email_error
            
            return jsonify(response)
            
        except Exception as e:
            return jsonify({
                'name': None,
                'email': None,
                'method': 'ai_models',
                'error': str(e)
            }), 500
        finally:
            # Clean up temporary file
            try:
                os.unlink(temp_file.name)
            except OSError:
                pass

@app.route('/extract/email', methods=['POST'])
def extract_email_only():
    """Extract only email from uploaded file"""
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    # Check file extension
    filename = secure_filename(file.filename or '')
    file_ext = filename.rsplit('.', 1)[1].lower() if '.' in filename else ''
    
    if file_ext not in ['pdf', 'docx']:
        return jsonify({'error': 'Unsupported file type. Only PDF and DOCX are supported.'}), 415
    
    # Save file temporarily
    with tempfile.NamedTemporaryFile(delete=False, suffix=f'.{file_ext}') as temp_file:
        try:
            file.save(temp_file.name)
            
            # Extract text based on file type
            if file_ext == 'pdf':
                text = extract_text_from_pdf(temp_file.name)
            else:  # docx
                text = extract_text_from_docx(temp_file.name)
            
            # Extract email using AI model
            email, error = extract_email_from_text(text)
            
            response = {
                'email': email,
                'method': 'ai_model',
                'text_length': len(text) if text else 0
            }
            
            if error:
                response['error'] = error
            
            return jsonify(response)
            
        except Exception as e:
            return jsonify({
                'email': None,
                'method': 'ai_model',
                'error': str(e)
            }), 500
        finally:
            # Clean up temporary file
            try:
                os.unlink(temp_file.name)
            except OSError:
                pass

if __name__ == '__main__':
    # Bind to localhost only for security
    app.run(host='127.0.0.1', port=8008, debug=False, threaded=True)