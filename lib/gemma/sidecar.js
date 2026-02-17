import { GoogleGenerativeAI } from '@google/generative-ai';

class GemmaSidecar {
  constructor(apiKey) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    // 4B model for fast memory assessment
    this.model = this.genAI.getGenerativeModel({ 
      model: "models/gemma-3-4b-it",
      generationConfig: {
        temperature: 0.3, // Lower temperature for consistent classification
        maxOutputTokens: 1024,
      }
    });
  }

  async assessMemory(message) {
    const assessmentPrompt = `
    Analyze this message and determine if it contains important information to remember.
    
    Message: "${message}"
    
    Classify as:
    1. Is this important to remember? (true/false)
    2. If yes, what type: (fact/preference/pattern/event)
    3. Extract key information as JSON
    
    Return format:
    {
      "shouldRemember": boolean,
      "memoryType": "fact|preference|pattern|event",
      "confidence": 0.0-1.0,
      "extractedInfo": {
        "key": "value",
        "description": "what to remember"
      },
      "storageTarget": "experience|domain"
    }
    `;

    try {
      const result = await this.model.generateContent(assessmentPrompt);
      const response = await result.response;
      const text = response.text();
      
      // Parse JSON from response
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (error) {
      console.error('Sidecar assessment error:', error);
    }

    // Default fallback
    return {
      shouldRemember: false,
      memoryType: null,
      confidence: 0,
      extractedInfo: null,
      storageTarget: null
    };
  }

  async generateSearchQuery(message, context) {
    const queryPrompt = `
    Based on this conversation, generate a search query to retrieve relevant memories.
    
    Current message: "${message}"
    Context: ${JSON.stringify(context)}
    
    Return only the search query string, nothing else.
    `;

    try {
      const result = await this.model.generateContent(queryPrompt);
      const response = await result.response;
      return response.text().trim();
    } catch {
      return message; // Fallback to original message
    }
  }
}

export default GemmaSidecar;