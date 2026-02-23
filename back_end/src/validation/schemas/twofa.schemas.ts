import { z } from 'zod';

/**
 * 2FA (Two-Factor Authentication) Schema Validation
 * All schemas for /2fa/* endpoints
 */

// 6-digit numeric code validation
const twoFACodeSchema = z.string()
    .length(6, "2FA code must be exactly 6 digits")
    .regex(/^\d+$/, "2FA code must contain only numbers");

/**
 * POST /2fa/setup
 * Frontend sends userId for tracking
 */
export const Setup2FASchema = z.object({
    userId: z.number().int().positive().optional()
});

/**
 * POST /2fa/enable
 */
export const Enable2FASchema = z.object({
    code: twoFACodeSchema
});

/**
 * POST /2fa/disable
 */
export const Disable2FASchema = z.object({
    code: twoFACodeSchema,
    userId: z.number().int().positive().optional()
});
