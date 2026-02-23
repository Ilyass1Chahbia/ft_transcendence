/* niama - Redis connection for password reset functionality */
import Redis from "ioredis";

const redis = new Redis({
    host: process.env.REDIS_HOST || "localhost",
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
});

// Test the connection
redis.on("connect", () => {
    console.log("✅ Connected to Redis successfully");
});

redis.on("error", (err) => {
    console.error("❌ Redis connection error:", err);
});

export default redis;
/* niama */
