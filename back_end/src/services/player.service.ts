// src/services/player.service.ts
import { dbGet, dbRun, dbAll } from '../db/db-utils';

interface Player {
  id_user: number;
  alias_name: string;
  username: string;
  wins: number;
  losses: number;
}

// 1. Find a player/alias by its name
export const findPlayerByName = async (name: string): Promise<Player | undefined> => {
  const sql = 'SELECT * FROM users WHERE alias_name = ?';
  return await dbGet(sql, [name]);
};

// 2. Create a new guest alias
// 2. Create a new guest alias
export const createGuestPlayer = async (name: string): Promise<Player> => {
  // Create a user with the alias_name as both username and alias_name for guests
  // UPDATE: Must provide fullName and email to satisfy NOT NULL constraints
  const sql = 'INSERT INTO users (username, alias_name, fullName, email, wins, losses, status) VALUES (?, ?, ?, ?, 0, 0, "offline")';
  const timestamp = Date.now();
  const username = `guest_${name}_${timestamp}`;
  const email = `guest_${name}_${timestamp}@local.game`; // Generate unique dummy email
  const fullName = `Guest ${name}`;

  const { lastID } = await dbRun(sql, [username, name, fullName, email]);
  return { id_user: lastID, alias_name: name, username, wins: 0, losses: 0 };
};

// 3. The "Get or Create" logic
// This is what your game service will call
export const getOrCreatePlayer = async (aliasName: string): Promise<Player> => {
  const existingPlayer = await findPlayerByName(aliasName);

  if (existingPlayer) {
    return existingPlayer; // Found it
  }

  // It's a new alias, create a guest user for it
  const newPlayer = await createGuestPlayer(aliasName);
  return newPlayer;
};

// 4. New leaderboard logic
export const getLeaderboard = async () => {
  // Gets stats from the 'users' table
  const sql = 'SELECT id_user, username, alias_name, wins, losses FROM users ORDER BY wins DESC';
  return await dbAll(sql);
};