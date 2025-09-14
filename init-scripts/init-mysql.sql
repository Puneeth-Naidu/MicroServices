-- Create database (already created by docker compose)
USE mmt_ratings;

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    loyalty_points INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Services table
CREATE TABLE IF NOT EXISTS services (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    type ENUM('hotel', 'flight', 'bus', 'train') NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Bookings table (pre-populated for testing)
CREATE TABLE IF NOT EXISTS bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    service_id INT NOT NULL,
    booking_reference VARCHAR(50) UNIQUE NOT NULL,
    booking_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status ENUM('completed', 'cancelled', 'pending') DEFAULT 'completed',
    is_latest BOOLEAN DEFAULT TRUE,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (service_id) REFERENCES services(id)
);

-- Ratings table
CREATE TABLE IF NOT EXISTS ratings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    booking_id INT NOT NULL,
    service_id INT NOT NULL,
    rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (booking_id) REFERENCES bookings(id),
    FOREIGN KEY (service_id) REFERENCES services(id),
    UNIQUE KEY unique_user_booking_rating (user_id, booking_id)
);

-- Insert sample users
INSERT INTO users (username, email, password_hash, loyalty_points) VALUES
('john_doe', 'john@example.com', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 150),
('jane_smith', 'jane@example.com', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 250),
('mike_wilson', 'mike@example.com', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 100);

-- Insert sample services
INSERT INTO services (name, type, description) VALUES
('Taj Hotel Mumbai', 'hotel', 'Luxury hotel in Mumbai'),
('Air India AI-101', 'flight', 'Delhi to Mumbai flight'),
('Volvo Bus Service', 'bus', 'AC bus service between cities'),
('Rajdhani Express', 'train', 'Premium train service');

-- Insert sample bookings (latest bookings for each user-service combination)
INSERT INTO bookings (user_id, service_id, booking_reference, booking_date, status, is_latest) VALUES
(1, 1, 'HTL001', '2024-01-15 10:00:00', 'completed', TRUE),
(1, 2, 'FLT001', '2024-01-20 15:30:00', 'completed', TRUE),
(2, 1, 'HTL002', '2024-01-18 12:00:00', 'completed', TRUE),
(2, 3, 'BUS001', '2024-01-25 08:00:00', 'completed', TRUE),
(3, 2, 'FLT002', '2024-01-22 14:00:00', 'completed', TRUE),
(3, 4, 'TRN001', '2024-01-28 06:00:00', 'completed', TRUE);

-- Insert sample ratings (some users have already rated)
INSERT INTO ratings (user_id, booking_id, service_id, rating) VALUES
(2, 3, 1, 4),
(3, 5, 2, 5);