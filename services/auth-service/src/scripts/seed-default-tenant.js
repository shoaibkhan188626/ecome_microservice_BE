import mongoose from 'mongoose';
import config from '../config/index.js';
import Tenant from '../domain/entities/tenant.js';
import User from '../domain/entities/user.js';
import Vendor from '../domain/entities/vendor.js';

/**
 * Idempotent default-tenant seed + auth backfill (ADR 0002).
 *
 * Existing single-store data belongs to the `default` tenant. This
 * script ensures that tenant exists and assigns every user/vendor
 * without a tenant to it. Re-running is safe: nothing already assigned
 * is touched. Other services backfill their own collections the same
 * way (tenantId: null -> default tenant id) in their seed scripts.
 *
 * Run inside the auth-service container (config/env live there):
 *   pnpm --filter auth-service seed:tenant
 */
async function main() {
  await mongoose.connect(config.mongoUri);
  try {
    let tenant = await Tenant.findOne({ slug: 'default' });
    if (!tenant) {
      tenant = await Tenant.create({
        name: process.env.DEFAULT_TENANT_NAME?.trim() || 'Default Store',
        slug: 'default',
        currency: process.env.DEFAULT_TENANT_CURRENCY?.trim() || 'INR',
      });
      console.log(`Default tenant created: ${tenant._id}`);
    } else {
      console.log(`Default tenant already exists: ${tenant._id}`);
    }

    const users = await User.updateMany(
      { tenantId: null, role: { $ne: 'super_admin' } },
      { $set: { tenantId: tenant._id } },
    );
    const vendors = await Vendor.updateMany({ tenantId: null }, { $set: { tenantId: tenant._id } });
    console.log(
      `Backfilled tenantId: ${users.modifiedCount} users, ${vendors.modifiedCount} vendors`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('Default tenant seed failed:', error.message);
  process.exit(1);
});
