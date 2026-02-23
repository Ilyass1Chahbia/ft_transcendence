// src/services/user.service.ts
import { dbGet, dbAll, dbRun } from '../db/db-utils';
import bcrypt from 'bcryptjs';

export const validateEmail = (email: string): boolean => {
  const emailExpression = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailExpression.test(email);
};

// --- FOR YOUR TEAMMATE'S CONTROLLER ---
export const createUser = async (data: { name: string; email: string }) => {
  // Create a user with default values for wins and losses
  // Using username field from niama's schema
  if (!data.name || !data.email) {
    throw new Error('Name and email are required');
  }
  if (!validateEmail(data.email)) {
    throw new Error('Invalid email format');
  }

  const sql = 'INSERT INTO users (username, fullName, email, wins, losses) VALUES (?, ?, ?, 0, 0)';
  const { lastID } = await dbRun(sql, [data.name, data.name, data.email]);
  return { id_user: lastID, username: data.name };
};

export const getUserById = async (id: number) => {
  const sql = 'SELECT id_user, username, fullName, alias_name, avatar, email, status, wins, losses, date, createdAt FROM users WHERE id_user = ?';
  const user = await dbGet(sql, [id]);
  return user;
};

// This just gets all *registered* users, not the leaderboard.
export const getAllUsers = async () => {
  const sql = 'SELECT id_user, username, fullName, alias_name, email, avatar, status, wins, losses FROM users';
  const users = await dbAll(sql);
  return users;
};

export const updateUser = async (id: number, data: { name: string; email: string }) => {
  if (!data.name && !data.email) {
    throw new Error('At least one field is required to update');
  }
  if (data.email && !validateEmail(data.email)) {
    throw new Error('Invalid email format');
  }

  const sql = 'UPDATE users SET username = ?, fullName = ?, email = ? WHERE id_user = ?';
  await dbRun(sql, [data.name, data.name, data.email, id]);
  return await getUserById(id);
};

export const deleteUser = async (id: number) => {
  const sql = 'DELETE FROM users WHERE id_user = ?';
  await dbRun(sql, [id]);
  return { message: 'User deleted' };
};

// --- Added for Profile Page ---
import { getFriendsByUserId } from '../models/user';

export const getUserFriends = async (id: number) => {
  return await getFriendsByUserId(id);
};

// --- Smart Alias System ---
import { getUserByAlias } from '../models/user';

export const getUserByTournamentAlias = async (alias: string) => {
  return await getUserByAlias(alias);
};