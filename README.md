# Shadow Realm — Deployment Guide

## Step 1 — Deploy server to Railway (free, always on)

1. Go to https://github.com and create a free account
2. Create a new repository called `shadow-realm`
3. Upload these files to it:
   - server.js
   - index.html
   - package.json
   - All .png and .jpg files

4. Go to https://railway.app and sign in with GitHub
5. Click "New Project" → "Deploy from GitHub repo" → select `shadow-realm`
6. Railway auto-detects Node.js and runs `npm start`
7. Click your deployment → "Settings" → copy the PUBLIC URL
   (looks like: https://shadow-realm-production-xxxx.railway.app)

Your server is now live 24/7 — anyone can access the game at that URL!

## Step 2 — Build the Desktop App

1. Open `electron.js` and replace:
   const SERVER_URL = 'https://YOUR-APP.railway.app';
   with your actual Railway URL.

2. Rename `package-electron.json` to `package.json`

3. Run:
   npm install
   npm run build

4. Find your .exe files in the `dist/` folder.

## Step 3 — Share

- Send the `.exe` to your friends
- They just double-click it — no setup needed
- The chat is always on since it's hosted on Railway
- You can also just share the Railway URL directly for browser access
