import { dbGet, dbAll, dbRun } from '../db/db-utils';
import { connectDB } from '../db';
export async function createUserTable() {
  // This is now handled in db/index.ts schema
  console.log("🧱 Table 'users' is ready");
}

/* niama - Updated to support dynamic fields and new user schema with SECURITY FIXES */

// Allowed fields for creation
const ALLOWED_CREATE_FIELDS = ['username', 'fullName', 'email', 'password', 'alias_name', 'avatar', '2FA', 'status'];
const ALLOWED_UPDATE_FIELDS = ['username', 'fullName', 'email', 'alias_name', 'avatar', 'status', 'password', 'wins', 'losses'];


const SAFE_UPDATE_FIELDS = ['username', 'fullName', 'email', 'alias_name', 'avatar', 'status', 'password', '2FA'];



export async function createUserModel(data: Record<string, unknown>) {
  const db = await connectDB();
  const fields = Object.keys(data).join(", ");
  const placeholders = Object.keys(data).map(() => "?").join(", ");
  const values = Object.values(data);
  const result = await db.run(
    `INSERT INTO users (${fields}) VALUES (${placeholders})`,
    values
  );
  return { id_user: result.lastID, ...data };
}
/* niama */

export async function getAllUsersModel() {
  const users = await dbAll("SELECT * FROM users");
  return users;
}

/* niama - Updated to support dynamic field updates with SECURITY FIXES */
export async function updateUserModel(id: number, data: Record<string, unknown>) {
  // Filter data to only allowed fields
  console.log("Updating user ID:", id, "with data:", data);
  try {
    const safeData: Record<string, unknown> = {};
    for (const field of SAFE_UPDATE_FIELDS) {
      if (data[field] !== undefined) {
        safeData[field] = data[field];
      }
    }
    console.log("Safe data for update:", safeData);
    if (Object.keys(safeData).length === 0) {

      return;
    }

    const fields = Object.keys(safeData).map((key) => `${key} = ?`).join(", ");
    const values = Object.values(safeData);
    values.push(id);
    console.log("Final update query values:", values);

    const result = await dbRun(
      `UPDATE users SET ${fields} WHERE id_user = ?`,
      values
    );
    console
    return result;
  } catch (error) {
    throw error;
  }
}
/* niama */

export async function deleteUserModel(id: number) {
  await dbRun("DELETE FROM users WHERE id_user = ?", [id]);
}

/* niama - Added for authentication: get user by email */
export async function getUserByemail(email: string) {
  const user = await dbGet("SELECT * FROM users WHERE email = ?", [email]);
  return user;
}
/* niama */

/* niama - Added for password reset functionality */
export async function updatePasswordEmail(email: string, password: string) {
  const result = await dbRun("UPDATE users SET password = ? WHERE email = ?", [password, email]);
  return result;
}
/* niama */

/* niama - Added for authentication: get user by ID */
export async function getUserById(id: number) {
  const user = await dbGet("SELECT * FROM users WHERE id_user = ?", [id]);
  return user;
}
/* niama */

/* niama - Added to get friends list */
export async function getFriendsByUserId(id: number) {
  // Assuming 'ACCEPTED' is the status for active friendships
  // We want to find friends where the current user is either user_id or friend_id

  const query = `
    SELECT u.* 
    FROM users u
    JOIN friends f ON (u.id_user = f.friend_id OR u.id_user = f.user_id)
    WHERE (f.user_id = ? OR f.friend_id = ?)
      AND f.status = 'ACCEPTED'
      AND u.id_user != ?
  `;

  const friends = await dbAll(query, [id, id, id]);
  return friends;
}
/* niama */

/* Smart Alias System */
export async function getUserByAlias(alias: string) {
  console.log(`🔎 [DEBUG DB] Searching for alias: '${alias}'`); // <--- ADD THIS
  const user = await dbGet(
    "SELECT id_user, username, alias_name FROM users WHERE LOWER(alias_name) = LOWER(?)",
    [alias]
  );
  console.log(`🔎 [DEBUG DB] Found user:`, user); // <--- ADD THIS
  return user;
}

export async function getTournamentAlias(userId: number) {
  const user = await dbGet(
    "SELECT alias_name FROM users WHERE id_user = ?",
    [userId]
  );
  return user?.alias_name || null;
}

export async function setTournamentAlias(userId: number, alias: string) {
  // Check if alias is already taken by another user
  const existing = await dbGet(
    "SELECT id_user FROM users WHERE LOWER(alias_name) = LOWER(?) AND id_user != ?",
    [alias, userId]
  );
  if (existing) {
    return { success: false, error: 'alias_taken' };
  }

  await dbRun("UPDATE users SET alias_name = ? WHERE id_user = ?", [alias, userId]);
  return { success: true };
}

