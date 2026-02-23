import { db } from "../db";

// Returns user ID or null if not found/invalid
const getUserID = (username: string): Promise<number | null> => {
  return new Promise((resolve, reject) => {
    db.get("SELECT id_user FROM users WHERE username = ?", [username], (err, row: any) => {
      if (err)
        return reject(err);
      if (row)
        return resolve(row.id_user);
      return resolve(null);
    });
  });
};

const getSortedIds = (id1: number, id2: number) => {
  if (id1 < id2) 
    return { u1: id1, u2: id2 };
  else 
    return { u1: id2, u2: id1 };
};

// Helper: Get or Create a Conversation ID (conv_id)
const getConvID = (id1: number, id2: number): Promise<number> => {
  return new Promise((resolve, reject) => {
    const { u1, u2 } = getSortedIds(id1, id2);

    // 1. Check if chat exists (No need for OR because we sorted them!)
    db.get(
      `SELECT conv_id FROM chat WHERE user1 = ? AND user2 = ?`,
      [u1, u2],
      (err, row: any) => {
        if (err) return reject(err);
        if (row) return resolve(row.conv_id);

        // 2. No chat? Create one.
        db.run(
          "INSERT INTO chat (user1, user2) VALUES (?, ?)",
          [u1, u2],
          function (err) {
            if (err) return reject(err);
            resolve(this.lastID);
          }
        );
      }
    );
  });
};

