const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { login } = require('../controllers/authController');

const router = express.Router();

// 10 failed attempts per username and IP address every 15 minutes
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.username).toLowerCase()}`,
    message: { message: 'Too many login attempts. Please try again later.' }
});

router.post('/admin/api/logiciel/login', loginLimiter, login);

module.exports = router;
