const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const isHashed = (stored) => /^\$2[aby]\$\d{2}\$/.test(stored || '');

const hashPassword = (password) => bcrypt.hash(password, 12);

const sameText = (a, b) => {
    const digest = (text) => crypto.createHash('sha256').update(text).digest();
    return crypto.timingSafeEqual(digest(a), digest(b));
};

// Accounts created before passwords were hashed still hold plain text until
// their next login (or until scripts/hash-passwords.js has been run).
const verifyPassword = async (password, stored) => {
    if (!stored) return false;
    return isHashed(stored) ? bcrypt.compare(password, stored) : sameText(password, stored);
};

module.exports = { isHashed, hashPassword, verifyPassword };
