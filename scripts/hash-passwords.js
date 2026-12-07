// Run once after deploying: node scripts/hash-passwords.js
// Hashes every password still stored as plain text. Safe to run again.
const { connectDB } = require('../config/db');
const userModel = require('../models/userModel');
const { isHashed, hashPassword } = require('../utils/passwords');

const run = async () => {
    const { conn2 } = await connectDB();
    const User = userModel.initModel();
    const users = await User.find().select('+password');

    let hashed = 0;
    for (const user of users) {
        if (!user.password || isHashed(user.password)) continue;
        await User.updateOne({ _id: user._id }, { password: await hashPassword(user.password) });
        hashed++;
    }

    console.log(`${hashed} of ${users.length} passwords hashed, the rest were already done.`);
    await conn2.close();
};

run().catch((error) => {
    console.error('Failed to hash passwords:', error);
    process.exit(1);
});
