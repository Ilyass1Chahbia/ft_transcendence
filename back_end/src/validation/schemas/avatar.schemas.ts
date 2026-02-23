import { z } from 'zod';

/**
 * Avatar Schema Validation
 * All schemas for /avatar/* endpoints
 */

/**
 * POST /avatar/set
 */
export const SetAvatarSchema = z.object({
    avatarUrl: z.string()
        .min(1, "Avatar URL is required")
        .max(500, "Avatar URL too long")
});

/**
 * DELETE /avatar
 */
export const DeleteAvatarSchema = z.object({
    avatarUrl: z.string()
        .min(1, "Avatar URL is required")
        .optional()
});

/**
 * POST /avatar/upload
 * Note: File itself is validated by Fastify's multipart middleware
 * This schema validates the request body for any additional metadata
 */
export const UploadAvatarSchema = z.object({
    // Optional: filename override (if frontend sends it)
    filename: z.string()
        .max(255, "Filename too long")
        .regex(/^[a-zA-Z0-9_.-]+$/, "Invalid filename characters")
        .optional(),
    // Optional: description or alt text
    description: z.string()
        .max(500, "Description too long")
        .optional()
}).strict(); // Reject any unexpected fields to prevent injection

