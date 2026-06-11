# TradingVerse — Real-Time Multiplayer Server

One person runs the server. Everyone else opens `tradingverse.html`, clicks **MULTIPLAYER**, and pastes the server address. Same city, same live tape, everyone visible.

The server owns the world: the clock (a full trading day ≈ 7 real minutes, a quarter ≈ 35), the market tape, earnings, the roster, firms, chat, and the leaderboard. Your book, analysts, and capital-raising stay on your machine — the server keeps the tape honest so the leaderboard means something.

## Option A — your own computer (fastest, free, great for friends tonight)
1. Install Node.js (nodejs.org).
2. In this folder: `npm install ws` then `node server-node.js`
3. You'll see: `TradingVerse world is live on port 8787`.
4. Friends on your network: open `tradingverse.html`, MULTIPLAYER, enter `ws://YOUR-LAN-IP:8787/ws`.
   (Find your LAN IP with `ipconfig` / `ifconfig`. For friends outside your network, use Option B or C.)
   Bonus: the server also serves the game itself at `http://YOUR-LAN-IP:8787` if you drop `tradingverse.html` into this folder.

## Option B — Railway / Fly / Render (persistent city, ~free)
1. Push this `server/` folder to a GitHub repo (include `package.json` below).
2. On railway.app: New Project → Deploy from GitHub → it autodetects Node. Start command: `node server-node.js`.
3. Railway gives you a URL like `tradingverse-production.up.railway.app`. Players connect to `wss://tradingverse-production.up.railway.app/ws`.

`package.json`:
```
{ "name":"tradingverse-server", "main":"server-node.js",
  "scripts":{"start":"node server-node.js"},
  "dependencies":{"ws":"^8.17.0"} }
```

## Option C — PartyKit (Cloudflare, free hobby tier)
1. `npm create partykit@latest tradingverse-rt` → choose JavaScript.
2. Copy `room-core.js` and `party-index.js` into the project's `party/` folder; rename `party-index.js` → `index.js`; set `"main": "party/index.js"` in `partykit.json`.
3. `npx partykit deploy` (it walks you through a free login).
4. Players connect to `wss://tradingverse-rt.<your-username>.partykit.dev/party/main`.

## Honest trust model
Prices and the clock are server-authoritative — nobody can fake the tape. Net worth is self-reported by each client (like a scout's honor leaderboard among friends). Good for your crew; not built to survive strangers who edit JavaScript.
