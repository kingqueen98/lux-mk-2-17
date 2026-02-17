import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]";
import MemoryStorage from '../../../lib/memory/storage';
import GemmaSidecar from '../../../lib/gemma/sidecar';

const sidecar = new GemmaSidecar(process.env.GEMINI_API_KEY);

export default async function handler(req, res) {
  const session = await getServerSession(req, res, authOptions);
  
  if (!session) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const memberId = session.user.id;
  const memoryStorage = new MemoryStorage(memberId);

  // GET /api/memory - List memories
  if (req.method === 'GET') {
    try {
      const { type, category, limit = 50, search } = req.query;
      
      let experienceMemories = [];
      let domainMemories = [];

      if (!type || type === 'experience' || type === 'all') {
        let sql = `
          SELECT 
            id, 
            memory_type as type, 
            content, 
            confidence, 
            context,
            category,
            created_at as createdAt,
            last_recalled as lastRecalled,
            recall_count as recallCount
          FROM experience_memory 
          WHERE member_id = ?
        `;
        const params = [memberId];

        if (category) {
          sql += ' AND category = ?';
          params.push(category);
        }

        if (search) {
          sql += ' AND MATCH(content) AGAINST(?)';
          params.push(search);
        }

        sql += ' ORDER BY created_at DESC LIMIT ?';
        params.push(parseInt(limit));

        experienceMemories = await query(sql, params);
      }

      if (!type || type === 'domain' || type === 'all') {
        let sql = `
          SELECT 
            id,
            category,
            key_field as key,
            value,
            structured_data as context,
            updated_at as updatedAt
          FROM domain_memory 
          WHERE member_id = ?
        `;
        const params = [memberId];

        if (category) {
          sql += ' AND category = ?';
          params.push(category);
        }

        sql += ' ORDER BY updated_at DESC LIMIT ?';
        params.push(parseInt(limit));

        domainMemories = await query(sql, params);
      }

      res.status(200).json({
        experience: experienceMemories,
        domain: domainMemories
      });

    } catch (error) {
      console.error('Error fetching memories:', error);
      res.status(500).json({ error: 'Failed to fetch memories' });
    }
  }

  // POST /api/memory - Save new memory
  else if (req.method === 'POST') {
    try {
      const memoryData = req.body;
      
      // If it's a natural language memory request, use sidecar to parse
      if (memoryData.naturalLanguage) {
        const parsed = await parseMemoryFromText(memoryData.naturalLanguage, sidecar);
        memoryData.type = parsed.type;
        memoryData.key = parsed.key;
        memoryData.value = parsed.value;
        memoryData.content = parsed.content;
        memoryData.category = parsed.category;
        memoryData.confidence = parsed.confidence || 1.0;
      }

      const result = await memoryStorage.saveMemory(memoryData);

      res.status(201).json({
        success: true,
        message: 'Memory saved successfully',
        ...result
      });

    } catch (error) {
      console.error('Error saving memory:', error);
      res.status(500).json({ error: 'Failed to save memory' });
    }
  }

  // PUT /api/memory/:id - Update memory
  else if (req.method === 'PUT') {
    try {
      const { id } = req.query;
      const { storageTarget = 'experience', ...updates } = req.body;

      const result = await memoryStorage.updateMemory(id, updates, storageTarget);

      res.status(200).json({
        success: true,
        message: 'Memory updated successfully',
        ...result
      });

    } catch (error) {
      console.error('Error updating memory:', error);
      res.status(500).json({ error: 'Failed to update memory' });
    }
  }

  // DELETE /api/memory/:id - Delete memory
  else if (req.method === 'DELETE') {
    try {
      const { id } = req.query;
      const { storageTarget = 'experience' } = req.body;

      const result = await memoryStorage.deleteMemory(id, storageTarget);

      res.status(200).json({
        success: true,
        message: 'Memory deleted successfully',
        ...result
      });

    } catch (error) {
      console.error('Error deleting memory:', error);
      res.status(500).json({ error: 'Failed to delete memory' });
    }
  }

  else {
    res.status(405).json({ error: 'Method not allowed' });
  }
}

/**
 * Parse natural language memory request
 */
async function parseMemoryFromText(text, sidecar) {
  const parsePrompt = `
  Parse this memory-saving request into structured data.
  
  Text: "${text}"
  
  Extract:
  1. Type (fact/preference/pattern/event/insight)
  2. Key (main subject)
  3. Value (what to remember)
  4. Category (user/preferences/facts/events)
  5. Confidence (0.0-1.0)
  
  Return as JSON:
  {
    "type": "fact",
    "key": "birthday",
    "value": "December 25th",
    "content": "User's birthday is December 25th",
    "category": "user",
    "confidence": 1.0
  }
  `;

  try {
    const result = await sidecar.generateContent(parsePrompt);
    const text = await result.response.text();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch (error) {
    console.error('Error parsing memory:', error);
  }

  // Default fallback
  return {
    type: 'fact',
    key: 'memory',
    value: text,
    content: text,
    category: 'general',
    confidence: 0.8
  };
}