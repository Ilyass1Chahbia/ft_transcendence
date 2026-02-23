// src/socket.ts
import { Server } from 'socket.io';
import { FastifyInstance } from 'fastify';
import { setupPongNamespace } from './game/socket';
import { setupTicTacToeNamespace } from './tictactoe/socket';
import { setupChatNamespace } from './chat/socket';


/**
 * Unified WebSocket server setup for all games
 * Uses namespaces to separate different game types:
 * - /pong for Pong game
 * - /tictactoe for Tic Tac Toe game
 */
export function setupUnifiedSocket(fastify: FastifyInstance) {
  // Create a single Socket.IO server
  const io = new Server(fastify.server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    },
    path: "/socket.io",
    // Connection timeout settings
    pingTimeout: 10000,        // 10 seconds - how long to wait for pong response
    pingInterval: 5000,        // 5 seconds - how often to send ping
    connectTimeout: 45000,     // 45 seconds - connection handshake timeout
    transports: ['websocket', 'polling'],
    allowUpgrades: true,
  });

  console.log('🔌 Unified WebSocket server initialized');
  setIO(io);

  // Setup namespaces for each game
  const pongNamespace = io.of('/pong');
  const tictactoeNamespace = io.of('/tictactoe');
  const chatNamespace = io.of('/chat');
  console.log('🎮 Setting up Pong namespace at /pong');
  setupPongNamespace(pongNamespace);

  console.log('❌⭕ Setting up TicTacToe namespace at /tictactoe');
  setupTicTacToeNamespace(tictactoeNamespace);

  console.log('💬 Setting up Chat namespace at /chat');
  setupChatNamespace(chatNamespace);

  console.log('✅ All game namespaces ready');

  return io;
}

let io: Server;

export const setIO = (server: Server) => {
  io = server;
};

export const getIO = () => {
  if (!io) {
    throw new Error("Socket.io not initialized!");
  }
  return io;
};
