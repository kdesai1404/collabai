import { io } from "socket.io-client";

// One shared socket for the whole app, connected once after login and torn
// down on logout — board components join/leave "rooms" on top of this
// single connection rather than opening a new socket per board.
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

const socket = io(SOCKET_URL, {
  autoConnect: false,
  auth: {},
});

export function connectSocket(token) {
  socket.auth = { token };
  if (!socket.connected) socket.connect();
}

export function disconnectSocket() {
  socket.disconnect();
}

export default socket;
