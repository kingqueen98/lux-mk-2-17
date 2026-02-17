import { query } from '../../../lib/db/connection';
import bcrypt from 'bcryptjs';

export default async function handler(req, res) {
  if (req.method === 'POST') {
    // Member signup
    const { email, username, fullName, password } = req.body;
    
    try {
      // Check if user exists
      const existing = await query(
        'SELECT id FROM members WHERE email = ? OR username = ?',
        [email, username]
      );
      
      if (existing.length > 0) {
        return res.status(400).json({ error: 'Email or username already exists' });
      }
      
      // Hash password (if using password auth)
      const hashedPassword = await bcrypt.hash(password, 10);
      
      // Insert member
      const result = await query(
        `INSERT INTO members (email, username, full_name, metadata)
         VALUES (?, ?, ?, ?)`,
        [email, username, fullName, JSON.stringify({ password: hashedPassword, registeredVia: 'widget' })]
      );
      
      // Initialize domain memory for new member
      await query(
        `INSERT INTO domain_memory (member_id, category, key_field, value)
         VALUES (?, 'profile', 'registration_date', ?)`,
        [result.insertId, new Date().toISOString()]
      );
      
      res.status(201).json({ 
        success: true, 
        memberId: result.insertId,
        message: 'Welcome to the Revolution!'
      });
      
    } catch (error) {
      console.error('Signup error:', error);
      res.status(500).json({ error: 'Failed to register member' });
    }
    
  } else if (req.method === 'GET') {
    // Get member info (requires auth)
    const { memberId } = req.query;
    
    if (!memberId) {
      return res.status(400).json({ error: 'Member ID required' });
    }
    
    try {
      const members = await query(
        'SELECT id, email, username, full_name, preferences, subscription_tier FROM members WHERE id = ?',
        [memberId]
      );
      
      if (members.length === 0) {
        return res.status(404).json({ error: 'Member not found' });
      }
      
      // Get domain memory
      const domainMemory = await query(
        'SELECT category, key_field, value FROM domain_memory WHERE member_id = ?',
        [memberId]
      );
      
      res.status(200).json({
        member: members[0],
        domainMemory
      });
      
    } catch (error) {
      console.error('Error fetching member:', error);
      res.status(500).json({ error: 'Failed to fetch member' });
    }
  }
}