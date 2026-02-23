import { FastifyInstance } from "fastify";
import { getPlayersHandler } from "../controllers/player.controller";

async function playerRoutes(fastify: FastifyInstance) {
  fastify.get("/", getPlayersHandler);       // GET /api/players
//   fastify.get("/me", getMyPlayerHandler);    // GET /api/players/me
}

export default playerRoutes;
