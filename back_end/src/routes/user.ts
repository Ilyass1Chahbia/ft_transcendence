// src/routes/user.ts
import { FastifyInstance } from "fastify";

// Import the default export AND the named exports
import userController, {
  getAllUsersHandler,
  getUserHandler,
  getUserFriendsHandler,
  searchUserByNameHandler,
  getUserWithFriendStatusHandler,
  checkIsFriendHandler,
  getTournamentAliasHandler,
  setTournamentAliasHandler,
  getLanguageHandler,
  setLanguageHandler,
} from "../controllers/user.controller";
import { validateQuery, validateParams, SearchUserQuerySchema, UserIdParamSchema } from "../validation";

const userRoutes = async (app: FastifyInstance) => {

  //search user by name
  app.get('/search', { preHandler: validateQuery(SearchUserQuerySchema) }, searchUserByNameHandler);

  app.get('/searchFriends', checkIsFriendHandler);
  // --- Routes for your new logic ---
  // GET /api/users
  app.get('/', getAllUsersHandler);
  // GET /api/users/:id
  app.get('/:id', { preHandler: validateParams(UserIdParamSchema) }, getUserHandler);
  // GET /api/users/:id/friends
  app.get('/:id/friends', { preHandler: validateParams(UserIdParamSchema) }, getUserFriendsHandler);

  // --- Tournament Alias Routes ---
  app.get('/:id/tournament-alias', { preHandler: validateParams(UserIdParamSchema) }, getTournamentAliasHandler);
  app.put('/:id/tournament-alias', { preHandler: validateParams(UserIdParamSchema) }, setTournamentAliasHandler);

  // --- Language Preference Routes ---
  app.get('/language', getLanguageHandler);
  app.put('/language', setLanguageHandler);

  // --- Routes for your teammate's logic ---
  // PUT /api/users/:id
  app.put("/:id", { preHandler: validateParams(UserIdParamSchema) }, userController.updateUser);
  // DELETE /api/users/:id
  app.delete("/:id", { preHandler: validateParams(UserIdParamSchema) }, userController.deleteUser);
};

export default userRoutes;