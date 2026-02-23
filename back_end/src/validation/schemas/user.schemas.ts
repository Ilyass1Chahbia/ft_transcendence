import { z } from 'zod';

/**
 * User Query Parameter Validation
 * All schemas for /users/* GET endpoints with query params
 */

/**
 * GET /users/search?q=username
 */
export const SearchUserQuerySchema = z.object({
    q: z.string()
        .min(1, "Search query cannot be empty")
        .max(50, "Search query too long")
        .trim()
});

/**
 * GET /users/:id - Path parameter validation
 */
export const UserIdParamSchema = z.object({
    id: z.coerce.number()
        .int("User ID must be an integer")
        .positive("User ID must be positive")
});
