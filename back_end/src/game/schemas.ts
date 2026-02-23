// back_end/src/game/schemas.ts
import { z } from 'zod';

// ===========================================
// 📝 SCHEMAS - Mandatory Input Validation
// ===========================================

// Map type validation - using string to allow flexibility for frontend map types
// while defaulting to 'default' for safety
export const JoinQueueSchema = z.object({
    mapType: z.string().optional().default('default'),
});

// Private game can receive either a roomId string or an object with roomId + mapType
export const JoinPrivateGameSchema = z.union([
    z.string().min(1, "Room ID cannot be empty"),
    z.object({
        roomId: z.string().min(1, "Room ID cannot be empty"),
        mapType: z.string().optional().default('default'),
    }),
]).transform((val) => {
    if (typeof val === 'string') {
        return { roomId: val, mapType: 'default' };
    }
    return { roomId: val.roomId, mapType: val.mapType || 'default' };
});

// Game input validation - strict enum for allowed paddle movements
export const GameInputSchema = z.enum(['up', 'down', 'stop']);

// ===========================================
// 🛡️ VALIDATION HELPER
// ===========================================

/**
 * Validates incoming WebSocket data against a schema.
 * Rejects malformed or malicious payloads.
 * 
 * @param schema - Zod schema to validate against
 * @param data - Unknown data from socket event
 * @param eventName - Name of the event for logging
 * @returns Validated data or false if validation fails
 */
export function safeParse<T>(
    schema: z.ZodSchema<T>,
    data: unknown,
    eventName: string
): T | false {
    const result = schema.safeParse(data);
    if (!result.success) {
        console.error(`❌ Pong Validation failed for "${eventName}":`, result.error.format());
        return false;
    }
    return result.data;
}

// Type exports for use in handlers
export type JoinQueuePayload = z.infer<typeof JoinQueueSchema>;
export type JoinPrivateGamePayload = z.infer<typeof JoinPrivateGameSchema>;
export type GameInputPayload = z.infer<typeof GameInputSchema>;
