// reviews-service/app.js
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = 3003;

// Middleware
app.use(express.json());
app.use(cors());

// MongoDB connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/mmt_reviews';

// Review schema
const reviewSchema = new mongoose.Schema({
    userId: { type: Number, required: true },
    bookingId: { type: Number, required: true },
    serviceId: { type: Number, required: true },
    reviewText: { type: String, required: true, minlength: 10, maxlength: 1000 },
    sentiment: { type: String, enum: ['positive', 'neutral', 'negative'], default: 'neutral' },
    flaggedAsSpam: { type: Boolean, default: false },
    moderationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved' }
}, {
    timestamps: true
});

// Create unique index to prevent duplicate reviews for same booking
reviewSchema.index({ userId: 1, bookingId: 1 }, { unique: true });

const Review = mongoose.model('Review', reviewSchema);

// Initialize MongoDB connection only
async function initializeConnection() {
    const maxRetries = 10;
    let retries = 0;
    
    while (retries < maxRetries) {
        try {
            await mongoose.connect(MONGODB_URI);
            console.log('Connected to MongoDB for Reviews Service');
            return;
        } catch (error) {
            retries++;
            console.error(`MongoDB connection attempt ${retries}/${maxRetries} failed:`, error.message);
            
            if (retries === maxRetries) {
                console.error('MongoDB max retries reached. Exiting...');
                process.exit(1);
            }
            
            console.log(`Retrying MongoDB in 5 seconds...`);
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
}

// Simple sentiment analysis function
function analyzeSentiment(text) {
    const positiveWords = ['good', 'great', 'excellent', 'amazing', 'wonderful', 'fantastic', 'love', 'perfect', 'awesome'];
    const negativeWords = ['bad', 'terrible', 'awful', 'horrible', 'hate', 'worst', 'disgusting', 'poor', 'disappointing'];
    
    const words = text.toLowerCase().split(/\s+/);
    let positiveCount = 0;
    let negativeCount = 0;
    
    words.forEach(word => {
        if (positiveWords.includes(word)) positiveCount++;
        if (negativeWords.includes(word)) negativeCount++;
    });
    
    if (positiveCount > negativeCount) return 'positive';
    if (negativeCount > positiveCount) return 'negative';
    return 'neutral';
}

// Routes

// Submit a review (simplified - no booking validation)
app.post('/api/reviews', async (req, res) => {
    try {
        const { userId, bookingId, serviceId, reviewText } = req.body;

        // Validate input
        if (!userId || !bookingId || !serviceId || !reviewText) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (reviewText.length < 10) {
            return res.status(400).json({ error: 'Review must be at least 10 characters long' });
        }

        if (reviewText.length > 1000) {
            return res.status(400).json({ error: 'Review must be less than 1000 characters' });
        }

        // Check if review already exists
        const existingReview = await Review.findOne({ userId, bookingId });
        if (existingReview) {
            return res.status(409).json({ error: 'Review already submitted for this booking' });
        }

        // Analyze sentiment
        const sentiment = analyzeSentiment(reviewText);

        // Create new review
        const review = new Review({
            userId,
            bookingId,
            serviceId,
            reviewText,
            sentiment
        });

        await review.save();

        // Notify loyalty service about new review
        try {
            await axios.post(`http://loyalty-service:3004/api/calculate-points`, {
                userId,
                action: 'review',
                reviewLength: reviewText.length,
                sentiment,
                serviceId
            });
        } catch (error) {
            console.error('Failed to notify loyalty service:', error.message);
        }

        res.status(201).json({
            message: 'Review submitted successfully',
            review: {
                id: review._id,
                userId,
                bookingId,
                serviceId,
                reviewText,
                sentiment,
                createdAt: review.createdAt
            }
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ error: 'Review already exists for this booking' });
        }
        console.error('Submit review error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get reviews for a service
app.get('/api/reviews/service/:serviceId', async (req, res) => {
    try {
        const serviceId = parseInt(req.params.serviceId);
        const { page = 1, limit = 10, sentiment } = req.query;

        const query = { 
            serviceId,
            moderationStatus: 'approved'
        };

        if (sentiment && ['positive', 'neutral', 'negative'].includes(sentiment)) {
            query.sentiment = sentiment;
        }

        const reviews = await Review.find(query)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit))
            .select('-__v');

        const totalReviews = await Review.countDocuments(query);

        res.json({
            serviceId,
            reviews,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: totalReviews,
                pages: Math.ceil(totalReviews / limit)
            },
            sentiment_summary: {
                positive: await Review.countDocuments({ serviceId, sentiment: 'positive', moderationStatus: 'approved' }),
                neutral: await Review.countDocuments({ serviceId, sentiment: 'neutral', moderationStatus: 'approved' }),
                negative: await Review.countDocuments({ serviceId, sentiment: 'negative', moderationStatus: 'approved' })
            }
        });
    } catch (error) {
        console.error('Get service reviews error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get reviews by user
app.get('/api/reviews/user/:userId', async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);

        const reviews = await Review.find({ userId })
            .sort({ createdAt: -1 })
            .select('-__v');

        res.json({
            userId,
            reviews
        });
    } catch (error) {
        console.error('Get user reviews error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update a review (only if within 24 hours)
app.put('/api/reviews/:reviewId', async (req, res) => {
    try {
        const reviewId = req.params.reviewId;
        const { reviewText, userId } = req.body;

        if (!reviewText || reviewText.length < 10) {
            return res.status(400).json({ error: 'Review must be at least 10 characters long' });
        }

        if (reviewText.length > 1000) {
            return res.status(400).json({ error: 'Review must be less than 1000 characters' });
        }

        const review = await Review.findOne({ _id: reviewId, userId });
        if (!review) {
            return res.status(404).json({ error: 'Review not found' });
        }

        // Check if within 24 hours
        const now = new Date();
        const hoursDiff = (now - review.createdAt) / (1000 * 60 * 60);

        if (hoursDiff > 24) {
            return res.status(403).json({ error: 'Review can only be updated within 24 hours' });
        }

        // Update review with new sentiment analysis
        const sentiment = analyzeSentiment(reviewText);
        
        review.reviewText = reviewText;
        review.sentiment = sentiment;
        review.moderationStatus = 'approved';
        
        await review.save();

        res.json({
            message: 'Review updated successfully',
            review: {
                id: review._id,
                reviewText: review.reviewText,
                sentiment: review.sentiment,
                updatedAt: review.updatedAt
            }
        });
    } catch (error) {
        console.error('Update review error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get all reviews (for loyalty service and analysis)
app.get('/api/reviews', async (req, res) => {
    try {
        const { userId, serviceId, sentiment, flagged } = req.query;
        
        const query = {};
        if (userId) query.userId = parseInt(userId);
        if (serviceId) query.serviceId = parseInt(serviceId);
        if (sentiment) query.sentiment = sentiment;
        if (flagged) query.flaggedAsSpam = flagged === 'true';

        const reviews = await Review.find(query)
            .sort({ createdAt: -1 })
            .select('-__v');

        res.json({
            reviews: reviews
        });
    } catch (error) {
        console.error('Get all reviews error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Flag review as spam (for moderation)
app.post('/api/reviews/:reviewId/flag', async (req, res) => {
    try {
        const reviewId = req.params.reviewId;
        const { reason } = req.body;

        const review = await Review.findById(reviewId);
        if (!review) {
            return res.status(404).json({ error: 'Review not found' });
        }

        review.flaggedAsSpam = true;
        review.moderationStatus = 'pending';
        await review.save();

        res.json({
            message: 'Review flagged for moderation',
            reviewId: review._id
        });
    } catch (error) {
        console.error('Flag review error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'Reviews Service' });
});

// Initialize and start server
async function startServer() {
    await initializeConnection();
    app.listen(PORT, () => {
        console.log(`Reviews Service running on port ${PORT}`);
    });
}

startServer().catch(console.error);