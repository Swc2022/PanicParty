const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

const PORT = process.env.PORT || 3000;

// Health check for Render.com
app.get('/', (req, res) => res.send('Party Panic Server Running 🎉'));

// ============================================================
// ROOM MANAGEMENT
// ============================================================
const rooms = {}; // roomCode -> room object

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms[code]);
  return code;
}

function createRoom(hostId, hostName) {
  const code = makeRoomCode();
  rooms[code] = {
    code,
    hostId,
    players: {},
    state: 'lobby',      // lobby | transition | playing | results | scoreboard
    currentGame: 0,
    scores: {},          // socketId -> total score
    gameScores: {},      // socketId -> [per-game scores]
    readyCount: 0,
    gameData: {},        // ephemeral per-game data
  };
  return rooms[code];
}

function getRoom(code) { return rooms[code]; }

function removePlayer(socketId) {
  for (const code of Object.keys(rooms)) {
    const room = rooms[code];
    if (room.players[socketId]) {
      const name = room.players[socketId].name;
      delete room.players[socketId];
      delete room.scores[socketId];

      // If host left, assign new host
      if (room.hostId === socketId) {
        const remaining = Object.keys(room.players);
        if (remaining.length > 0) {
          room.hostId = remaining[0];
          room.players[remaining[0]].isHost = true;
          io.to(code).emit('new_host', remaining[0]);
        }
      }

      if (Object.keys(room.players).length === 0) {
        delete rooms[code];
      } else {
        io.to(code).emit('player_left', { socketId, name, players: getPlayerList(room) });
      }
      break;
    }
  }
}

function getPlayerList(room) {
  return Object.values(room.players).map(p => ({
    id: p.id,
    name: p.name,
    isHost: p.id === room.hostId,
    score: room.scores[p.id] || 0,
    avatar: p.avatar,
  }));
}

// ============================================================
// GAME DEFINITIONS
// ============================================================
const GAMES = [
  { id: 'mole',   name: 'WHACK-A-MOLE!',  desc: 'Whack the moles, avoid the bombs!', duration: 15 },
  { id: 'simon',  name: 'MEMORY MATCH!',  desc: 'Repeat the color sequence!',        duration: 30 },
  { id: 'catch',  name: 'STAR CATCHER!',  desc: 'Move to catch falling stars!',       duration: 15 },
  { id: 'typing', name: 'TYPE ATTACK!',   desc: 'Type the words as fast as you can!', duration: 15 },
  { id: 'dodge',  name: 'DODGE BALL!',    desc: 'Survive the incoming balls!',         duration: 15 },
];

function startTransition(room) {
  if (room.currentGame >= GAMES.length) {
    endGame(room);
    return;
  }

  room.state = 'transition';
  room.readyCount = 0;

  const game = GAMES[room.currentGame];
  io.to(room.code).emit('game_transition', {
    gameIndex: room.currentGame,
    total: GAMES.length,
    game,
  });

  // Auto-start after 4 seconds
  setTimeout(() => {
    if (rooms[room.code] && room.state === 'transition') {
      startCurrentGame(room);
    }
  }, 4000);
}

function startCurrentGame(room) {
  room.state = 'playing';
  room.gameData = {};

  const game = GAMES[room.currentGame];

  // Pre-generate server-side data for games that need sync
  let serverData = {};
  if (game.id === 'simon') {
    // Generate same sequence for all players
    serverData.sequence = Array.from({ length: 20 }, () => Math.floor(Math.random() * 4));
  }
  if (game.id === 'typing') {
    const WORDS = ['PARTY','CHAOS','MAGIC','QUICK','BLAZE','STORM','FEVER','HYPER','FLASH','ULTRA','COMBO','PRIZE'];
    serverData.words = Array.from({ length: 30 }, () => WORDS[Math.floor(Math.random() * WORDS.length)]);
  }

  room.gameData = serverData;

  io.to(room.code).emit('game_start', {
    game,
    serverData,
    duration: game.duration,
  });

  // End game after duration
  room.gameTimer = setTimeout(() => {
    if (rooms[room.code] && room.state === 'playing') {
      endCurrentGame(room);
    }
  }, game.duration * 1000 + 500); // small buffer
}

function endCurrentGame(room) {
  clearTimeout(room.gameTimer);
  room.state = 'results';

  const game = GAMES[room.currentGame];
  const results = getPlayerList(room).sort((a, b) => b.score - a.score);

  io.to(room.code).emit('game_end', {
    game,
    results,
    gameScores: room.gameScores,
  });

  room.currentGame++;

  // Move to next game after showing results
  setTimeout(() => {
    if (rooms[room.code]) {
      startTransition(room);
    }
  }, 4000);
}

