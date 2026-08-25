// Real-time layer for the kanban board. Design choice: sockets do NOT
// carry mutations themselves — every create/edit/move/delete still goes
// through the same REST routes as Phase 2 (already validated and
// membership-checked). After a REST mutation succeeds, the route handler
// calls `broadcastToBoard` here to push the result to everyone else
// looking at that board. This avoids re-implementing validation/access
// logic a second time in the socket layer, and means REST and realtime
// clients can never disagree about what a valid mutation looks like.
//
// Phase 3.5 change: presence/rooms now need to work across genuinely
// different logged-in users (not just two tabs of one account), and a
// user removed from a board mid-session needs to be kicked out of the
// live view immediately — see kickFromBoard.
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const { isBoardMember } = require("../utils/ownership");

// boardId -> Map(socketId -> { socketId, userId, name })
// In-memory and single-process — fine for this app's scale. A deployment
// running more than one server instance would need this shared (e.g. via
// the Socket.IO Redis adapter) so presence and rooms are consistent
// across instances; not needed for a single-instance portfolio deploy.
const boardPresence = new Map();

function roomName(boardId) {
  return `board:${boardId}`;
}

function getPresenceList(boardId) {
  const room = boardPresence.get(boardId);
  return room ? Array.from(room.values()) : [];
}

function initSockets(httpServer, allowedOrigins) {
  const io = new Server(httpServer, {
    cors: { origin: allowedOrigins, credentials: true },
  });

  // Same JWT the REST API uses, verified once at connect time instead of
  // per-message — a socket connection stays open, so there's no "per
  // request" moment to re-check it against. Each logged-in user (any
  // account) gets their own socket.user identity here, which is what
  // makes presence/live-sync work across different people rather than
  // just different tabs of the same account.
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("No token provided"));
    try {
      socket.user = jwt.verify(token, process.env.JWT_SECRET); // { userId, email }
      next();
    } catch {
      next(new Error("Invalid or expired token"));
    }
  });

  io.on("connection", (socket) => {
    let currentBoardId = null;

    function leaveCurrentBoard() {
      if (currentBoardId === null) return;
      const room = boardPresence.get(currentBoardId);
      if (room) {
        room.delete(socket.id);
        if (room.size === 0) boardPresence.delete(currentBoardId);
      }
      socket.leave(roomName(currentBoardId));
      socket.to(roomName(currentBoardId)).emit("presence:leave", { socketId: socket.id });
      currentBoardId = null;
    }

    // A client asks to view a board. We re-verify membership here (don't
    // trust that "the frontend wouldn't ask for a board it can't see") —
    // same rule REST routes follow. Any member (owner or invited teammate)
    // can join; this is what makes live sync/presence work for a real
    // second account, not just a second tab.
    socket.on("join-board", async ({ boardId, name } = {}, ack) => {
      try {
        const canAccess = await isBoardMember(boardId, socket.user.userId);
        if (!canAccess) {
          if (typeof ack === "function") ack({ error: "Board not found" });
          return;
        }

        if (currentBoardId !== null) leaveCurrentBoard();

        // Snapshot who's already here BEFORE adding self, so the ack
        // doesn't include the joining client's own entry.
        const existingPresence = getPresenceList(boardId);

        currentBoardId = boardId;
        socket.join(roomName(boardId));

        const selfInfo = { socketId: socket.id, userId: socket.user.userId, name: name || socket.user.email };
        if (!boardPresence.has(boardId)) boardPresence.set(boardId, new Map());
        boardPresence.get(boardId).set(socket.id, selfInfo);

        if (typeof ack === "function") ack({ presence: existingPresence });
        socket.to(roomName(boardId)).emit("presence:join", selfInfo);
      } catch (err) {
        console.error("join-board error:", err.message);
        if (typeof ack === "function") ack({ error: "Something went wrong" });
      }
    });

    socket.on("leave-board", leaveCurrentBoard);
    socket.on("disconnect", leaveCurrentBoard);
  });

  return io;
}

// Push a mutation result to every client viewing this board. `excludeSocketId`
// is normally the id of the client that made the REST request that triggered
// this — they already have the result from the HTTP response, so re-sending
// it over the socket would just be a redundant, possibly-out-of-order echo.
function broadcastToBoard(io, boardId, event, payload, excludeSocketId) {
  const target = io.to(roomName(boardId));
  if (excludeSocketId) {
    target.except(excludeSocketId).emit(event, payload);
  } else {
    target.emit(event, payload);
  }
}

// Force out anyone currently viewing this board under the given userId —
// used when a member is removed (or leaves) so they don't just sit on a
// board view that silently starts 404ing on every next request. Emits a
// dedicated event the frontend listens for to redirect away immediately,
// then actually drops them from the socket.io room so no further
// broadcasts reach them.
function kickFromBoard(io, boardId, userId) {
  const room = boardPresence.get(boardId);
  if (!room) return;

  for (const [socketId, info] of room.entries()) {
    if (info.userId !== userId) continue;

    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit("board:removed", { boardId });
      socket.leave(roomName(boardId));
    }
    room.delete(socketId);
    io.to(roomName(boardId)).emit("presence:leave", { socketId });
  }
  if (room.size === 0) boardPresence.delete(boardId);
}

module.exports = { initSockets, broadcastToBoard, kickFromBoard };
