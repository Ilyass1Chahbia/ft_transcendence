// back_end/src/game/middleware.ts
import { Socket } from 'socket.io';

import jsonwebtoken from 'jsonwebtoken'; // Use standard import

/**
 * Middleware to authenticate socket connections using JWT
 */
export const authenticateSocket = async (socket: Socket, next: (err?: Error) => void) => {
  try {
    // 1. Extract token from auth object or headers
    const token = socket.handshake.auth?.token || socket.handshake.headers.authorization?.split(' ')[1];

    if (!token) {
      console.error("❌ Pong Auth: No token provided");
      return next(new Error('Authentication required. Please login first.'));
    }

    // 2. Use the correct secret from your environment (matches docker-compose)
    const secret = process.env.JWT_SECRET || 'my_secret_key';

    // 3. Verify and cast the decoded payload
    const decoded = jsonwebtoken.verify(token, secret) as { id: number };

    // 4. Store user info on socket
    (socket as any).userId = decoded.id;
    console.log(`✅ Pong Socket authenticated for User ID: ${decoded.id}`);

    next();
  } catch (error: unknown) {
    // 5. Log the specific error for debugging
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error("❌ Pong JWT Verification Failed:", errorMessage);
    next(new Error('Invalid token. Please login again.'));
  }
};