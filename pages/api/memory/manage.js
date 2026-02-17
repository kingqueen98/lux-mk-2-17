import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]";
import UnifiedMemory from '../../../lib/memory/unifiedMemory';

export default async function handler(req, res) {
  const session = await getServerSession(req, res, authOptions);
  
  if (!session) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const memberId = session.user.id;
  const memory = new UnifiedMemory(memberId, process.env.GEMINI_API_KEY);

  switch (req.method) {
    case 'GET':
      // Search memories
      const { q, type, category, limit = 20 } = req.query;
      
      if (q) {
        const results = await memory.search(q, {
          limit: parseInt(limit),
          types: type ? [type] : ['experience', 'domain'],
          categories: category ? [category] : []
        });
        return res.status(200).json(results);
      } else {
        // Get recent memories
        const recent = await memory.getRecentMemories(parseInt(limit));
        return res.status(200).json({ memories: recent });
      }

    case 'POST':
      // Save memory (explicit user request)
      const memoryData = req.body;
      
      // If it's natural language, parse it
      if (memoryData.naturalLanguage) {
        const parsed = await parseNaturalLanguageMemory(memoryData.naturalLanguage, memory);
        Object.assign(memoryData, parsed);
      }

      const saved = await memory.saveMemory({
        ...memoryData,
        source: 'user_explicit'
      });

      return res.status(201).json({
        success: true,
        message: 'Memory saved successfully',
        memory: saved
      });

    case 'PUT':
      // Update memory
      const { id, type: memType, ...updates } = req.body;
      // Implementation for update
      break;

    case 'DELETE':
      // Forget memory
      const { id: forgetId, type: forgetType } = req.query;
      // Implementation for delete
      break;

    default:
      res.status(405).json({ error: 'Method not allowed' });
  }
}

async function parseNaturalLanguageMemory(text, memory) {
  const prompt = `
  Parse this memory request into structured data for storage.
  
  Text: "${text}"
  
  Determine:
  1. Should this go to Experience or Domain memory?
  2. What type of memory is this? (fact/preference/pattern/event/insight)
  3. Extract the key information
  4. Assign a category
  
  Return JSON:
  {
    "storageTarget": "experience|domain",
    "type": "fact",
    "key": "main subject",
    "value": "what to remember",
    "content": "full description",
    "category": "user|preferences|facts|events",
    "confidence": 0.95
  }
  `;

  try {
    const result = await memory.sidecar.generateContent(prompt);
    const text = await result.response.text();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch (error) {
    console.error('Error parsing memory:', error);
  }

  return {
    storageTarget: 'experience',
    type: 'fact',
    content: text,
    category: 'general',
    confidence: 0.8
  };
}