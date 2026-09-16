const mongoose = require('mongoose');
require('dotenv').config();

const mongoDbConnection = async () => {
    const mongoUrl = process.env.MONODB_URL || process.env.MONGODB_URL || process.env.MONGO_URI;

    if (!mongoUrl) {
        console.error('❌ MongoDB Connection Error: MONGODB_URL is not defined in environment variables.');
        return;
    }

    try {
        mongoose.connection.on('connected', () => {
            console.log('✅ Connected to MongoDB database successfully');
        });

        mongoose.connection.on('error', (err) => {
            console.error('❌ MongoDB runtime connection error:', err.message);
        });

        mongoose.connection.on('disconnected', () => {
            console.warn('⚠️ MongoDB database disconnected');
        });

        await mongoose.connect(mongoUrl, {
            serverSelectionTimeoutMS: 10000,
        });
    } catch (err) {
        console.error('❌ Failed to connect to MongoDB on startup:', err.message);
    }
};

module.exports = mongoDbConnection;