const express  = require('express');
const http     = require('http');
const { Server } = require('socket.io');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const path     = require('path');
const fs       = require('fs');
const { v4: uuidv4 } = require('uuid');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server);

// Railway provides PORT via env variable — must use it
const PORT   = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || 'shadowrealm_jwt_secret_2025';

// ─── Persistent storage ───────────────────────────────────────────────────────
// On Railway, /tmp is writable. For true persistence use Railway volumes or a DB.
// For simplicity we use a local file — works fine for personal use.
// Use DATA_DIR env var (Railway Volume) for persistence, fallback to local
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DB_FILE  = path.join(DATA_DIR, 'db.json');

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch(e) { console.error('DB load error:', e.message); }
  return { users: {}, rooms: {}, dms: {} };
}

function saveDB() {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(db)); }
  catch(e) { console.error('DB save error:', e.message); }
}

let db = loadDB();

['general', 'random', 'gaming'].forEach(name => {
  if (!db.rooms[name]) db.rooms[name] = { name, passwordHash: null, messages: [], creator: null };
});
saveDB();

// ─── Online tracking ──────────────────────────────────────────────────────────
const online = new Map();

function onlineList() {
  const seen = new Set(), list = [];
  for (const u of online.values()) if (!seen.has(u.username)) { seen.add(u.username); list.push(u.username); }
  return list;
}

function roomList() {
  return Object.values(db.rooms).map(r => ({ name: r.name, locked: !!r.passwordHash, messageCount: r.messages.length }));
}

function dmKey(a, b) { return [a, b].sort().join('::'); }

// ─── Express ──────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname)));

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password required.' });
  const u = username.trim().toLowerCase();
  if (u.length < 2 || u.length > 20) return res.status(400).json({ error: 'Username must be 2–20 characters.' });
  if (password.length < 4) return res.status(400).json({ error: 'Password must be at least 4 characters.' });
  if (db.users[u]) return res.status(409).json({ error: 'Username already taken.' });
  db.users[u] = { username: u, passwordHash: await bcrypt.hash(password, 10), joinedAt: Date.now() };
  saveDB();
  res.json({ token: jwt.sign({ username: u }, SECRET, { expiresIn: '30d' }), username: u });
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {};
  const u = username?.trim().toLowerCase();
  const user = db.users[u];
  if (!user) return res.status(401).json({ error: 'Wrong username or password.' });
  if (!await bcrypt.compare(password, user.passwordHash)) return res.status(401).json({ error: 'Wrong username or password.' });
  res.json({ token: jwt.sign({ username: u }, SECRET, { expiresIn: '30d' }), username: u });
});

// ─── Socket.io ────────────────────────────────────────────────────────────────
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('No token'));
    socket.username = jwt.verify(token, SECRET).username;
    next();
  } catch { next(new Error('Invalid token')); }
});

io.on('connection', socket => {
  const { username } = socket;
  online.set(socket.id, { username });
  console.log(`[+] ${username} connected`);

  socket.emit('room_list', roomList());
  io.emit('online_users', onlineList());

  socket.on('room_create', async ({ name, password }) => {
    const n = (name||'').trim().toLowerCase().replace(/[^a-z0-9-_]/g,'').slice(0,24);
    if (!n) return socket.emit('room_error', { error: 'Invalid room name.' });
    if (db.rooms[n]) return socket.emit('room_error', { error: `"${n}" already exists — join it instead!` });
    db.rooms[n] = { name: n, passwordHash: password ? await bcrypt.hash(password, 8) : null, messages: [], creator: username };
    saveDB();
    socket.join('room:' + n);
    socket.emit('room_joined', { room: n });
    socket.emit('room_history', { room: n, messages: [] });
    io.emit('room_list', roomList());
  });

  socket.on('room_join', async ({ name, password }) => {
    const n = (name||'').trim().toLowerCase().replace(/[^a-z0-9-_]/g,'').slice(0,24);
    if (!n) return;
    const room = db.rooms[n];
    if (!room) return socket.emit('room_error', { error: `"${n}" doesn't exist — create it first!` });
    if (room.passwordHash) {
      if (!password) return socket.emit('room_needs_password', { room: n });
      if (!await bcrypt.compare(password, room.passwordHash)) return socket.emit('room_error', { error: 'Wrong room password!' });
    }
    socket.join('room:' + n);
    socket.emit('room_joined', { room: n });
    socket.emit('room_history', { room: n, messages: room.messages.slice(-100) });
  });

  socket.on('room_leave', name => socket.leave('room:' + name));

  socket.on('room_message', ({ room, text }) => {
    if (!room || !text || typeof text !== 'string') return;
    const r = db.rooms[room];
    if (!r) return;
    const msg = { id: uuidv4(), from: username, room, text: text.trim().slice(0,1000), ts: Date.now() };
    r.messages.push(msg);
    if (r.messages.length > 500) r.messages = r.messages.slice(-500);
    saveDB();
    io.to('room:' + room).emit('room_message', msg);
  });

  socket.on('dm_send', ({ to, text }) => {
    if (!to || !text) return;
    const key = dmKey(username, to);
    if (!db.dms[key]) db.dms[key] = [];
    const msg = { id: uuidv4(), from: username, to, text: text.trim().slice(0,1000), ts: Date.now() };
    db.dms[key].push(msg);
    if (db.dms[key].length > 500) db.dms[key] = db.dms[key].slice(-500);
    saveDB();
    for (const [sid, u] of online.entries()) if (u.username === to) io.to(sid).emit('dm_message', msg);
    socket.emit('dm_message', msg);
  });

  socket.on('dm_history', ({ with: other }) => {
    socket.emit('dm_history', { with: other, messages: (db.dms[dmKey(username, other)] || []).slice(-100) });
  });

  socket.on('typing_start', ({ channel, to }) => {
    if (channel === 'room') socket.to('room:' + to).emit('typing_start', { from: username });
    else for (const [sid, u] of online.entries()) if (u.username === to) io.to(sid).emit('typing_start', { from: username });
  });

  socket.on('typing_stop', ({ channel, to }) => {
    if (channel === 'room') socket.to('room:' + to).emit('typing_stop', { from: username });
    else for (const [sid, u] of online.entries()) if (u.username === to) io.to(sid).emit('typing_stop', { from: username });
  });

  socket.on('disconnect', () => {
    online.delete(socket.id);
    console.log(`[-] ${username} disconnected`);
    io.emit('online_users', onlineList());
  });
});

server.listen(PORT, () => console.log(`\n🎮  Shadow Realm running on port ${PORT}\n`));
