# 🎉 Party Panic — Multiplayer Setup Guide

## Project Structure
```
party-panic-mp/
├── main.js              ← Electron entry point
├── package.json         ← Electron app config
├── client/
│   └── index.html       ← The game (all players load this)
└── server/
    ├── server.js        ← Socket.io backend
    └── package.json     ← Server dependencies
```

---

## STEP 1 — Deploy the Server to Render.com (FREE, ~10 mins)

1. **Create a free account** at https://render.com

2. **Push your server folder to GitHub:**
   - Create a new GitHub repo
   - Upload the contents of the `server/` folder to it
   - (Just drag & drop on github.com — no command line needed!)

3. **Create a new Web Service on Render:**
   - Click **"New" → "Web Service"**
   - Connect your GitHub repo
   - Set these fields:
     - **Name:** party-panic-server
     - **Runtime:** Node
     - **Build Command:** `npm install`
     - **Start Command:** `npm start`
   - Click **"Create Web Service"**

4. **Wait ~2 minutes** for it to deploy. You'll get a URL like:
   ```
   https://party-panic-server.onrender.com
   ```
   ✅ Copy this URL — you'll need it in the next step!

---

## STEP 2 — Set Your Server URL in the Game

Open `client/index.html` and find this line near the top of the `<script>` section:

```js
const SERVER_URL = 'http://localhost:3000'; // ← replace with your Render URL
```

Change it to your Render URL:
```js
const SERVER_URL = 'https://party-panic-server.onrender.com';
```

Save the file.

---

## STEP 3 — Build the .exe (Windows)

Make sure you have **Node.js** installed (https://nodejs.org — download the LTS version).

Open a terminal/command prompt in the `party-panic-mp/` folder and run:

```bash
npm install
npm run build-win
```

This will create a `dist/PartyPanic-win32-x64/` folder.
Inside it, **`PartyPanic.exe`** is your game! 🎮

Share this entire folder (zipped) with your friends — they all need the exe.

---

## HOW TO PLAY

1. **One person clicks "HOST"** → enters their name → gets a 4-letter room code
2. **Up to 7 others click "JOIN"** → enter the same room code
3. **Host clicks "START GAME"** when everyone is in
4. **5 minigames play in sequence** — scores are tracked live!
5. **Final leaderboard** shows who won 🏆

---

## MINIGAMES

| # | Game | How to Play |
|---|------|-------------|
| 1 | Whack-A-Mole | Click moles (+100), avoid bombs (-50) |
| 2 | Memory Match | Repeat the Simon Says color sequence |
| 3 | Star Catcher | Move mouse to catch falling stars |
| 4 | Type Attack | Type the displayed word as fast as you can |
| 5 | Dodge Ball | Move mouse to dodge incoming balls |

---

## TIPS

- **Render free tier "sleeps"** after 15 mins of inactivity — first connection may take 30 seconds to wake up. Just wait!
- To upgrade (no sleep): Render's $7/month plan keeps it always-on
- Test locally first: run `node server/server.js` and keep `SERVER_URL = 'http://localhost:3000'`

---

## TROUBLESHOOTING

| Problem | Fix |
|---------|-----|
| "Room not found" | Make sure all players use same URL in client/index.html |
| Can't connect | Check your Render deployment logs for errors |
| Build fails | Make sure Node.js is installed and you're in the right folder |
| Slow first connect | Render free tier is waking up — wait 30 seconds and retry |
