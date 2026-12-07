const jwt = require('jsonwebtoken');
const userModel = require('../models/userModel');

const createToken = (user) =>
    jwt.sign({ userId: String(user._id) }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '24h' });

// Returns null for a missing, invalid or expired token, or a deleted user.
// Database errors are thrown, so an outage is not mistaken for a bad token.
const getUserFromToken = async (token) => {
    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
        return null;
    }
    // Read the user each time so role changes and deletions apply immediately
    return userModel.initModel().findById(payload.userId);
};

const requireAuth = async (req, res, next) => {
    try {
        const [scheme, token] = (req.headers.authorization || '').split(' ');
        const user = scheme === 'Bearer' ? await getUserFromToken(token) : null;
        if (!user) {
            return res.status(401).json({ message: 'Authentication required' });
        }
        req.user = user;
        next();
    } catch (error) {
        console.error('Error checking authentication:', error);
        res.status(500).json({ message: 'Error checking authentication' });
    }
};

const requireAdmin = (req, res, next) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ message: 'Admin access required' });
    }
    next();
};

const requireSocketAuth = async (socket, next) => {
    try {
        const user = await getUserFromToken(socket.handshake.auth?.token);
        next(user ? undefined : new Error('Authentication required'));
    } catch (error) {
        console.error('Error checking socket authentication:', error);
        next(new Error('Error checking authentication'));
    }
};

module.exports = { createToken, requireAuth, requireAdmin, requireSocketAuth };
