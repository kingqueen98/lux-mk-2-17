import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]";
import GemmaMainEngine from '../../../lib/gemma/main-engine';
import GemmaSidecar from '../../../lib/gemma/sidecar';
import StreamManager from '../../../lib/memory/stream';
import UnifiedMemory from '../../../lib/memory/unifiedMemory';
import { getCoreMemory, getDirectives } from '../../../lib/gemma/prompts';

// Initialize engines
const mainEngine = new GemmaMainEngine(process.env.GEMINI_API_KEY);
const sidecar = new GemmaSidecar(process.env.GEMINI_API_KEY);

// Active streams
const streams = new Map();

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const session = await getServerSession(req, res, authOptions);
  
  if (!session) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { message, memberId = session.user.id } = req.body;
  
  if (!message) {
    return res.status(400).json({ error: 'Message is required' });
  }

  try {
    // Initialize memory system
    const memory = new UnifiedMemory(memberId, process.env.GEMINI_API_KEY);
    
    // Get or create stream
    if (!streams.has(memberId)) {
      streams.set(memberId, new StreamManager(memberId));
    }
    const stream = streams.get(memberId);

    // ===== ASYNC MEMORY OPERATIONS (Non-blocking) =====
    
    // 1. Sidecar assesses if Lux should remember something from user message
    memory.luxSaveMemory(
      stream.getSnapshot().messages.slice(-5),
      message,
      null // Response not yet generated
    ).then(result => {
      if (result.saved) {
        console.log(`🤖 Lux decided to remember: ${result.memory.content}`);
      }
    }).catch(console.error);

    // 2. Check if stream needs consolidation
    if (await stream.shouldConsolidate()) {
      const snapshot = stream.getSnapshot();
      
      // Run sifter for pattern analysis
      mainEngine.sift(snapshot).then(async (analysis) => {
        stream.consolidate(analysis.summary, analysis.patterns);
        
        // Save patterns to experience memory
        for (const pattern of analysis.patterns) {
          await memory.saveMemory({
            type: 'pattern',
            content: pattern,
            category: 'conversation_pattern',
            confidence: 0.8,
            context: { source: 'sifter', summary: analysis.summary }
          });
        }
      }).catch(console.error);
    }

    // ===== SYNC OPERATIONS (Blocking - needed for response) =====
    
    // 3. Search for relevant memories (both types)
    const searchResults = await memory.search(message, {
      limit: 10,
      minConfidence: 0.4
    });

    // 4. Get member info from domain memory
    const memberInfo = await memory.search('', {
      types: ['domain'],
      categories: ['user', 'profile'],
      limit: 5
    });

    // 5. Build prompt with memory context
    const coreMemory = getCoreMemory();
    const directives = getDirectives();
    
    // Format memories for prompt
    const relevantMemories = searchResults.combined.slice(0, 5).map(m => {
      if (m.memory_type === 'domain') {
        return `[Domain Memory - ${m.category}] ${m.key}: ${m.value}`;
      } else {
        return `[Experience Memory - ${m.displayType}] ${m.content} (confidence: ${Math.round(m.confidence * 100)}%)`;
      }
    }).join('\n');

    // Format member info
    const memberProfile = memberInfo.combined.map(m => 
      `- ${m.key}: ${m.value}`
    ).join('\n');

    // 6. Check for explicit memory commands
    const explicitMemoryMatch = message.match(/(?:remember|save|don't forget|note that)[:\s]+(.*)/i);
    let explicitMemory = null;
    
    if (explicitMemoryMatch) {
      const memoryContent = explicitMemoryMatch[1];
      explicitMemory = {
        content: memoryContent,
        type: message.toLowerCase().includes('preference') ? 'preference' : 'fact'
      };
      
      // Save explicitly requested memory (async)
      memory.saveMemory({
        type: explicitMemory.type,
        content: explicitMemory.content,
        category: 'user_requested',
        confidence: 1.0,
        context: { source: 'user_explicit' }
      }).catch(console.error);
    }

    // 7. Build the complete prompt
    const prompt = `
${coreMemory}

${directives}

MEMBER CONTEXT:
${memberProfile || 'New member - building profile'}

RELEVANT MEMORIES:
${relevantMemories || 'No relevant memories yet.'}

STREAM CONTEXT:
${stream.getSnapshot().summary ? `Session Summary: ${stream.summary}` : ''}
Recent Messages:
${stream.stream.slice(-5).map(m => `${m.role}: ${m.content}`).join('\n')}

${explicitMemory ? 'NOTE: The user just asked you to remember something. Acknowledge this.' : ''}

USER: ${message}

RESPONSE:`;

    // 8. Append user message to stream
    stream.append(message, 'user');

    // 9. Generate response
    const response = await mainEngine.generate(prompt, {
      history: stream.stream.slice(-10).map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }))
    });

    // 10. AFTER generating response, Lux might decide to remember something from the interaction
    const postResponseAnalysis = await memory.luxSaveMemory(
      stream.getSnapshot().messages.slice(-5),
      message,
      response
    );

    // 11. Append response to stream
    stream.append(response, 'assistant');

    // 12. Update recall counts for memories used
    for (const mem of searchResults.combined.slice(0, 3)) {
      await memory.recordRecall(mem.id, mem.memory_type);
    }

    // 13. Return response with memory context
    res.status(200).json({ 
      response,
      memberName: memberProfile.split('\n')[0]?.replace('- name:', '').trim() || 'Revolutionary',
      memoriesRecalled: searchResults.combined.length,
      memorySaved: postResponseAnalysis.saved ? {
        type: postResponseAnalysis.memory.type,
        content: postResponseAnalysis.memory.content
      } : null,
      explicitMemorySaved: explicitMemory ? {
        content: explicitMemory.content
      } : null
    });

  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}