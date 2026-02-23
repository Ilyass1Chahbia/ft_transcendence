import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
// Import Zod schemas and helper
import {
  ReceiveMessageSchema,
  RoomDataPayloadSchema,
  TypingEventSchema,
  UserStatusEventSchema,
  OnlineUsersEventSchema,
  OutgoingMessageSchema,
  GameInviteReceivedSchema,
  GameInviteAcceptedSchema,
  GameInviteRejectedSchema,
  GameInviteCancelledSchema,
  GameInviteExpiredSchema,
  SendGameInviteSchema,
  UnreadCountsSchema,
  LastMessageTimesSchema,
  safeParse,
  MESSAGE_MAX_LENGTH,
  type MessageType,
} from './schemas';

// Re-export for use in UI components (e.g., character counter)
export { MESSAGE_MAX_LENGTH };

// Local UI message type (different from server message)
type ChatMessage = {
  id: number;
  text: string;
  sender: "me" | "them";
  type: MessageType;
  timestamp?: number; // ayman - P1: Add timestamp for expiration tracking
};

// User type for the store
type ChatUser = {
  id_user: number;
  username: string;
  avatar?: string;
};

// Game invite type aymane
type GameInvite = {
  from: string;
  roomId: string;
  mapType: string;
  timestamp: number;
};

type InviteStatus = 'waiting' | 'timeout' | 'rejected'; //ayman
////////////
interface ChatState {
  socket: Socket | null;
  myUsername: string | null; // Track current user for fetching unread counts
  currentChatPartner: string | null; // Track the currently open conversation
  messages: ChatMessage[];
  iBlockedThem: boolean;
  theyBlockedMe: boolean;
  isPartnerTyping: boolean;
  onlineUsers: Set<string>; // Track online users
  showBlockModal: boolean;
  users: ChatUser[]; // Store fetched users
  usersLoaded: boolean; // Track if users have been loaded
  lastMessageFrom: { username: string; timestamp: number } | null; // Track the last message for reordering
  unreadCounts: Map<string, number>; // Track unread message count per user (from server)
  lastMessageTimes: Map<string, number>; // Persist last message times across navigation

  // Game invites
  gameInvites: Map<string, GameInvite>; // key: from username
  sentInvite: GameInvite | null;
  inviteStatus: InviteStatus | null; // Track invite outcome ayman
  inviteTimeoutId: NodeJS.Timeout | null; // Track timeout ayman

  connect: (myUsername: string) => void;
  disconnect: () => void;
  joinRoom: (myUsername: string, otherUsername: string) => void;
  sendMessage: (text: string, type: "text" | "game_invite", myUsername: string, targetUsername: string) => void;
  blockUser: (me: string, target: string) => void;
  unblockUser: (me: string, target: string) => void;
  emitTyping: (type: "start" | "stop", me: string, target: string) => void;
  isUserOnline: (username: string) => boolean;
  setShowBlockModal: (show: boolean) => void;
  setUsers: (users: ChatUser[]) => void;
  userExists: (username: string) => boolean;
  setCurrentChatPartner: (username: string | null) => void; // Set the currently open conversation
  getCurrentChatPartner: () => string | null;
  // Game invite actions ayman
  sendGameInvite: (to: string, mapType: string) => void;
  acceptGameInvite: (from: string) => void;
  rejectGameInvite: (from: string) => void;
  cancelGameInvite: () => void;

  // Unread message actions
  getUnreadCount: (username: string) => number;
  clearUnreadCount: (username: string) => void;
  fetchUnreadCounts: () => void; // Fetch from server
  
  // Sorting helpers
  fetchLastMessageTimes: () => void; // Fetch from server
  updateLastMessageTime: (username: string) => void;
  getSortedUsers: () => ChatUser[];
  /////////////////////////
}

