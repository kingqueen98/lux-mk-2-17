-- Add category and recall tracking to experience_memory
ALTER TABLE experience_memory 
ADD COLUMN category VARCHAR(100) DEFAULT 'general' AFTER memory_type,
ADD COLUMN recall_count INT DEFAULT 0 AFTER last_recalled,
ADD INDEX idx_category (category);

-- Add fulltext indexes for better search
ALTER TABLE experience_memory ADD FULLTEXT idx_content_search (content);
ALTER TABLE domain_memory ADD FULLTEXT idx_domain_search (key_field, value);

-- Create memory_tags table for better organization
CREATE TABLE memory_tags (
    id INT AUTO_INCREMENT PRIMARY KEY,
    memory_id INT NOT NULL,
    memory_type ENUM('experience', 'domain') NOT NULL,
    tag VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_memory_tag (memory_id, memory_type, tag),
    INDEX idx_tag (tag)
);

-- Create memory_relationships for connecting related memories
CREATE TABLE memory_relationships (
    id INT AUTO_INCREMENT PRIMARY KEY,
    source_id INT NOT NULL,
    source_type ENUM('experience', 'domain') NOT NULL,
    target_id INT NOT NULL,
    target_type ENUM('experience', 'domain') NOT NULL,
    relationship_type VARCHAR(50) NOT NULL,
    strength FLOAT DEFAULT 1.0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_source (source_id, source_type),
    INDEX idx_target (target_id, target_type)
);