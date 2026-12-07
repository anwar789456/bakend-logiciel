// Starts the real server.js with an in-memory users collection.
// It never connects to MongoDB, whatever .env contains.
const { once } = require('events');
const mongoose = require('mongoose');

process.env.PORT = process.env.TEST_PORT || '0';
process.env.JWT_SECRET = 'test-secret';
process.env.MONGODB_URI_SECONDARY = 'mongodb://127.0.0.1:1/never-used';

const conn2 = mongoose.createConnection();
const replaceModule = (path, exports) => {
    const id = require.resolve(path);
    require.cache[id] = { id, filename: id, loaded: true, exports };
};
replaceModule('../config/db', { connectDB: async () => ({ conn2 }), getConnections: () => ({ conn2 }) });
replaceModule('../initChangeStreams', () => {});

const users = [];
const User = require('../models/userModel').initModel();
const toDocs = (rows) => rows.map((row) => User.hydrate({ ...row }));
const byId = (id) => users.find((row) => String(row._id) === String(id));
const assign = (row, updates) => Object.entries(updates).forEach(([key, value]) => {
    if (value !== undefined) row[key] = value;
});

User.find = (filter = {}) => {
    const docs = toDocs(users.filter((row) => !filter.username || row.username === filter.username));
    return Object.assign(Promise.resolve(docs), { select: async () => docs });
};
User.findById = async (id) => (byId(id) ? toDocs([byId(id)])[0] : null);
User.updateOne = async ({ _id }, updates) => assign(byId(_id), updates);
User.findByIdAndUpdate = async (id, updates) => {
    assign(byId(id), updates);
    return toDocs([byId(id)])[0];
};
User.findByIdAndDelete = async (id) => users.splice(users.indexOf(byId(id)), 1)[0];
User.prototype.save = async function () {
    users.push(this.toObject());
    return this;
};

const addUser = (fields) => {
    const row = { _id: new mongoose.Types.ObjectId(), role: 'employee', access_routes: [], ...fields };
    users.push(row);
    return row;
};

const startServer = async () => {
    const { io } = require('../server');
    const { httpServer } = io;
    if (!httpServer.listening) await once(httpServer, 'listening');
    return { io, httpServer, url: `http://127.0.0.1:${httpServer.address().port}` };
};

module.exports = { startServer, addUser, users };
