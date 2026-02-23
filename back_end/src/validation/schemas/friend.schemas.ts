import { z } from 'zod';

/**
 * Friends Management Schema Validation
 * All schemas for /friends/* endpoints
 */

// User ID validation - must be positive integer
const userIdSchema = z.number()
    .int("User ID must be an integer")
    .positive("User ID must be positive");

/**
 * POST /friends/request
 */
export const FriendRequestSchema = z.object({
    receiverID: userIdSchema
});

/**
 * POST /friends/accept
 */
export const AcceptFriendSchema = z.object({
    senderID: userIdSchema
});

/**
 * POST /friends/reject
 */
export const RejectFriendSchema = z.object({
    otherUserID: userIdSchema
});

/**
 * POST /friends/remove
 */
export const RemoveFriendSchema = z.object({
    friendID: userIdSchema
});

/**
 * GET /friends/status?profileID=123
 */
export const GetFriendStatusQuerySchema = z.object({
    profileID: z.coerce.number()
        .int("Profile ID must be an integer")
        .positive("Profile ID must be positive")
});

/**
 * GET /friends/:userID - Path parameter
 */
export const FriendsUserIdParamSchema = z.object({
    userID: z.coerce.number()
        .int("User ID must be an integer")
        .positive("User ID must be positive")
});
