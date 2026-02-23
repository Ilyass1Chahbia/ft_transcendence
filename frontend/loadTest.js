import { io } from "socket.io-client";

const SERVER_URL = "ws://localhost:4000";
const TOTAL_CLIENTS = 500;

async function createClient(i) {
  const socket = io(SERVER_URL, {                                               
    path: "/socket.io",
    transports: ["websocket"],
    query: { username: `Bot_${i}` },
  });

  socket.on("connect", () => {
    console.log(`Client ${i} connected`);
    socket.emit("join_queue");
  });

  socket.on("match_found", (data) => {
    console.log(`Client ${i} match found:`, data.roomId);
  });

  socket.on("disconnect", (reason) => {
    console.log(`Client ${i} disconnected: ${reason}`);
  });

  socket.on("waiting", (msg) => {
    console.log(`Client ${i} waiting: ${msg}`);
  });
}

async function main() {
  for (let i = 1; i <= TOTAL_CLIENTS; i++) {
    createClient(i);
    await new Promise((r) => setTimeout(r, 10)); // small delay to avoid spikes
  }
}

main();
