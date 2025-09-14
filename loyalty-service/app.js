// loyalty-service/app.js
const express = require('express');
const mysql = require('mysql2/promise');
const mongoose = require('mongoose');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = 3004;

// Middleware
app.use(express.json());
app.use(cors());

// Database connections
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'rootpassword',
    database: process.env.DB_NAME || 'mmt_ratings'
};

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/mmt_reviews';

let mysqlDb;

// Loyalty transaction schema for MongoDB
const loyaltyTransactionSchema = new mongoose.Schema({
    userId: { type: Number, required: true },
    action: { type: String, enum: ['rating', 'review', 'bonus', 'penalty'], required: true },
    points: { type: Number, required: true },
    serviceId: { type: Number },
    rating: { type: Number },
    reviewLength: { type: Number },
    sentiment: { type: String },
    reason: { type: String },
    metadata: { type: Object }
}, {
    timestamps: true
});

const LoyaltyTransaction = mongoose.model('LoyaltyTransaction', loyaltyTransactionSchema);

// Initialize connections
async function initializeConnections() {
    const maxRetries = 10;
    
    // MySQL connection with retry logic
    let mysqlRetries = 0;
    while (mysqlRetries < maxRetries) {
        try {
            mysqlDb = await mysql.createConnection(dbConfig);
            console.log('Connected to MySQL for Loyalty Service');
            break;
        } catch (error) {
            mysqlRetries++;
            console.error(`MySQL connection attempt ${mysqlRetries}/${maxRetries} failed:`, error.message);
            
            if (mysqlRetries === maxRetries) {
                console.error('MySQL max retries reached. Exiting...');
                process.exit(1);
            }
            
            console.log(`Retrying MySQL in 5 seconds...`);
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }

    // MongoDB connection with retry logic
    let mongoRetries = 0;
    while (mongoRetries < maxRetries) {
        try {
            await mongoose.connect(MONGODB_URI);
            console.log('Connected to MongoDB for Loyalty Service');
            break;
        } catch (error) {
            mongoRetries++;
            console.error(`MongoDB connection attempt ${mongoRetries}/${maxRetries} failed:`, error.message);
            
            if (mongoRetries === maxRetries) {
                console.error('MongoDB max retries reached. Exiting...');
                process.exit(1);
            }
            
            console.log(`Retrying MongoDB in 5 seconds...`);
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
}

// Points calculation rules
const POINTS_RULES = {
    rating: {
        1: 5,   // 1 star = 5 points
        2: 10,  // 2 stars = 10 points
        3: 15,  // 3 stars = 15 points
        4: 20,  // 4 stars = 20 points
        5: 25   // 5 stars = 25 points
    },
    review: {
        base: 10,           // Base points for any review
        lengthBonus: 0.1,   // 0.1 points per character
        sentiment: {
            positive: 15,   // Bonus for positive reviews
            neutral: 5,     // Small bonus for neutral
            negative: 0     // No bonus for negative (but base points still apply)
        }
    },
    service_type_multiplier: {
        hotel: 1.0,
        flight: 1.2,
        bus: 0.8,
        train: 0.9
    }
};

// Anomaly detection - simple rules
async function detectAnomalies(userId, action, data) {
    const anomalies = [];
    
    try {
        // Check for review bombing (too many reviews in short time)
        if (action === 'review') {
            const recentReviews = await LoyaltyTransaction.countDocuments({
                userId,
                action: 'review',
                createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
            });
            
            if (recentReviews >= 5) {
                anomalies.push('potential_review_bombing');
            }
        }
        
        // Check for suspicious rating patterns
        if (action === 'rating') {
            const recentRatings = await LoyaltyTransaction.find({
                userId,
                action: 'rating',
                createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
            }).sort({ createdAt: -1 }).limit(10);
            
            // Check if all recent ratings are the same
            const ratings = recentRatings.map(t => t.rating).filter(r => r);
            if (ratings.length >= 5 && new Set(ratings).size === 1) {
                anomalies.push('uniform_rating_pattern');
            }
        }
        
        // Check daily points limit
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        
        const todayTransactions = await LoyaltyTransaction.find({
            userId,
            createdAt: { $gte: todayStart }
        });
        
        const todayPoints = todayTransactions.reduce((sum, t) => sum + t.points, 0);
        
        if (todayPoints > 200) {
            anomalies.push('daily_points_limit_exceeded');
        }
        
    } catch (error) {
        console.error('Anomaly detection error:', error);
    }
    
    return anomalies;
}

// Calculate points for an action
async function calculatePoints(userId, action, data) {
    let points = 0;
    let reason = '';
    
    try {
        // Get service details for multiplier
        let serviceMultiplier = 1.0;
        if (data.serviceId) {
            const [serviceRows] = await mysqlDb.execute(
                'SELECT type FROM services WHERE id = ?',
                [data.serviceId]
            );
            if (serviceRows.length > 0) {
                serviceMultiplier = POINTS_RULES.service_type_multiplier[serviceRows[0].type] || 1.0;
            }
        }
        
        if (action === 'rating') {
            points = POINTS_RULES.rating[data.rating] || 10;
            reason = `Rating ${data.rating} stars`;
        } else if (action === 'review') {
            points = POINTS_RULES.review.base;
            reason = 'Review submission';
            
            // Length bonus
            if (data.reviewLength) {
                const lengthBonus = Math.floor(data.reviewLength * POINTS_RULES.review.lengthBonus);
                points += lengthBonus;
                reason += ` + ${lengthBonus} length bonus`;
            }
            
            // Sentiment bonus
            if (data.sentiment && POINTS_RULES.review.sentiment[data.sentiment]) {
                const sentimentBonus = POINTS_RULES.review.sentiment[data.sentiment];
                points += sentimentBonus;
                reason += ` + ${sentimentBonus} ${data.sentiment} sentiment`;
            }
        }
        
        // Apply service type multiplier
        if (serviceMultiplier !== 1.0) {
            points = Math.floor(points * serviceMultiplier);
            reason += ` (${serviceMultiplier}x service multiplier)`;
        }
        
    } catch (error) {
        console.error('Points calculation error:', error);
        points = 0;
        reason = 'Error in calculation';
    }
    
    return { points, reason };
}

// Routes

// Calculate and award points
app.post('/api/calculate-points', async (req, res) => {
    try {
        const { userId, action, ...actionData } = req.body;
        
        if (!userId || !action) {
            return res.status(400).json({ error: 'userId and action are required' });
        }
        
        // Check for anomalies
        const anomalies = await detectAnomalies(userId, action, actionData);
        
        // Calculate points
        const { points, reason } = await calculatePoints(userId, action, actionData);
        
        let finalPoints = points;
        
        // Reduce points if anomalies detected
        if (anomalies.length > 0) {
            finalPoints = Math.floor(points * 0.5); // 50% penalty for suspicious activity
            console.warn(`Anomalies detected for user ${userId}:`, anomalies);
        }
        
        // Record transaction
        const transaction = new LoyaltyTransaction({
            userId,
            action,
            points: finalPoints,
            serviceId: actionData.serviceId,
            rating: actionData.rating,
            reviewLength: actionData.reviewLength,
            sentiment: actionData.sentiment,
            reason,
            metadata: { anomalies, originalPoints: points }
        });
        
        await transaction.save();
        
        // Update user's loyalty points in MySQL
        await mysqlDb.execute(
            'UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?',
            [finalPoints, userId]
        );
        
        // Get updated total
        const [userRows] = await mysqlDb.execute(
            'SELECT loyalty_points FROM users WHERE id = ?',
            [userId]
        );
        
        res.json({
            message: 'Points calculated and awarded',
            pointsAwarded: finalPoints,
            reason,
            totalPoints: userRows[0]?.loyalty_points || 0,
            anomaliesDetected: anomalies,
            transactionId: transaction._id
        });
        
    } catch (error) {
        console.error('Calculate points error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get user's loyalty summary
app.get('/api/loyalty/:userId', async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        
        // Get current points from MySQL
        const [userRows] = await mysqlDb.execute(
            'SELECT loyalty_points FROM users WHERE id = ?',
            [userId]
        );
        
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Get transaction history from MongoDB
        const transactions = await LoyaltyTransaction.find({ userId })
            .sort({ createdAt: -1 })
            .limit(20)
            .select('-__v');
        
        // Calculate statistics
        const totalEarned = await LoyaltyTransaction.aggregate([
            { $match: { userId } },
            { $group: { _id: null, total: { $sum: '$points' } } }
        ]);
        
        const actionBreakdown = await LoyaltyTransaction.aggregate([
            { $match: { userId } },
            { $group: { _id: '$action', total: { $sum: '$points' }, count: { $sum: 1 } } }
        ]);
        
        res.json({
            userId,
            currentPoints: userRows[0].loyalty_points,
            totalEarned: totalEarned[0]?.total || 0,
            actionBreakdown,
            recentTransactions: transactions,
            tier: getLoyaltyTier(userRows[0].loyalty_points)
        });
        
    } catch (error) {
        console.error('Get loyalty summary error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get loyalty leaderboard
app.get('/api/loyalty/leaderboard', async (req, res) => {
    try {
        const [rows] = await mysqlDb.execute(`
            SELECT 
                id,
                username,
                loyalty_points
            FROM users 
            ORDER BY loyalty_points DESC 
            LIMIT 10
        `);
        
        const leaderboard = rows.map((user, index) => ({
            rank: index + 1,
            userId: user.id,
            username: user.username,
            points: user.loyalty_points,
            tier: getLoyaltyTier(user.loyalty_points)
        }));
        
        res.json({
            leaderboard
        });
        
    } catch (error) {
        console.error('Get leaderboard error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Redeem points (placeholder for future implementation)
app.post('/api/loyalty/:userId/redeem', async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        const { points, item } = req.body;
        
        if (!points || !item) {
            return res.status(400).json({ error: 'Points and item are required' });
        }
        
        // Check if user has enough points
        const [userRows] = await mysqlDb.execute(
            'SELECT loyalty_points FROM users WHERE id = ?',
            [userId]
        );
        
        if (userRows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        if (userRows[0].loyalty_points < points) {
            return res.status(400).json({ error: 'Insufficient points' });
        }
        
        // Deduct points
        await mysqlDb.execute(
            'UPDATE users SET loyalty_points = loyalty_points - ? WHERE id = ?',
            [points, userId]
        );
        
        // Record redemption transaction
        const transaction = new LoyaltyTransaction({
            userId,
            action: 'redemption',
            points: -points,
            reason: `Redeemed ${item}`,
            metadata: { item }
        });
        
        await transaction.save();
        
        res.json({
            message: 'Points redeemed successfully',
            item,
            pointsDeducted: points,
            remainingPoints: userRows[0].loyalty_points - points,
            transactionId: transaction._id
        });
        
    } catch (error) {
        console.error('Redeem points error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Helper function to determine loyalty tier
function getLoyaltyTier(points) {
    if (points >= 1000) return 'Platinum';
    if (points >= 500) return 'Gold';
    if (points >= 200) return 'Silver';
    return 'Bronze';
}

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'Loyalty Service' });
});

// Initialize and start server
async function startServer() {
    await initializeConnections();
    app.listen(PORT, () => {
        console.log(`Loyalty Service running on port ${PORT}`);
    });
}

startServer().catch(console.error);