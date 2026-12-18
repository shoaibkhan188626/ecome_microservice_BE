import mongoose from 'mongoose';
import config from '../config/index.js';
import User from '../domain/entities/user.js';

/**
 * Idempotent admin bootstrap.
 *
 * Public registration always creates a customer, so the first admin has to
 * be created by an operator with database access. Run once per environment:
 *
 *   SEED_ADMIN_EMAIL=admin@example.com \
 *   SEED_ADMIN_PASSWORD='<strong password>' \
 *   node src/scripts/seed-admin.js
 *
 * Re-running is safe: an existing user is promoted/kept as admin and its
 * password is left untouched.
 */

const email = process.env.SEED_ADMIN_EMAIL?.trim().toLocaleLowerCase();
const password = process.env.SEED_ADMIN_PASSWORD;
const firstName = process.env.SEED_ADMIN_FIRST_NAME?.trim() || 'Store';
const lastName = process.env.SEED_ADMIN_LAST_NAME?.trim() || 'Admin';

function assertValidInput() {
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('SEED_ADMIN_EMAIL must be a valid email address');
  }

  if (
    !password ||
    password.length < 12 ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/\d/.test(password)
  ) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must be at least 12 characters with uppercase, lowercase and a number',
    );
  }
}

async function seedAdmin() {
  assertValidInput();

  await mongoose.connect(config.mongoUri);
  try {
    const existing = await User.findOne({ email });

    if (existing) {
      const updates = { isActive: true, isEmailVerified: true };
      if (!['admin', 'super_admin'].includes(existing.role)) {
        updates.role = 'admin';
      }
      await User.updateOne({ email }, { $set: updates });
      console.log(`Admin already exists, ensured admin access: ${email}`);
      return;
    }
    await User.create({
      email,
      password,
      firstName,
      lastName,
      role: 'admin',
      isActive: true,
      isEmailVerified: true,
    });
    console.log(`Admin created: ${email}`);
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin().catch((error) => {
  console.error(`Admin seed failed: ${error.message}`);
  process.exit(1);
});
