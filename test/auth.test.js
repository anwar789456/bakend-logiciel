const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { startServer, addUser, users } = require('../test-support/startServer');

const API = '/admin/api/logiciel';
let server;
let admin;
let employee;

const call = async (method, route, { token, body } = {}) => {
    const response = await fetch(server.url + route, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body)
    });
    const text = await response.text();
    return { status: response.status, text, json: () => JSON.parse(text) };
};
const login = (username, password) => call('POST', `${API}/login`, { body: { username, password } });
const tokenFor = async (username, password) => (await login(username, password)).json().token;

before(async () => {
    admin = addUser({ username: 'boss', password: 'boss-pass', role: 'admin' });
    employee = addUser({ username: 'worker', password: 'worker-pass' });
    server = await startServer();
});

after(() => {
    server.io.close();
    server.httpServer.closeAllConnections();
});

test('every route except the public ones rejects requests without a token', async () => {
    const routesDir = path.join(__dirname, '..', 'routes');
    const prefixes = {
        'devisRoutes.js': API, 'factureRoutes.js': API, 'factureCompteurRouter.js': API,
        'bonLivraisonRoutes.js': API, 'recuPaiementRoutes.js': API, 'backupRoutes.js': `${API}/backup`,
        'statsRoutes.js': `${API}/stats`, 'aiAssistantRoutes.js': `${API}/ai`,
        'ficheCommandeRoutes.js': `${API}/fichecommande`
    };
    const skipped = ['authRoutes.js', 'publicRoutes.js', 'ficheCommandeRouter.js']; // the last one is not mounted
    let checked = 0;

    for (const file of fs.readdirSync(routesDir).filter((name) => !skipped.includes(name))) {
        for (const layer of require(path.join(routesDir, file)).stack.filter((item) => item.route)) {
            const route = (prefixes[file] || '') + layer.route.path.replace(/:\w+/g, 'x');
            for (const method of Object.keys(layer.route.methods)) {
                if (method === 'get' && /\/logo\/x$|get-banner-advertisement$/.test(route)) continue;
                const { status } = await call(method.toUpperCase(), route);
                assert.equal(status, 401, `${method} ${route}`);
                checked++;
            }
        }
    }
    assert.ok(checked > 120, `only ${checked} routes checked`);
});

test('login works with an old plain-text password and replaces it with a hash', async () => {
    const response = await login('boss', 'boss-pass');
    assert.equal(response.status, 200);
    assert.doesNotMatch(response.text, /password|boss-pass/);
    assert.match(admin.password, /^\$2b\$12\$/);
    assert.equal((await login('boss', 'boss-pass')).status, 200);
    assert.equal((await login('boss', admin.password)).status, 401, 'the hash itself must not work as a password');
});

test('login rejects wrong passwords and query objects', async () => {
    assert.equal((await login('boss', 'wrong')).status, 401);
    assert.equal((await login('nobody', 'wrong')).status, 401);
    assert.equal((await login({ $ne: null }, { $ne: null })).status, 400);
    assert.equal((await call('POST', `${API}/login`)).status, 400);
});

test('forged, unsigned and expired tokens are rejected', async () => {
    const payload = { userId: String(admin._id) };
    const tokens = [
        Buffer.from(JSON.stringify({ ...payload, role: 'admin', exp: Date.now() + 1e9 })).toString('base64'), // old format
        jwt.sign(payload, 'other-secret'),
        jwt.sign(payload, '', { algorithm: 'none' }),
        jwt.sign(payload, 'test-secret', { expiresIn: -1 })
    ];
    for (const token of tokens) {
        assert.equal((await call('GET', `${API}/me`, { token })).status, 401);
    }
});

test('user responses never contain passwords', async () => {
    const token = await tokenFor('worker', 'worker-pass');
    for (const route of ['me', 'get-users', `get-user/${admin._id}`]) {
        const response = await call('GET', `${API}/${route}`, { token });
        assert.equal(response.status, 200);
        assert.doesNotMatch(response.text, /password|\$2b\$/);
    }
});

test('employees can edit their own profile but not their role or other users', async () => {
    const token = await tokenFor('worker', 'worker-pass');
    const own = `${API}/update-user/${employee._id}`;

    assert.equal((await call('PUT', own, { token, body: { bank: 'BIAT', role: 'admin' } })).status, 200);
    assert.equal(employee.bank, 'BIAT');
    assert.equal(employee.role, 'employee');

    assert.equal((await call('PUT', own, { token, body: { password: 'new-pass' } })).status, 200);
    assert.equal((await login('worker', 'worker-pass')).status, 401);
    assert.equal((await login('worker', 'new-pass')).status, 200);

    const other = { token, body: { password: 'hacked' } };
    assert.equal((await call('PUT', `${API}/update-user/${admin._id}`, other)).status, 403);
    assert.equal((await call('DELETE', `${API}/delete-user/${admin._id}`, { token })).status, 403);
    assert.equal((await call('POST', `${API}/create-user`, { token, body: { username: 'x', password: 'x' } })).status, 403);
});

test('admins can manage users, and a deleted user loses access immediately', async () => {
    const token = await tokenFor('boss', 'boss-pass');
    const created = await call('POST', `${API}/create-user`, { token, body: { username: 'temp', password: 'temp-pass', role: 'employee' } });
    assert.equal(created.status, 201);
    assert.doesNotMatch(created.text, /password|\$2b\$/);

    const { _id } = created.json();
    const tempToken = await tokenFor('temp', 'temp-pass');
    assert.equal((await call('PUT', `${API}/update-user/${_id}`, { token, body: { access_routes: [{ access_route: 'devis', access_right: 'read only' }] } })).status, 200);
    assert.equal((await login('temp', 'temp-pass')).status, 200, 'editing access must keep the password');

    assert.equal((await call('DELETE', `${API}/delete-user/${_id}`, { token })).status, 200);
    assert.equal(users.length, 2);
    assert.equal((await call('GET', `${API}/me`, { token: tempToken })).status, 401);
});

test('logo routes serve logos but no other files', async () => {
    const [logo] = fs.readdirSync(path.join(__dirname, '..', 'uploads', 'logos'));
    for (const prefix of ['', '/facture', '/bonlivraison', '/recupaiement']) {
        assert.equal((await call('GET', `${API}${prefix}/logo/${logo}`)).status, 200);
        assert.equal((await call('GET', `${API}${prefix}/logo/..%2F..%2Fserver.js`)).status, 404);
    }
});

test('live updates require a token', async () => {
    const connect = async (auth) => {
        const { sid } = JSON.parse((await (await fetch(`${server.url}/admin/socket.io/?EIO=4&transport=polling`)).text()).slice(1));
        const session = `${server.url}/admin/socket.io/?EIO=4&transport=polling&sid=${sid}`;
        await fetch(session, { method: 'POST', body: `40${JSON.stringify(auth)}` });
        return (await fetch(session)).text();
    };
    assert.match(await connect({}), /^44.*Authentication required/);
    assert.match(await connect({ token: await tokenFor('boss', 'boss-pass') }), /^40/);
});

test('repeated failed logins are blocked for that username only', async () => {
    for (let i = 0; i < 10; i++) await login('victim', 'guess');
    assert.equal((await login('victim', 'guess')).status, 429);
    assert.equal((await login('boss', 'boss-pass')).status, 200);
});
