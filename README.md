# Santhe - Local Farmer Market Information System

## Run in VS Code
1. Install Node.js 16 or newer from https://nodejs.org
2. In VS Code: File > Open Folder > select this `santhe` folder
3. Open the terminal (Ctrl + `) and run:  `npm start`
4. Open https://santhe.onrender.com/ in your browser

No `npm install` is needed: the server uses only built-in Node modules.

## Structure
- `server.js`   REST API + static file server
- `public/index.html`   front end (search, filters, contact, farmer form)
- `data/seed.json`   sample listings; `data/db.json` is created on first run
- Delete `data/db.json` to reset to the sample data.

## API
- `GET  /api/listings`   all listings
- `POST /api/listings`   body: name, phone, password, district, crop, category, price, qty, organic.
  A new phone number registers the farmer; an existing one must give the same password.

## Next steps
Replace db.json with MySQL/PostgreSQL, add edit/delete listing, admin approval, Kannada UI, SMS alerts.