export const useChatStore = create<ChatState>((set, get) => ({
  socket: null,
  myUsername: null,
  currentChatPartner: null,
  messages: [],
  iBlockedThem: false,
  theyBlockedMe: false,
  isPartnerTyping: false,
  onlineUsers: new Set<string>(),
  showBlockModal: false,
  users: [],
  usersLoaded: false,
  gameInvites: new Map(),
  sentInvite: null,
  inviteStatus: null,
  inviteTimeoutId: null,
  lastMessageFrom: null,
  unreadCounts: new Map<string, number>(),
  lastMessageTimes: new Map<string, number>(),

  // --- CONNECT & LISTENERS ---
  connect: (myUsername) => {
    if (get().socket) return;

    const token = document.cookie
      .split("; ")
      .find((row) => row.startsWith("access_token="))
      ?.split("=")[1];

    if (!token) {
      console.error("Authentication required for chat");
      return;
    }

    // --- FIX STARTS HERE ---
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "https://localhost:8443/api";
    // Strip /api from the end for the socket connection
    const socketBaseUrl = apiUrl.replace(/\/api$/, "").replace(/\/$/, "");

    const socket = io(`${socketBaseUrl}/chat`, {
      path: "/socket.io",
      query: { username: myUsername },
      auth: { token }, // Passing the token for the updated middleware
      transports: ["websocket", "polling"],
    });

    // Handle authentication errors
    socket.on("connect_error", (err) => {
      console.error("Chat connection error:", err.message);
      if (err.message === "Authentication required" || 
          err.message === "Invalid token" ||
          err.message === "Username mismatch") {
        console.error("Chat authentication failed");
      }
    });

    // Global Listeners (Things that can happen anytime)
    socket.on("receive_message", (data: unknown) => {
      const parsed = safeParse(ReceiveMessageSchema, data, "receive_message");
      if (!parsed) return; // Validation failed, skip this message

      const newMsg: ChatMessage = {
        id: parsed.id ?? Date.now(),
        text: parsed.text,
        sender: parsed.sender === myUsername ? "me" : "them",
        type: parsed.type,
      };
      // Just add the message - don't update lastMessageFrom here
      // The new_message_notification handles reordering
      set((state) => ({ messages: [...state.messages, newMsg] }));

      // If we're currently viewing this conversation, mark message as read immediately
      const currentPartner = get().currentChatPartner;
      if (currentPartner && parsed.sender === currentPartner) {
        socket.emit("mark_messages_read", { from: myUsername, to: currentPartner });
      }
    });

    // Listen for new message notifications (for friend list reordering + unread count)
    // This fires even when you're not in that specific chat room
    socket.on("new_message_notification", (data: { from: string; timestamp: number }) => {
      console.log("📩 New message notification from:", data.from);
      set((state) => {
        // Update last message time for sorting (in memory only, server is source of truth)
        const newTimes = new Map(state.lastMessageTimes);
        newTimes.set(data.from, data.timestamp || Date.now());

        // Only increment unread count if NOT currently viewing this conversation
        const newCounts = new Map(state.unreadCounts);
        if (state.currentChatPartner !== data.from) {
          const currentCount = newCounts.get(data.from) || 0;
          newCounts.set(data.from, currentCount + 1);
        }
        return { 
          lastMessageFrom: { username: data.from, timestamp: data.timestamp },
          unreadCounts: newCounts,
          lastMessageTimes: newTimes
        };
      });
    });

    // Block Logic Listeners
    socket.on("blocked_by_other", () => set({ theyBlockedMe: true }));
    socket.on("unblocked_by_other", () => set({ theyBlockedMe: false }));
    socket.on("block_success", () => set({ iBlockedThem: true }));
    socket.on("unblock_success", () => set({ iBlockedThem: false }));


    // ✅ Using Zod to validate typing event
    socket.on("partner_typing", (data: unknown) => {
      const parsed = safeParse(TypingEventSchema, data, "partner_typing");
      if (!parsed) return;
      set({ isPartnerTyping: parsed.isTyping });
    });

    // online/offline Status Listeners
    socket.on("user_is_online", (data: unknown) => {
      const parsed = safeParse(UserStatusEventSchema, data, "user_is_online");
      if (!parsed) return;
      set((state) => {
        const newonlineUsers = new Set(state.onlineUsers);
        newonlineUsers.add(parsed.username);
        return { onlineUsers: newonlineUsers };
      });
    });

    socket.on("user_is_offline", (data: unknown) => {
      const parsed = safeParse(UserStatusEventSchema, data, "user_is_offline");
      if (!parsed) return;
      set((state) => {
        const newonlineUsers = new Set(state.onlineUsers);
        newonlineUsers.delete(parsed.username);
        return { onlineUsers: newonlineUsers };
      });
    });

    // Initial online-users list (sent once on connect)
    // ✅ Using Zod to validate online users list
    socket.on("online_users", (data: unknown) => {
      const parsed = safeParse(OnlineUsersEventSchema, data, "online_users");
      // console.log("🌐 Online users list received:", parsed?.users);
      if (!parsed) return;
      set(() => {
        const newonlineUsers = new Set<string>(parsed.users);
        return { onlineUsers: newonlineUsers };
      });
    });

    // Listen for unread counts from server
    socket.on("unread_counts", (data: unknown) => {
      const parsed = safeParse(UnreadCountsSchema, data, "unread_counts");
      if (!parsed) return;
      
      const newCounts = new Map<string, number>();
      Object.entries(parsed.counts).forEach(([username, count]) => {
        newCounts.set(username, count);
      });
      set({ unreadCounts: newCounts });
    });

    // Listen for last message times from server (for friend list sorting)
    socket.on("last_message_times", (data: unknown) => {
      const parsed = safeParse(LastMessageTimesSchema, data, "last_message_times");
      if (!parsed) return;
      
      const newTimes = new Map<string, number>();
      Object.entries(parsed.times).forEach(([username, timestamp]) => {
        newTimes.set(username, timestamp);
      });
      set({ lastMessageTimes: newTimes });
    });

    // Game invite listeners with validation
    socket.on('game_invite_received', (data: unknown) => {
      const parsed = safeParse(GameInviteReceivedSchema, data, 'game_invite_received');
      if (!parsed) return;

      console.log('📩 Game invite received:', parsed);
      set((state) => {
        const newInvites = new Map(state.gameInvites);
        newInvites.set(parsed.from, {
          from: parsed.from,
          roomId: parsed.roomId,
          mapType: parsed.mapType,
          timestamp: parsed.timestamp || Date.now()
        });
        return { gameInvites: newInvites };
      });
    });

    socket.on('game_invite_accepted', (data: unknown) => {
      const parsed = safeParse(GameInviteAcceptedSchema, data, 'game_invite_accepted');
      if (!parsed) return;
      
      console.log('✅ Game invite accepted:', parsed);
      
      const timeoutId = get().inviteTimeoutId;
      if (timeoutId) clearTimeout(timeoutId);

      set({ sentInvite: null, inviteStatus: null, inviteTimeoutId: null });
      
      // ✅ Use parsed.mapType if exists, otherwise 'default'
      const mapType = parsed.mapType || 'default';
      window.location.href = `/ping-pong/online-game?roomId=${parsed.roomId}&map=${mapType}`;
    });

    socket.on('game_invite_rejected', (data: unknown) => {
      const parsed = safeParse(GameInviteRejectedSchema, data, 'game_invite_rejected');
      if (!parsed) return;

      console.log('❌ Game invite rejected by:', parsed.from);
      const timeoutId = get().inviteTimeoutId;
      if (timeoutId) clearTimeout(timeoutId);

      set({ inviteStatus: 'rejected', inviteTimeoutId: null });
      setTimeout(() => {
        set({ sentInvite: null, inviteStatus: null });
      }, 3000);
    });

    socket.on('game_invite_cancelled', (data: unknown) => {
      const parsed = safeParse(GameInviteCancelledSchema, data, 'game_invite_cancelled');
      if (!parsed) return;

      console.log('🚫 Game invite cancelled by:', parsed.from);
      set((state) => {
        const newInvites = new Map(state.gameInvites);
        newInvites.delete(parsed.from);
        return { gameInvites: newInvites };
      });
    });

    socket.on('game_invite_expired', (data: unknown) => {
      const parsed = safeParse(GameInviteExpiredSchema, data, 'game_invite_expired');
      if (!parsed) return;

      console.log('⏰ Game invite expired from:', parsed.from);
      set((state) => {
        const newInvites = new Map(state.gameInvites);
        newInvites.delete(parsed.from);
        return { gameInvites: newInvites };
      });
    });

    // Tournament notification listeners (Smart Alias System)
    socket.on("tournament_invite", (data: { message: string; hostName: string; tournamentId?: number }) => {
      console.log("🏆 Tournament invite received:", data);
      if (typeof window !== 'undefined') {
        import('react-toastify').then(({ toast }) => {
          toast.info(`🏆 ${data.message}`, {
            position: 'top-right',
            autoClose: 8000,
          });
        });
      }
    });

    socket.on("tournament_match_ready", (data: { message: string; hostName: string }) => {
      console.log("🎮 Tournament match ready:", data);
      if (typeof window !== 'undefined') {
        import('react-toastify').then(({ toast }) => {
          toast.success(`🎮 ${data.message}`, {
            position: 'top-right',
            autoClose: 8000,
          });
        });
      }
    });

    //ayman
    set({ socket, myUsername });
  },

  // --- DISCONNECT ---
  disconnect: () => {
    const socket = get().socket;
    if (socket)
      socket.disconnect();
    set({ socket: null, messages: [] });
  },

  // --- JOIN ROOM ---
  joinRoom: (me, other) => {
    const socket = get().socket;
    if (!socket) return;

    // Remove any existing room_data listener to prevent duplicates
    socket.off("room_data");

    socket.emit("join_private_chat", { me, other });

    // Specific Room Listener - use socket.once or properly manage listener
    // ✅ Using Zod to validate room data payload
    socket.on("room_data", (data: unknown) => {
      const parsed = safeParse(RoomDataPayloadSchema, data, "room_data");
      if (!parsed) return;

      const formattedHistory: ChatMessage[] = parsed.history.map((msg, index) => ({
        id: index,
        text: msg.text,
        type: msg.type || 'text',
        sender: msg.sender === me ? "me" : "them"
      }));
      // B. Process online Status - only update the specific partner's status
      // Don't replace the entire set, just update this partner
      set((state) => {
        const newonlineUsers = new Set(state.onlineUsers);
        if (parsed.partnerStatus === 'online') {
          newonlineUsers.add(other);
        } else {
          newonlineUsers.delete(other);
        }
        return { 
          onlineUsers: newonlineUsers,
          messages: formattedHistory,
          iBlockedThem: parsed.iBlockedThem,
          theyBlockedMe: parsed.theyBlockedMe
        };
      });
    });
  },
  // --- SEND MESSAGE ---
  sendMessage: (text, type, me, target) => {
    const socket = get().socket;

    // ✅ Validate outgoing message with Zod
    const validation = OutgoingMessageSchema.safeParse({ text, type });
    if (!validation.success) {
      console.error("❌ Message validation failed:", validation.error.format());
      // You could also show a toast/alert to the user here
      return; // Don't send invalid messages
    }

    const validatedText = validation.data.text; // Trimmed & validated

    // 1. Optimistic Update (Show it immediately)
    const myMsg: ChatMessage = {
      id: Date.now(),
      text: validatedText,
      sender: "me",
      type: validation.data.type
    };
    // Update messages AND move the target user to top of the list
    set((state) => ({ 
      messages: [...state.messages, myMsg],
      lastMessageFrom: { username: target, timestamp: Date.now() }
    }));
    // 2. Emit to Server
    if (socket) {
      socket.emit("send_message", { text: validatedText, target, sender: me, type: validation.data.type });
    }
  },
  // --- BLOCK ACTIONS ---
  blockUser: (me, target) => {
    get().socket?.emit("block_user", { me, target });
    // Optimistic update handled by 'block_success' listener above
  },

  unblockUser: (me, target) => {
    get().socket?.emit("unblock_user", { me, target });
  },
  emitTyping: (type, me, target) => {
    const socket = get().socket;
    if (type === "start")
      socket?.emit("typing_start", { from: me, to: target });
    else
      socket?.emit("typing_stop", { from: me, to: target });
  },

  // --- CHECK IF USER IS online ---
  isUserOnline: (username) => {
    return get().onlineUsers.has(username);
  },

  setShowBlockModal: (show) => set({ showBlockModal: show }),

  // --- SET CURRENT CHAT PARTNER (to prevent unread count increment) ---
  setCurrentChatPartner: (username) => set({ currentChatPartner: username }),

  // --- SET USERS (from layout fetch) ---
  setUsers: (users) => set({ users, usersLoaded: true }),

  // --- CHECK IF USER EXISTS ---
  userExists: (username) => {
    return get().users.some(user => user.username === username);
  },

  // --- GAME INVITE ACTIONS --- ayman
  // Validate before sending game invite
  sendGameInvite: (to, mapType) => {
    const socket = get().socket;
    if (!socket) return;

    // ✅ Validate the invite data
    const validation = SendGameInviteSchema.safeParse({ to, mapType });
    if (!validation.success) {
      console.error("❌ Game invite validation failed:", validation.error.format());
      return;
    }

    const existingTimeout = get().inviteTimeoutId;
    if (existingTimeout) clearTimeout(existingTimeout);

    const roomId = `${Date.now()}-${Math.random().toString(36).substring(7)}`;
    socket.emit('send_game_invite', {
      to: validation.data.to,
      roomId,
      mapType: validation.data.mapType
    });

    const timeoutId = setTimeout(() => {
      console.log('⏰ Invite timeout - no response after 50 seconds');
      socket.emit('expire_game_invite', { to: validation.data.to });
      set({ inviteStatus: 'timeout', inviteTimeoutId: null });
      setTimeout(() => {
        set({ sentInvite: null, inviteStatus: null });
      }, 3000);
    }, 50000);

    set({
      sentInvite: {
        from: validation.data.to,
        roomId,
        mapType: validation.data.mapType,
        timestamp: Date.now()
      },
      inviteStatus: 'waiting',
      inviteTimeoutId: timeoutId
    });
  },

  acceptGameInvite: (from) => {
    const socket = get().socket;
    if (!socket) return;

    const invite = get().gameInvites.get(from);
    if (!invite) {
      console.error('❌ No invite found from:', from);
      return;
    }

    // console.log('✅ Accepting game invite from:', from);
    socket.emit('accept_game_invite', {
      from,
      roomId: invite.roomId,
      mapType: invite.mapType  // ✅ Ensure default value
    });

    set((state) => {
      const newInvites = new Map(state.gameInvites);
      newInvites.delete(from);
      return { gameInvites: newInvites };
    });
  },

  rejectGameInvite: (from) => {
    const socket = get().socket;
    if (!socket) return;

    socket.emit('reject_game_invite', { from });

    set((state) => {
      const newInvites = new Map(state.gameInvites);
      newInvites.delete(from);
      return { gameInvites: newInvites };
    });
  },

  cancelGameInvite: () => {
    const socket = get().socket;
    const sentInvite = get().sentInvite;
    const timeoutId = get().inviteTimeoutId; //ayman

    if (!socket || !sentInvite) return;

    // Clear timeout ayman
    if (timeoutId) clearTimeout(timeoutId);

    socket.emit('cancel_game_invite', { to: sentInvite.from });
    set({ sentInvite: null, inviteStatus: null, inviteTimeoutId: null }); //ayman
  },

  // --- UNREAD MESSAGE COUNTER ---
  getUnreadCount: (username: string) => {
    return get().unreadCounts.get(username) || 0;
  },
  getCurrentChatPartner: () => {
    return get().currentChatPartner;
  },

  clearUnreadCount: (username: string) => {
    // Update local state immediately for responsive UI
    set((state) => {
      const newCounts = new Map(state.unreadCounts);
      newCounts.delete(username);
      return { unreadCounts: newCounts };
    });
    // Note: The server marks messages as read when joining a room (join_private_chat)
  },

  fetchUnreadCounts: () => {
    const { socket, myUsername, users } = get();
    if (!socket || !myUsername || users.length === 0) return;
    
    const friends = users.map(u => u.username);
    socket.emit("get_unread_counts", { me: myUsername, friends });
  },

  // Fetch last message times from server (for friend list sorting)
  fetchLastMessageTimes: () => {
    const { socket, myUsername, users } = get();
    if (!socket || !myUsername || users.length === 0) return;
    
    const friends = users.map(u => u.username);
    socket.emit("get_last_message_times", { me: myUsername, friends });
  },

  // --- SORTING HELPERS ---
  updateLastMessageTime: (username: string) => {
    set((state) => {
      const newTimes = new Map(state.lastMessageTimes);
      newTimes.set(username, Date.now());
      return { lastMessageTimes: newTimes };
    });
  },

  getSortedUsers: () => {
    const { users, lastMessageTimes } = get();
    const copy = [...users];
    copy.sort((a, b) => {
      const timeA = lastMessageTimes.get(a.username) || 0;
      const timeB = lastMessageTimes.get(b.username) || 0;
      return timeB - timeA; // Descending order
    });
    return copy;
  },
  //ayman
}));