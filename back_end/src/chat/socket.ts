import { Server, Socket, Namespace } from "socket.io";
import { ChatService } from "./chatService";
import {
  JoinPrivateChatSchema,
  SendMessageSchema,
  BlockUserSchema,
  TypingEventSchema,
  safeParse,
  SendGameEnvite,
  AcceptGameInvite,
  RejectGameInvite,
  CancelGameInvite,
  ExpireGameInvite,
  GetUnreadCountsSchema,
  GetLastMessageTimesSchema,
} from "./schemas";
import { authenticateSocket } from "../game/middleware";

// Track pending game invites with full details
type GameInviteData = {
  to: string;        // recipient username
  roomId: string;
  mapType: string;
  timestamp: number;
};

// Map<sender_username, GameInviteData> - each user can only have ONE pending invite
const pendingInvites = new Map<string, GameInviteData>();

// Track current chat room for each socket (for auto-leave functionality)
// Map<socket.id, roomId> - each socket can only be in ONE chat room at a time
// const socketChatRooms = new Map<string, string>();

export const setupChatNamespace = (namespace: Namespace) => {
  // Add authentication middleware (same as pong socket)
  namespace.use(authenticateSocket as any);

  namespace.on("connection", async (socket: Socket) => {
    console.log(`New Connection: ${socket.id}, User ID: ${(socket as any).userId}`);
    // Extract username from query parameters
    const username = socket.handshake.query.username as string;
    // --- 1. JOIN ROOM & LOAD HISTORY ---
    socket.on("join_private_chat", async (data: unknown) => {
      const parsed = safeParse(JoinPrivateChatSchema, data, "join_private_chat");
      if (!parsed) {
        socket.emit("error", { message: "Invalid join private chat data" });
        return;
      }

      const { me: user1, other: user2 } = parsed;
      // Check if both users exist before proceeding
      const user1Exists = await ChatService.userExists(user1);
      const user2Exists = await ChatService.userExists(user2);
      
      if (!user1Exists || !user2Exists) {
        socket.emit("error", { message: "User not found" });
        return;
      }

      // Logic: Sort names so "alice" & "bob" always land in "alice-bob"
      const roomId = [user1, user2].sort().join("-");

      // --- AUTO-LEAVE: Leave previous chat room if exists ---
      // const previousRoom = socketChatRooms.get(socket.id);
      // if (previousRoom && previousRoom !== roomId) {
      //   socket.leave(previousRoom);
      //   console.log(`User ${user1} left previous room: ${previousRoom}`);
      // }
      
      // // Track the new room and join it
      // socketChatRooms.set(socket.id, roomId);
      await ChatService.markMessagesAsRead(user1, user2); // Mark messages as read when joining
      socket.join(roomId);
      console.log(`User ${user1} joined socket-room: ${roomId}`);

      const history = await ChatService.getHistory(user1, user2);
      const relationship = await ChatService.getRelationship(user1, user2);
      const partnerStatus = await ChatService.getUserStatus(user2); // 'online' or 'offline'

      socket.emit("room_data", {
        history: history,
        iBlockedThem: relationship.iBlockedThem, // true/false
        theyBlockedMe: relationship.theyBlockedMe, // true/false
        partnerStatus: partnerStatus, // 🟢 2. SEND IT
      });

      // Send history back to the user who just clicked
      // socket.emit("load_history", history);
    });

    // --- 2. BLOCK USER (NEW) ---
    socket.on("block_user", async (data: unknown) => {
      // ✅ Validate incoming data with Zod
      const parsed = safeParse(BlockUserSchema, data, "block_user");
      if (!parsed) {
        socket.emit("error", { message: "Invalid block user data" });
        return;
      }

      const { me, target } = parsed;

      try {
        await ChatService.blockUser(me, target);
        console.log(`🚫 ${me} blocked ${target}`);

        // Optional: Let the frontend know it succeeded
        socket.emit("block_success", { target: target });
        // 2. Notify THEM (Alert -> Show Gray Banner) ✅
        // We broadcast to the specific room name to reach the other person
        const roomId = [me, target].sort().join("-");

        // "socket.to(roomId)" sends to everyone in room EXCEPT sender
        socket.to(roomId).emit("blocked_by_other");
      } catch (err) {
      }
    });

    // --- 3. SEND MESSAGE (UPDATED) ---
    socket.on("send_message", async (data: unknown) => {
      // ✅ Validate incoming data with Zod
      const parsed = safeParse(SendMessageSchema, data, "send_message");
      if (!parsed) {
        socket.emit("error", { message: "Invalid send message data" });
        return;
      }
      const { sender, target, text, type } = parsed;
      const roomId = [sender, target].sort().join("-");

      const theyBlockedMe = await ChatService.isUserBlocked(sender, target);
      const iBlockedThem = await ChatService.isUserBlocked(target, sender);

      if (theyBlockedMe || iBlockedThem) {
        console.log("Communication not allowed.");
        return;
      }
      // 3. Special handling for game_invite: Check if both users are online
      // if (type === "game_invite") {
      //   const targetStatus = await ChatService.getUserStatus(target);
      //   if (targetStatus !== "online") {
      //     console.log(`Cannot invite ${target}: User is offline`);
      //     socket.emit("error", { message: `Cannot invite ${target}: User is offline` });
      //     return;
      //   }
      // }  
      // B. If not blocked, Save & Send
      try {
        // Updated: Pass 'type' to the service
        await ChatService.saveMessage(sender, target, text, type);

        console.log(`Msg (${type}): ${sender} -> ${target}`);
        // Broadcast to the other person in the room
        socket.to(roomId).emit("receive_message", {
          text: text,
          sender: sender,
          id: Date.now(),
          type: type, // Ensure type is sent to receiver
        });
        // Also notify the target user directly for friend list reordering
        // This works even if they haven't joined the chat room yet
        const targetPersonalRoom = `user_${target}`;
        namespace.to(targetPersonalRoom).emit("new_message_notification", {
          from: sender,
          timestamp: Date.now(),
        });
        const senderPersonalRoom = `user_${sender}`;
        namespace.to(senderPersonalRoom).emit("new_message_notification", {
          from: target,  // From the perspective of sender, the "other" is target
          timestamp: Date.now(),
        });
      } catch (err) {
      }
    });
    // --- 4. UNBLOCK USER (NEW) ---
    socket.on("unblock_user", async (data: unknown) => {
      // ✅ Validate incoming data with Zod
      const parsed = safeParse(BlockUserSchema, data, "unblock_user");
      if (!parsed) {
        socket.emit("error", { message: "Invalid unblock user data" });
        return;
      }

      const { me, target } = parsed;

      try {
        await ChatService.unblockUser(me, target);

        // 1. Notify ME (Show Input Box)
        socket.emit("unblock_success");

        // 2. Notify THEM (Show Input Box)
        const roomId = [me, target].sort().join("-");
        socket.to(roomId).emit("unblocked_by_other");
      } catch (err) {
      }
    });
    // --- TYPING MIRROR (Required) ---
    socket.on("typing_start", (data: unknown) => {
      // ✅ Validate incoming data with Zod
      const parsed = safeParse(TypingEventSchema, data, "typing_start");
      if (!parsed) return;

      const { from, to } = parsed;
      const roomId = [from, to].sort().join("-");
      socket.to(roomId).emit("partner_typing", { isTyping: true });
    });

    socket.on("typing_stop", (data: unknown) => {
      // ✅ Validate incoming data with Zod
      const parsed = safeParse(TypingEventSchema, data, "typing_stop");
      if (!parsed) return;

      const { from, to } = parsed;
      const roomId = [from, to].sort().join("-");
      socket.to(roomId).emit("partner_typing", { isTyping: false });
    });

    // --- MARK MESSAGES AS READ (real-time while in conversation) ---
    socket.on("mark_messages_read", async (data: unknown) => {
      const parsed = safeParse(TypingEventSchema, data, "mark_messages_read"); // Reuse schema: { from, to }
      if (!parsed) return;

      const { from: me, to: other } = parsed;
      try {
        await ChatService.markMessagesAsRead(me, other);
      } catch (err) {
      }
    });

    // --- GET UNREAD COUNTS FROM DATABASE ---
    socket.on("get_unread_counts", async (data: unknown) => {
      const parsed = safeParse(GetUnreadCountsSchema, data, "get_unread_counts");
      if (!parsed) {
        socket.emit("error", { message: "Invalid get_unread_counts data" });
        return;
      }

      const { me, friends } = parsed;        
      
      try {
        // Fetch unread counts for all friends in parallel
        const countsArray = await Promise.all(
          friends.map(async (friendUsername) => {
            const count = await ChatService.getUnreadCount(me, friendUsername);
            return { username: friendUsername, count };
          })
        );

        // Convert to object for easier consumption on frontend
        const counts: Record<string, number> = {};
        countsArray.forEach(({ username, count }) => {
          if (count > 0) {
            counts[username] = count;
          }
        });

        socket.emit("unread_counts", { counts });
      } catch (err) {
        socket.emit("error", { message: "Failed to fetch unread counts" });
      }
    });

    // --- GET LAST MESSAGE TIMES FROM DATABASE (for friend list sorting) ---
    socket.on("get_last_message_times", async (data: unknown) => {
      const parsed = safeParse(GetLastMessageTimesSchema, data, "get_last_message_times");
      if (!parsed) {
        socket.emit("error", { message: "Invalid get_last_message_times data" });
        return;
      }

      const { me, friends } = parsed;
      
      try {
        // Fetch last message times for all friends in parallel
        const timesArray = await Promise.all(
          friends.map(async (friendUsername) => {
            const timestamp = await ChatService.getLastMessageTime(me, friendUsername);
            return { username: friendUsername, timestamp };
          })
        );

        // Convert to object for easier consumption on frontend
        const times: Record<string, number> = {};
        timesArray.forEach(({ username, timestamp }) => {
          if (timestamp > 0) {
            times[username] = timestamp;
          }
        });

        socket.emit("last_message_times", { times });
      } catch (err) {
        socket.emit("error", { message: "Failed to fetch last message times" });
      }
    });

    
    // --- 4. USER PRESENCE (online/offline) ---
    if (username) {
      // 1. JOIN A PERSONAL ROOM (Grouping all tabs) ✅
      // This puts Tab 1, Tab 2, and Tab 3 all into a room named "user_alice"
      const personalRoom = `user_${username}`;
      socket.join(personalRoom);

      await ChatService.setUserStatus(username, "online");
      console.log(`User connected with username: ${username}`);
      socket.broadcast.emit("user_is_online", {
        username: username,
        status: "online",
      });
      // 2. Send current online users list to the newly connected socket
      try {
        const onlineUsers = await ChatService.getonlineUsers();
        // Emit only to the connecting socket so they learn who is online
        socket.emit("online_users", { users: onlineUsers });
      } catch (err) {
      }
      // store username in socket object for disconnection event
      socket.data.username = username;
      
      // // Send any pending game invites to this user
      // const userPendingInvites: Array<{ from: string; roomId: string; mapType: string }> = [];
      
      // // Check all pending invites to see if any are for this user
      // pendingInvites.forEach((inviteData, sender) => {
      //   if (inviteData.to === username) {
      //     userPendingInvites.push({
      //       from: sender,
      //       roomId: inviteData.roomId,
      //       mapType: inviteData.mapType
      //     });
      //   }
      // });
      // // Send all pending invites to the newly connected user
      // if (userPendingInvites.length > 0) {
      //   console.log(`📨 Sending ${userPendingInvites.length} pending invite(s) to ${username}`);
      //   userPendingInvites.forEach(invite => {
      //     socket.emit('game_invite_received', invite);
      //   });
      // }
    }

    // --- GAME INVITE HANDLERS --- ayman
    socket.on('send_game_invite', async (data: unknown) => {
      // const { to, roomId, mapType } = data;
      const parsed = safeParse(SendGameEnvite, data, 'send_game_invite');
      if (!parsed) {
        socket.emit("error", { message: "Invalid game invite data" });
        return;
      }
      console.log(`🎮 Game invite from ${username} to ${parsed.to}`);
      
      // Store the pending invite (only one invite per user at a time)
      pendingInvites.set(username, {
        to: parsed.to,
        roomId: parsed.roomId,
        mapType: parsed.mapType || 'default',
        timestamp: Date.now()
      });
      
      // Find the recipient's sockets and send invite
      const recipientRoom = `user_${parsed.to}`;
      namespace.to(recipientRoom).emit('game_invite_received', {
        from: username,
        roomId: parsed.roomId,
        mapType: parsed.mapType
      });
    });

    socket.on('accept_game_invite', async (data: unknown) => {
      const parsed = safeParse(AcceptGameInvite, data, 'accept_game_invite');
      if (!parsed) {
        socket.emit("error", { message: "Invalid accept game invite data" });
        return;
      }
      
      console.log(`✅ ${username} accepted game invite from ${parsed.from}`);
      
      // Remove from pending invites (recipient accepted)
      if (pendingInvites.has(parsed.from)) {
        pendingInvites.delete(parsed.from);
      }
      
      // Notify both players to join game
      const senderRoom = `user_${parsed.from}`;
      namespace.to(senderRoom).emit('game_invite_accepted', { roomId: parsed.roomId, mapType: parsed.mapType });
      socket.emit('game_invite_accepted', { roomId: parsed.roomId, mapType: parsed.mapType });
    });

    socket.on('reject_game_invite', async (data: unknown) => {
      const parsed = safeParse(RejectGameInvite, data, 'reject_game_invite');
      if (!parsed) {
        socket.emit("error", { message: "Invalid reject game invite data" });
        return;
      }
      console.log(`❌ ${username} rejected game invite from ${parsed.from}`);
      
      // Remove from pending invites (recipient rejected)
      if (pendingInvites.has(parsed.from)) {
        pendingInvites.delete(parsed.from);
      }
      
      // Notify sender
      const senderRoom = `user_${parsed.from}`;
      namespace.to(senderRoom).emit('game_invite_rejected', { from: username });
    });

    socket.on('cancel_game_invite', async (data: unknown) => {
      const parsed = safeParse(CancelGameInvite, data, 'cancel_game_invite');
      if (!parsed) {
        socket.emit("error", { message: "Invalid cancel game invite data" });
        return;
      }
      console.log(`🚫 ${username} cancelled game invite to ${parsed.to}`);
      
      // Remove from pending invites (sender cancelled)
      if (pendingInvites.has(username)) {
        pendingInvites.delete(username);
      }
      
      // Notify recipient
      const recipientRoom = `user_${parsed.to}`;
      namespace.to(recipientRoom).emit('game_invite_cancelled', { from: username });
    });

    socket.on('expire_game_invite', async (data: unknown) => {
      const parsed = safeParse(ExpireGameInvite, data, 'expire_game_invite');
      if (!parsed) {
        socket.emit("error", { message: "Invalid expire game invite data" });
        return;
      }
      console.log(`⏰ Game invite from ${username} to ${parsed.to} expired (50s timeout)`);
      
      // Remove from pending invites (expired)
      if (pendingInvites.has(username)) {
        pendingInvites.delete(username);
      }
      
      // Notify recipient that invite has expired
      const recipientRoom = `user_${parsed.to}`;
      namespace.to(recipientRoom).emit('game_invite_expired', { from: username });
    });
    //////////////////////////
    socket.on("disconnect", async () => {
      // console.log("User disconnected");
      const username = socket.data.username;
      
      // Clean up the chat room tracking for this socket
      // socketChatRooms.delete(socket.id);
      
      if (username) {
        const socketRooms = await namespace
          .in(`user_${username}`)
          .fetchSockets();
        const count_of_tabs = socketRooms.length;
        if (count_of_tabs === 0) {
          await ChatService.setUserStatus(username, "offline");
          socket.broadcast.emit("user_is_offline", {
            username: username,
            status: "offline",
          });
          console.log(`User disconnected from all tabs: ${username}`);
          
          // Cancel all pending game invites sent by this user
          if (pendingInvites.has(username)) {
            const inviteData = pendingInvites.get(username)!;
            const recipient = inviteData.to;
            console.log(`🚫 Cancelling pending invite from ${username} to ${recipient}`);
            
            const recipientRoom = `user_${recipient}`;
            namespace.to(recipientRoom).emit('game_invite_cancelled', { 
              from: username,
              reason: 'sender_disconnected' 
            });
            // Clear the pending invite for this user
            pendingInvites.delete(username);
          }
        } else {
          console.log(
            `User closed a tab but still has ${count_of_tabs} tab(s) open: ${username}`
          );
        }
      }
    });
  });
};

// Chat namespace setup complete