// Santhe - Local Farmer Market. Zero-dependency Node.js server (Node 16+).
const os = require('os'), http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const DB = path.join(__dirname, 'data', 'db.json');
const PUB = path.join(__dirname, 'public');
const DISTRICTS = ['Mysuru','Mandya','Kolar','Belagavi','Dharwad','Hassan','Tumakuru','Chikkaballapur'];
const CATEGORIES = ['Vegetables','Fruits','Grains','Pulses','Spices'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };


// ---------- Storage: Postgres when DATABASE_URL is set, otherwise a local JSON file ----------
const SEED = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'seed.json'), 'utf8'));

function fileStore() {
  const load = () => {
    if (!fs.existsSync(DB)) fs.writeFileSync(DB, JSON.stringify({ users: [], listings: SEED() }, null, 2));
    return JSON.parse(fs.readFileSync(DB, 'utf8'));
  };
  const save = (d) => fs.writeFileSync(DB, JSON.stringify(d, null, 2));
  return {
    async listings() { return load().listings; },
    async user(phone) { return load().users.find((u) => u.phone === phone); },
    async addUser(u) { const d = load(); d.users.push(u); save(d); },
    async addListing(l) {
      const d = load();
      l.id = d.listings.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      d.listings.push(l); save(d);
    },
  };
}

function pgStore() {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  const ready = (async () => {
    await pool.query('CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY, name TEXT, salt TEXT, hash TEXT)');
    await pool.query('CREATE TABLE IF NOT EXISTS listings (id SERIAL PRIMARY KEY, crop TEXT, cat TEXT, farmer TEXT, phone TEXT, dist TEXT, price NUMERIC, qty NUMERIC, org BOOLEAN, trend JSONB)');
    const c = await pool.query('SELECT COUNT(*)::int AS n FROM listings');
    if (c.rows[0].n === 0) for (const l of SEED()) await insertListing(l);
  })();
  const insertListing = (l) => pool.query(
    'INSERT INTO listings (crop,cat,farmer,phone,dist,price,qty,org,trend) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [l.crop, l.cat, l.farmer, l.phone, l.dist, l.price, l.qty, l.org, JSON.stringify(l.trend)]);
  return {
    async listings() {
      await ready;
      const r = await pool.query('SELECT id,crop,cat,farmer,phone,dist,price::float AS price,qty::float AS qty,org,trend FROM listings ORDER BY id');
      return r.rows;
    },
    async user(phone) { await ready; return (await pool.query('SELECT * FROM users WHERE phone=$1', [phone])).rows[0]; },
    async addUser(u) { await ready; await pool.query('INSERT INTO users (phone,name,salt,hash) VALUES ($1,$2,$3,$4)', [u.phone, u.name, u.salt, u.hash]); },
    async addListing(l) { await ready; await insertListing(l); },
  };
}

const store = process.env.DATABASE_URL ? pgStore() : fileStore();
console.log(process.env.DATABASE_URL ? 'Storage: Postgres database' : 'Storage: local file data/db.json');

const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

async function createListing(b) {
  const name = String(b.name || '').trim(), crop = String(b.crop || '').trim();
  const phone = String(b.phone || '').trim(), password = String(b.password || '');
  const price = Number(b.price), qty = Number(b.qty);
  if (!name || !crop) return [400, 'Enter your name and the crop.'];
  if (!/^[6-9]\d{9}$/.test(phone)) return [400, 'Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.'];
  if (password.length < 4) return [400, 'Password must have at least 4 characters.'];
  if (!(price > 0) || !(qty > 0)) return [400, 'Price and quantity must be more than zero.'];
  if (!DISTRICTS.includes(b.district) || !CATEGORIES.includes(b.category)) return [400, 'Choose a district and category from the list.'];

  const user = await store.user(phone);
  let msg;
  if (user) {
    if (hash(password, user.salt) !== user.hash) return [401, 'Wrong password for this phone number.'];
    msg = 'Listing posted. Welcome back, ' + user.name + '.';
  } else {
    const salt = crypto.randomBytes(16).toString('hex');
    await store.addUser({ phone, name, salt, hash: hash(password, salt) });
    msg = 'You are registered and your listing is posted.';
  }
  await store.addListing({ crop, cat: b.category, farmer: name, phone, dist: b.district,
    price, qty, org: !!b.organic, trend: [price, price, price] });
  return [201, msg];
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/listings' && req.method === 'GET') {
    store.listings().then((l) => send(res, 200, l)).catch(() => send(res, 500, { error: 'Database error.' }));
    return;
  }
  if (url.pathname === '/api/listings' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', async () => {
      try {
        const [code, text] = await createListing(JSON.parse(body));
        send(res, code, code < 300 ? { message: text } : { error: text });
      } catch (e) { console.error(e); send(res, 400, { error: 'Could not save. Please try again.' }); }
    });
    return;
  }
  const file = path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!file.startsWith(PUB)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log('Santhe running at http://localhost:' + PORT);
  Object.values(os.networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal)
    .forEach((n) => console.log('On your phone (same Wi-Fi) open: http://' + n.address + ':' + PORT));
});
