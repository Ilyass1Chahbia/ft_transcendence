import { FastifyRequest, FastifyReply } from 'fastify';
import { z, ZodSchema } from 'zod';

/**
 * Validation middleware for request body (POST/PUT)
 */
export function validate<T extends ZodSchema>(schema: T) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
        try {
            request.body = schema.parse(request.body);
        } catch (error) {
            if (error instanceof z.ZodError) {
                return reply.code(400).send({
                    error: 'Validation failed',
                    details: error.errors.map(e => ({
                        field: e.path.join('.'),
                        message: e.message
                    }))
                });
            }
            console.error('Validation middleware error:', error);
            return reply.code(500).send({ error: 'Internal server error' });
        }
    };
}

/**
 * Validation middleware for query parameters (GET)
 */
export function validateQuery<T extends ZodSchema>(schema: T) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
        try {
            request.query = schema.parse(request.query);
        } catch (error) {
            if (error instanceof z.ZodError) {
                return reply.code(400).send({
                    error: 'Query validation failed',
                    details: error.errors.map(e => ({
                        field: e.path.join('.'),
                        message: e.message
                    }))
                });
            }
            console.error('Query validation error:', error);
            return reply.code(500).send({ error: 'Internal server error' });
        }
    };
}

/**
 * Validation middleware for path parameters (GET/:id)
 */
export function validateParams<T extends ZodSchema>(schema: T) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
        try {
            request.params = schema.parse(request.params);
        } catch (error) {
            if (error instanceof z.ZodError) {
                return reply.code(400).send({
                    error: 'Path parameter validation failed',
                    details: error.errors.map(e => ({
                        field: e.path.join('.'),
                        message: e.message
                    }))
                });
            }
            console.error('Params validation error:', error);
            return reply.code(500).send({ error: 'Internal server error' });
        }
    };
}

/**
 * Helper function for validating data (similar to existing safeParse pattern)
 */
export function safeParse<T>(
    schema: ZodSchema<T>,
    data: unknown,
    context: string = 'validation'
): T | null {
    const result = schema.safeParse(data);
    if (!result.success) {
        console.error(`❌ Validation failed for "${context}":`, result.error.format());
        return null;
    }
    return result.data;
}