function endGame(room) {
  room.state = 'scoreboard';
  const finalResults = getPlayerList(room).sort((a, b) => b.score - a.score);
  io.to(room.code).emit('game_over', {
    results: finalResults,
    gameScores: room.gameScores,
    games: GAMES,
  });
}

// ============================================================
// SOCKET EVENTS
// ============================================================
io.on('connection', (socket) => {
  console.log(`[+] Connected: ${socket.id}`);

  // --- Create Room ---
  socket.on('create_room', ({ name, avatar }) => {
    const room = createRoom(socket.id, name);
    room.players[socket.id] = { id: socket.id, name, avatar, isHost: true };
    room.scores[socket.id] = 0;
    room.gameScores[socket.id] = [];
    socket.join(room.code);
    socket.emit('room_created', {
      code: room.code,
      players: getPlayerList(room),
    });
    console.log(`[Room] ${room.code} created by ${name}`);
  });

  // --- Join Room ---
  socket.on('join_room', ({ code, name, avatar }) => {
    const room = getRoom(code.toUpperCase());
    if (!room) return socket.emit('error', 'Room not found!');
    if (room.state !== 'lobby') return socket.emit('error', 'Game already in progress!');
    if (Object.keys(room.players).length >= 8) return socket.emit('error', 'Room is full! (max 8)');

    room.players[socket.id] = { id: socket.id, name, avatar, isHost: false };
    room.scores[socket.id] = 0;
    room.gameScores[socket.id] = [];
    socket.join(code.toUpperCase());

    socket.emit('room_joined', {
      code: room.code,
      players: getPlayerList(room),
      hostId: room.hostId,
    });

    io.to(room.code).emit('player_joined', {
      players: getPlayerList(room),
    });

    console.log(`[Room] ${name} joined ${room.code}`);
  });

  // --- Start Game (host only) ---
  socket.on('start_game', ({ code }) => {
    const room = getRoom(code);
    if (!room || room.hostId !== socket.id) return;
    if (Object.keys(room.players).length < 1) return socket.emit('error', 'Need at least 1 player!');
    if (room.state !== 'lobby') return;

    room.currentGame = 0;
    // Reset scores
    for (const id of Object.keys(room.scores)) {
      room.scores[id] = 0;
      room.gameScores[id] = [];
    }

    startTransition(room);
  });

  // --- Score Update (client reports its own score) ---
  socket.on('score_update', ({ code, points, gameId }) => {
    const room = getRoom(code);
    if (!room || room.state !== 'playing') return;

    room.scores[socket.id] = (room.scores[socket.id] || 0) + points;

    // Track per-game score
    if (!room.gameScores[socket.id]) room.gameScores[socket.id] = [];
    const gameIdx = room.currentGame;
    if (!room.gameScores[socket.id][gameIdx]) room.gameScores[socket.id][gameIdx] = 0;
    room.gameScores[socket.id][gameIdx] += points;

    // Broadcast live leaderboard to everyone
    io.to(code).emit('leaderboard_update', {
      players: getPlayerList(room),
    });
  });

  // --- Simon: player completed a round ---
  socket.on('simon_round_complete', ({ code, roundScore }) => {
    const room = getRoom(code);
    if (!room) return;
    room.scores[socket.id] = (room.scores[socket.id] || 0) + roundScore;
    if (!room.gameScores[socket.id]) room.gameScores[socket.id] = [];
    const gameIdx = room.currentGame;
    if (!room.gameScores[socket.id][gameIdx]) room.gameScores[socket.id][gameIdx] = 0;
    room.gameScores[socket.id][gameIdx] += roundScore;
    io.to(code).emit('leaderboard_update', { players: getPlayerList(room) });
  });

  // --- Chat / Emoji reaction ---
  socket.on('emoji_react', ({ code, emoji }) => {
    const room = getRoom(code);
    if (!room) return;
    const player = room.players[socket.id];
    if (!player) return;
    io.to(code).emit('emoji_react', { name: player.name, emoji });
  });

  // --- Disconnect ---
  socket.on('disconnect', () => {
    console.log(`[-] Disconnected: ${socket.id}`);
    removePlayer(socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`🎉 Party Panic Server running on port ${PORT}`);
});
