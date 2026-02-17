-- Members table (Domain Memory - Personnel Files)
CREATE TABLE members (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    full_name VARCHAR(255),
    registration_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_active TIMESTAMP,
    preferences JSON,
    subscription_tier VARCHAR(50) DEFAULT 'free',
    metadata JSON,
    INDEX idx_email (email),
    INDEX idx_username (username)
);

-- Experience Memory (Synthesized patterns and facts)
CREATE TABLE experience_memory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    member_id INT NOT NULL,
    memory_type ENUM('fact', 'pattern', 'preference', 'insight') DEFAULT 'fact',
    content TEXT NOT NULL,
    confidence FLOAT DEFAULT 1.0,
    context JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_recalled TIMESTAMP,
    recall_count INT DEFAULT 0,
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
    INDEX idx_member_type (member_id, memory_type),
    FULLTEXT INDEX idx_content (content)
);

-- Domain Memory (Structured job data)
CREATE TABLE domain_memory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    member_id INT NOT NULL,
    category VARCHAR(100) NOT NULL,
    key_field VARCHAR(255) NOT NULL,
    value TEXT,
    structured_data JSON,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
    UNIQUE KEY unique_member_category_key (member_id, category, key_field),
    INDEX idx_category (category)
);

-- Stream Archive (Consolidated conversations)
CREATE TABLE stream_archive (
    id INT AUTO_INCREMENT PRIMARY KEY,
    member_id INT NOT NULL,
    summary TEXT,
    patterns JSON,
    raw_snapshot JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
    INDEX idx_member_created (member_id, created_at)
);