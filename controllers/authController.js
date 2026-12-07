const userModel = require('../models/userModel');
const { createToken } = require('../middleware/auth');
const { isHashed, hashPassword, verifyPassword } = require('../utils/passwords');

const login = async (req, res) => {
    try {
        const { username, password } = req.body || {};
        // Must be strings: an object here would be treated as a MongoDB query
        if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
            return res.status(400).json({ message: 'Username and password are required' });
        }

        const User = userModel.initModel();
        // Usernames are not unique in the database, so check every match
        const candidates = await User.find({ username }).select('+password');
        for (const user of candidates) {
            if (!(await verifyPassword(password, user.password))) continue;

            if (!isHashed(user.password)) {
                await User.updateOne({ _id: user._id }, { password: await hashPassword(password) });
            }
            return res.status(200).json({ user, token: createToken(user) });
        }

        res.status(401).json({ message: 'Invalid credentials' });
    } catch (error) {
        console.error('Error logging in:', error);
        res.status(500).json({ message: 'Error logging in' });
    }
};

const getMe = (req, res) => {
    res.status(200).json(req.user);
};

module.exports = { login, getMe };
