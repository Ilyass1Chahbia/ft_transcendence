// src/routes/avatar.ts
import { FastifyInstance } from 'fastify';
import avatarController from '../controllers/avatar.controller';
import { validate, SetAvatarSchema, DeleteAvatarSchema } from '../validation';


const avatarRoutes = async (app: FastifyInstance) => {
  // Upload a new avatar (multipart validation handled by controller)
  app.post('/upload',  avatarController.uploadAvatar );

  // Set avatar from defaults or existing
  app.post('/set', { preHandler: validate(SetAvatarSchema) }, avatarController.setAvatar as { (request: unknown, reply: unknown) } );

  // Delete a custom avatar
  app.delete('/', { preHandler: validate(DeleteAvatarSchema) }, avatarController.deleteAvatar  as { (request: unknown, reply: unknown) } );

  // Get all avatars for the user (defaults + custom)
  app.get('/list', avatarController.getAvatars );

  // Get default avatars (public endpoint)
  app.get('/defaults', avatarController.getDefaultAvatars );

  // Get current user avatar
  app.get('/current', avatarController.getCurrentAvatar );
};

export default avatarRoutes;