// src/db/seed.ts
import { dbRun } from './db-utils';
import { db, initDb } from './index';

/* niama - Disabled fake user generation as we now use real authentication */
// NOTE: This seed file is now deprecated as we use real user authentication
// Users should register through the /api/auth/signup endpoint

async function seed() {
  try {
    await initDb();
    console.log('Database schema verified.');
    console.log('⚠️  Note: User seeding is disabled. Please use /api/auth/signup to create users.');
    
    // Optionally, you can keep a few test users if needed for development
    // Uncomment the following if you want to keep test users:
    /*
    const testUsers = [
      { username: 'testuser1', fullName: 'Test User 1', email: 'test1@example.com', password: 'hashedpassword' },
      { username: 'testuser2', fullName: 'Test User 2', email: 'test2@example.com', password: 'hashedpassword' },
    ];
    
    for (const u of testUsers) {
      await dbRun(
        'INSERT OR IGNORE INTO users (username, fullName, email, password) VALUES (?, ?, ?, ?)',
        [u.username, u.fullName, u.email, u.password]
      );
    }
    console.log('✅ Test users created.');
    */

  } catch (err) {
    console.error('Error seeding database:', err);
  } finally {
    db.close((err) => {
      if (err) console.error('Error closing db:', err.message);
    });
  }
}

seed();
/* niama */