export const ChatService = {
  // Check if a user exists in the database
  userExists: async (username: string): Promise<boolean> => {
    const userId = await getUserID(username);
    if (userId === null) return false;
    return true;
  },

  // 1. SAVE MESSAGE
  saveMessage: async (senderName: string, receiverName: string, text: string, type: string = 'text') => {
    try {
      const senderId = await getUserID(senderName);
      const receiverId = await getUserID(receiverName);

      // Check if users exist
      if (senderId === null || receiverId === null) return { error: 'User not found' };
      // Get the Room ID
      const convId = await getConvID(senderId, receiverId);

      return new Promise((resolve, reject) => {
        // Updated: Removed 'receiver_id', Renamed 'message' to 'content'
        db.run(
          `INSERT INTO message (conv_id, sender_id, content, type) VALUES (?, ?, ?, ?)`,
          [convId, senderId, text, type],
          function (err) {
            if (err) reject(err);
            else resolve(this.lastID);
          }
        );
      });
    } catch (err) {
      throw err;
    }
  },

  // 2. LOAD HISTORY
  getHistory: async (user1: string, user2: string) => {
    try {
      const u1Id = await getUserID(user1);
      const u2Id = await getUserID(user2);

      // Check if users exist
      if (u1Id === null || u2Id === null) {
        return []; // Return empty history for invalid users
      }

      // Get the conversation container first
      const convId = await getConvID(u1Id, u2Id);

      // We need to JOIN with users table to get the SENDER NAME back for the frontend
      // Updated: Query by conv_id, match new column names
      const sql = `
        SELECT 
          m.content as text, 
          m.type,
          u.username as sender, 
          m.created_date
        FROM message m
        JOIN users u ON m.sender_id = u.id_user
        WHERE m.conv_id = ?
        ORDER BY m.created_date ASC
      `;

      return new Promise((resolve, reject) => {
        db.all(sql, [convId], (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      });
    } catch (err) {
      return [];
    }
  },

  // 3. BLOCK USER (Action)
  blockUser: async (blockerName: string, blockedName: string) => {
    try {
      const blockerId = await getUserID(blockerName);
      const blockedId = await getUserID(blockedName);

      // Check if users exist
      if (blockerId === null || blockedId === null) {
        return { error: 'User not found' };
      }

      return new Promise((resolve, reject) => {
        // "INSERT OR IGNORE" prevents crashing if you click block twice
        db.run(
          `INSERT OR IGNORE INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)`,
          [blockerId, blockedId],
          function (err) {
            if (err)
              reject(err);
            else
              resolve(true);
          }
        );
      });
    } catch (err) {
    }
  },

  // 4. CHECK PERMISSION (The Guard Dog)
  isUserBlocked: async (senderName: string, receiverName: string) => {
    const senderId = await getUserID(senderName);
    const receiverId = await getUserID(receiverName);

    // If either user doesn't exist, treat as not blocked
    if (senderId === null || receiverId === null) {
      return false;
    }

    return new Promise<boolean>((resolve, reject) => {
      // Logic: Did the Receiver block the Sender?
      db.get(
        `SELECT block_id FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`,
        [receiverId, senderId],
        (err, row) => {
          if (err) reject(err);
          // If row exists, it means they ARE blocked. Return true.
          else resolve(!!row);
        }
      );
    });
  },
  // set status online/offline
  setUserStatus: async (username: string, status: string) => {
    return new Promise((resolve, reject) => {
      db.run(
        "UPDATE users SET status = ? WHERE username = ?",
        [status, username],
        (err) => {
          if (err) reject(err);
          else resolve(true);
        }
      );
    });
  },
  getRelationship: async (me: string, other: string) => {
    // Implementation for getting relationship status between user1 and user2
    const myId = await getUserID(me);
    const theirId = await getUserID(other);

    // If either user doesn't exist, return no relationship
    if (myId === null || theirId === null) {
      return { iBlockedThem: false, theyBlockedMe: false };
    }

    return new Promise<{ iBlockedThem: boolean, theyBlockedMe: boolean }>((resolve, reject) => {
      // Logic: Look for ANY block row between these two people
      db.all(
        `SELECT blocker_id FROM blocked_users 
         WHERE (blocker_id = ? AND blocked_id = ?) 
            OR (blocker_id = ? AND blocked_id = ?)`,
        [myId, theirId, theirId, myId],
        (err, rows: any[]) => {
          if (err) return reject(err);

          let iBlockedThem = false;
          let theyBlockedMe = false;

          rows.forEach(row => {
            if (row.blocker_id === myId) iBlockedThem = true;    // I am the blocker
            if (row.blocker_id === theirId) theyBlockedMe = true; // They are the blocker
          });

          resolve({ iBlockedThem, theyBlockedMe });
        }
      );
    });
  },
  // UNBLOCK USER (You will need this too)
  unblockUser: async (blockerName: string, blockedName: string) => {
    const blockerId = await getUserID(blockerName);
    const blockedId = await getUserID(blockedName);

    // If either user doesn't exist, just return true (nothing to unblock)
    if (blockerId === null || blockedId === null) {
      return true;
    }

    return new Promise((resolve, reject) => {
      db.run("DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?",
        [blockerId, blockedId], (err) => err ? reject(err) : resolve(true)
      );
    });
  },
  getUserStatus: async (username: string): Promise<"online" | "offline"> => {
    return new Promise((resolve, reject) => {
      // Logic: Find the user and return their status column
      db.get(
        "SELECT status FROM users WHERE username = ?",
        [username],
        (err, row: any) => {
          if (err) {
            reject(err);
          } else if (row) {
            // Return the status from DB (or default to offline)
            resolve(row.status || 'offline');
          } else {
            // User doesn't exist? Treat as offline
            resolve('offline');
          }
        }
      );
    });
  },
  // Get list of usernames that are currently marked as 'online'
  getonlineUsers: async (): Promise<string[]> => {
    return new Promise((resolve, reject) => {
      db.all(
        "SELECT username FROM users WHERE status = 'online'",
        [],
        (err, rows: any[]) => {
          if (err) return reject(err);
          const users = (rows || []).map(r => r.username as string);
          resolve(users);
        }
      );
    });
  },
  // Call this when the user CLICKS on a chat in the sidebar
  markMessagesAsRead: async (me: string, other: string) => {
    const myId = await getUserID(me);
    const otherId = await getUserID(other);

    if (!myId || !otherId) return;

    const convId = await getConvID(myId, otherId);

    return new Promise((resolve, reject) => {
      // SQL: "Find all messages in this chat sent by the OTHER person
      //       that are still 'unread' (0), and set them to 'read' (1)."
      db.run(
        `UPDATE message 
       SET is_seen = 1 
       WHERE conv_id = ? 
       AND sender_id = ?  -- Only mark THEIR messages as read (not mine)
       AND is_seen = 0`,
        [convId, otherId],
        function (err) {
          if (err) reject(err);
          else resolve(true);
        }
      );
    });
  },

  getUnreadCount: async (me: string, other: string): Promise<number> => {
    const myId = await getUserID(me);
    const otherId = await getUserID(other);

    if (!myId || !otherId) return 0;

    const convId = await getConvID(myId, otherId);

    return new Promise((resolve, reject) => {
      // SQL: "Count how many rows have is_seen = 0"
      db.get(
        `SELECT COUNT(*) as count FROM message 
       WHERE conv_id = ? 
       AND sender_id = ? -- Count messages sent by THEM
       AND is_seen = 0`,
        [convId, otherId],
        (err, row: any) => {
          if (err) reject(err);
          else resolve(row ? row.count : 0);
        }
      );
    });
  },

  // Get the timestamp of the last message for each friend (for sorting)
  getLastMessageTime: async (me: string, other: string): Promise<number> => {
    const myId = await getUserID(me);
    const otherId = await getUserID(other);

    if (!myId || !otherId) return 0;

    const convId = await getConvID(myId, otherId);

    return new Promise((resolve, reject) => {
      // Get the most recent message timestamp in this conversation
      db.get(
        `SELECT MAX(created_date) as lastTime FROM message WHERE conv_id = ?`,
        [convId],
        (err, row: any) => {
          if (err) reject(err);
          else {
            // Convert to timestamp (milliseconds) or 0 if no messages
            const lastTime = row?.lastTime ? new Date(row.lastTime).getTime() : 0;
            resolve(lastTime);
          }
        }
      );
    });
  },

};
