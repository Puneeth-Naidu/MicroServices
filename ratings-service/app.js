// ratings-service/app.js
const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = 3002;

// Middleware
app.use(express.json());
app.use(cors());

// Database connection
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'rootpassword',
    database: process.env.DB_NAME || 'mmt_ratings'
};

let db;

async function initializeDatabase() {
    const maxRetries = 10;
    let retries = 0;
    
    while (retries < maxRetries) {
        try {
            db = await mysql.createConnection(dbConfig);
            console.log('Connected to MySQL database for Ratings Service');
            return;
        } catch (error) {
            retries++;
            console.error(`Database connection attempt ${retries}/${maxRetries} failed:`, error.message);
            
            if (retries === maxRetries) {
                console.error('Max retries reached. Exiting...');
                process.exit(1);
            }
            
            console.log(`Retrying in 5 seconds...`);
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
}

// Routes

// Submit a rating
app.post('/api/ratings', async (req, res) => {
    try {
        const { userId, bookingId, serviceId, rating } = req.body;

        // Validate input
        if (!userId || !bookingId || !serviceId || !rating) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (rating < 1 || rating > 5) {
            return res.status(400).json({ error: 'Rating must be between 1 and 5' });
        }

        // Check if booking exists and belongs to user
        const [bookingRows] = await db.execute(`
            SELECT id, user_id, service_id, is_latest 
            FROM bookings 
            WHERE id = ? AND user_id = ? AND service_id = ? AND is_latest = TRUE AND status = 'completed'
        `, [bookingId, userId, serviceId]);

        if (bookingRows.length === 0) {
            return res.status(404).json({ error: 'Booking not found or not eligible for rating' });
        }

        // Check if rating already exists
        const [existingRating] = await db.execute(
            'SELECT id FROM ratings WHERE user_id = ? AND booking_id = ?',
            [userId, bookingId]
        );

        if (existingRating.length > 0) {
            return res.status(409).json({ error: 'Rating already submitted for this booking' });
        }

        // Insert rating
        const [result] = await db.execute(
            'INSERT INTO ratings (user_id, booking_id, service_id, rating) VALUES (?, ?, ?, ?)',
            [userId, bookingId, serviceId, rating]
        );

        // Notify loyalty service about new rating
        try {
            await axios.post(`http://loyalty-service:3004/api/calculate-points`, {
                userId,
                action: 'rating',
                rating,
                serviceId
            });
        } catch (error) {
            console.error('Failed to notify loyalty service:', error.message);
        }

        res.status(201).json({
            message: 'Rating submitted successfully',
            ratingId: result.insertId,
            rating: {
                id: result.insertId,
                userId,
                bookingId,
                serviceId,
                rating,
                createdAt: new Date()
            }
        });
    } catch (error) {
        console.error('Submit rating error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get ratings for a service
app.get('/api/ratings/service/:serviceId', async (req, res) => {
    try {
        const serviceId = parseInt(req.params.serviceId);

        const [rows] = await db.execute(`
            SELECT 
                r.id,
                r.rating,
                r.created_at,
                u.username
            FROM ratings r
            JOIN users u ON r.user_id = u.id
            WHERE r.service_id = ?
            ORDER BY r.created_at DESC
        `, [serviceId]);

        res.json({
            serviceId,
            ratings: rows,
            averageRating: rows.length > 0 ? 
                (rows.reduce((sum, r) => sum + r.rating, 0) / rows.length).toFixed(1) : 0,
            totalRatings: rows.length
        });
    } catch (error) {
        console.error('Get service ratings error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get ratings by user
app.get('/api/ratings/user/:userId', async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);

        const [rows] = await db.execute(`
            SELECT 
                r.id,
                r.rating,
                r.created_at,
                s.name as service_name,
                s.type as service_type,
                b.booking_reference
            FROM ratings r
            JOIN services s ON r.service_id = s.id
            JOIN bookings b ON r.booking_id = b.id
            WHERE r.user_id = ?
            ORDER BY r.created_at DESC
        `, [userId]);

        res.json({
            userId,
            ratings: rows
        });
    } catch (error) {
        console.error('Get user ratings error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update a rating (only if within 24 hours)
app.put('/api/ratings/:ratingId', async (req, res) => {
    try {
        const ratingId = parseInt(req.params.ratingId);
        const { rating, userId } = req.body;

        if (rating < 1 || rating > 5) {
            return res.status(400).json({ error: 'Rating must be between 1 and 5' });
        }

        // Check if rating exists and belongs to user
        const [existingRating] = await db.execute(
            'SELECT id, user_id, created_at FROM ratings WHERE id = ? AND user_id = ?',
            [ratingId, userId]
        );

        if (existingRating.length === 0) {
            return res.status(404).json({ error: 'Rating not found' });
        }

        // Check if within 24 hours
        const createdAt = new Date(existingRating[0].created_at);
        const now = new Date();
        const hoursDiff = (now - createdAt) / (1000 * 60 * 60);

        if (hoursDiff > 24) {
            return res.status(403).json({ error: 'Rating can only be updated within 24 hours' });
        }

        // Update rating
        await db.execute(
            'UPDATE ratings SET rating = ? WHERE id = ?',
            [rating, ratingId]
        );

        res.json({
            message: 'Rating updated successfully',
            ratingId,
            newRating: rating
        });
    } catch (error) {
        console.error('Update rating error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get all ratings (for loyalty service)
app.get('/api/ratings', async (req, res) => {
    try {
        const [rows] = await db.execute(`
            SELECT 
                r.id,
                r.user_id,
                r.booking_id,
                r.service_id,
                r.rating,
                r.created_at
            FROM ratings r
            ORDER BY r.created_at DESC
        `);

        res.json({
            ratings: rows
        });
    } catch (error) {
        console.error('Get all ratings error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'Ratings Service' });
});

// Initialize and start server
async function startServer() {
    await initializeDatabase();
    app.listen(PORT, () => {
        console.log(`Ratings Service running on port ${PORT}`);
    });
}

startServer().catch(console.error);