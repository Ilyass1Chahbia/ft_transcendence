// src/services/avatar.service.ts
import path from 'path';
import fs from 'fs';
import { pipeline } from 'stream/promises';
import { randomUUID } from 'crypto';
import { dbRun, dbGet } from '../db/db-utils';

// CommonJS equivalent of __dirname
// const __dirname = process.cwd();


const UPLOAD_DIR = path.join(process.cwd(), 'uploads/avatars');

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Default avatars that are available to all users
export const DEFAULT_AVATARS = [
  { id: 'avatar1', url: '/uploads/avatars/defaults/avatar1.jpg', name: 'Warrior' },
  { id: 'avatar2', url: '/uploads/avatars/defaults/avatar2.jpg', name: 'Mage' },
  { id: 'avatar3', url: '/uploads/avatars/defaults/avatar3.jpg', name: 'Ninja' },
  { id: 'avatar4', url: '/uploads/avatars/defaults/avatar4.jpg', name: 'Robot' },
];

// Allowed image types
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export const avatarService = {
  /**
   * Upload a new avatar for a user
   */
  uploadAvatar: async (userId: number, file) => {
    // Validate file type
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      throw new Error('Invalid file type. Allowed: JPEG, PNG, GIF, WEBP');
    }

    // Generate unique filename
    const ext = path.extname(file.filename) || `.${file.mimetype.split('/')[1]}`;
    const filename = `${userId}-${randomUUID()}${ext}`;
    const filepath = path.join(UPLOAD_DIR, filename);

    // Save file to disk
    await pipeline(file.file, fs.createWriteStream(filepath));

    // Generate the URL path
    const avatarUrl = `/uploads/avatars/${filename}`;

    // Update user's avatar in database
    await dbRun('UPDATE users SET avatar = ? WHERE id_user = ?', [avatarUrl, userId]);

    return {
      success: true,
      avatar: avatarUrl,
      filename,
    };
  },

  /**
   * Set user avatar to a default or existing avatar
   */
  setAvatar: async (userId: number, avatarUrl: string) => {
    // Update user's avatar in database
    await dbRun('UPDATE users SET avatar = ? WHERE id_user = ?', [avatarUrl, userId]);

    return {
      success: true,
      avatar: avatarUrl,
    };
  },

  /**
   * Delete a user's custom avatar
   */
  deleteAvatar: async (userId: number, avatarUrl: string) => {
    // Don't allow deleting default avatars
    if (avatarUrl.includes('/defaults/')) {
      throw new Error('Cannot delete default avatars');
    }

    // Extract filename from URL
    const filename = path.basename(avatarUrl);
    const filepath = path.join(UPLOAD_DIR, filename);

    // Check if file exists and belongs to user
    if (!filename.startsWith(`${userId}-`)) {
      throw new Error('You can only delete your own avatars');
    }

    // Delete file if exists
    if (fs.existsSync(filepath)) {
      fs.unlinkSync(filepath);
    }

    // Get current user avatar
    const user = await dbGet('SELECT avatar FROM users WHERE id_user = ?', [userId]);

    // If this was the user's current avatar, reset to null
    if (user && user.avatar === avatarUrl) {
      await dbRun('UPDATE users SET avatar = ? WHERE id_user = ?', [null, userId]);
    }

    return {
      success: true,
      message: 'Avatar deleted successfully',
    };
  },

  /**
   * Get all avatars for a user (defaults + custom uploaded)
   */
  getUserAvatars: async (userId: number) => {
    // Get user's uploaded avatars from filesystem
    const customAvatars: { id: string; url: string; name: string }[] = [];

    if (fs.existsSync(UPLOAD_DIR)) {
      const files = fs.readdirSync(UPLOAD_DIR);
      files.forEach((file) => {
        if (file.startsWith(`${userId}-`)) {
          customAvatars.push({
            id: file,
            url: `/uploads/avatars/${file}`,
            name: 'Custom',
          });
        }
      });
    }

    return {
      defaults: DEFAULT_AVATARS,
      custom: customAvatars,
    };
  },

  /**
   * Get current user avatar
   */
  getCurrentAvatar: async (userId: number) => {
    const user = await dbGet('SELECT avatar FROM users WHERE id_user = ?', [userId]);
    return user?.avatar || ''; // Return empty string if no avatar, don't default to avatar1
  },
};

export default avatarService;