// user-service/app.js
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const app = express();
const PORT = 3001;
const JWT_SECRET = 'your_jwt_secret_key';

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
            console.log('Connected to MySQL database');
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

// Authentication middleware
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid token' });
        }
        req.user = user;
        next();
    });
}

// Routes

// Login endpoint
app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password required' });
        }

        const [rows] = await db.execute(
            'SELECT id, username, email, password_hash, loyalty_points FROM users WHERE username = ?',
            [username]
        );

        if (rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const user = rows[0];
        
        // For demo purposes, we'll use a simple password check
        // In production, use bcrypt.compare(password, user.password_hash)
        const isValidPassword = password === 'password'; // Simple demo password
        
        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const token = jwt.sign(
            { userId: user.id, username: user.username },
            JWT_SECRET,
            { expiresIn: '24h' }
        );

        res.json({
            message: 'Login successful',
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                loyaltyPoints: user.loyalty_points
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get user dashboard data
app.get('/api/dashboard', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.userId;

        // Get user info with updated loyalty points
        const [userRows] = await db.execute(
            'SELECT id, username, email, loyalty_points FROM users WHERE id = ?',
            [userId]
        );

        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Get user's bookings with service details
        const [bookingRows] = await db.execute(`
            SELECT 
                b.id as booking_id,
                b.booking_reference,
                b.booking_date,
                s.id as service_id,
                s.name as service_name,
                s.type as service_type,
                s.description,
                CASE WHEN r.id IS NOT NULL THEN 1 ELSE 0 END as has_rating
            FROM bookings b
            JOIN services s ON b.service_id = s.id
            LEFT JOIN ratings r ON b.id = r.booking_id AND r.user_id = ?
            WHERE b.user_id = ? AND b.is_latest = TRUE AND b.status = 'completed'
            ORDER BY b.booking_date DESC
        `, [userId, userId]);

        const user = userRows[0];
        
        res.json({
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                loyaltyPoints: user.loyalty_points
            },
            services: bookingRows
        });
    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get user profile
app.get('/api/user/:id', authenticateToken, async (req, res) => {
    try {
        const userId = parseInt(req.params.id);

        const [rows] = await db.execute(
            'SELECT id, username, email, loyalty_points, created_at FROM users WHERE id = ?',
            [userId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(rows[0]);
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update loyalty points
app.put('/api/user/:id/loyalty', authenticateToken, async (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        const { points } = req.body;

        if (typeof points !== 'number') {
            return res.status(400).json({ error: 'Points must be a number' });
        }

        await db.execute(
            'UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?',
            [points, userId]
        );

        const [rows] = await db.execute(
            'SELECT loyalty_points FROM users WHERE id = ?',
            [userId]
        );

        res.json({
            message: 'Loyalty points updated',
            newTotal: rows[0].loyalty_points
        });
    } catch (error) {
        console.error('Update loyalty points error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'User Service' });
});

// Initialize and start server
async function startServer() {
    await initializeDatabase();
    app.listen(PORT, () => {
        console.log(`User Service running on port ${PORT}`);
    });
}

startServer().catch(console.error);