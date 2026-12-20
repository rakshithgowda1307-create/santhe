// Santhe - Local Farmer Market. Zero-dependency Node.js server (Node 16+).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const DB = path.join(__dirname, 'data', 'db.json');
const PUB = path.join(__dirname, 'public');
const DISTRICTS = ['Mysuru','Mandya','Kolar','Belagavi','Dharwad','Hassan','Tumakuru','Chikkaballapur'];
const CATEGORIES = ['Vegetables','Fruits','Grains','Pulses','Spices'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };

function load() {
  if (!fs.existsSync(DB)) {
    const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'seed.json'), 'utf8'));
    fs.writeFileSync(DB, JSON.stringify({ users: [], listings: seed }, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB, 'utf8'));
}
const save = (d) => fs.writeFileSync(DB, JSON.stringify(d, null, 2));
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

function createListing(b) {
  const name = String(b.name || '').trim(), crop = String(b.crop || '').trim();
  const phone = String(b.phone || '').trim(), password = String(b.password || '');
  const price = Number(b.price), qty = Number(b.qty);
  if (!name || !crop) return [400, 'Enter your name and the crop.'];
  if (!/^[6-9]\d{9}$/.test(phone)) return [400, 'Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.'];
  if (password.length < 4) return [400, 'Password must have at least 4 characters.'];
  if (!(price > 0) || !(qty > 0)) return [400, 'Price and quantity must be more than zero.'];
  if (!DISTRICTS.includes(b.district) || !CATEGORIES.includes(b.category)) return [400, 'Choose a district and category from the list.'];

  const db = load();
  let user = db.users.find((u) => u.phone === phone), msg;
  if (user) {
    if (hash(password, user.salt) !== user.hash) return [401, 'Wrong password for this phone number.'];
    msg = 'Listing posted. Welcome back, ' + user.name + '.';
  } else {
    const salt = crypto.randomBytes(16).toString('hex');
    db.users.push({ phone, name, salt, hash: hash(password, salt) });
    msg = 'You are registered and your listing is posted.';
  }
  const id = db.listings.reduce((m, l) => Math.max(m, l.id), 0) + 1;
  db.listings.push({ id, crop, cat: b.category, farmer: name, phone, dist: b.district,
    price, qty, org: !!b.organic, trend: [price, price, price] });
  save(db);
  return [201, msg];
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/listings' && req.method === 'GET') return send(res, 200, load().listings);
  if (url.pathname === '/api/listings' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      try {
        const [code, text] = createListing(JSON.parse(body));
        send(res, code, code < 300 ? { message: text } : { error: text });
      } catch (e) { send(res, 400, { error: 'Invalid request.' }); }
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
}).listen(PORT, () => console.log('Santhe running at http://localhost:' + PORT));
