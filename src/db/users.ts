import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { seedDatabase } from './seed.ts';
import { shops, users } from './schema.ts';

let seedPromise: Promise<void> | null = null;

/**
 * Lazily ensures initial seed data exists when the first request arrives.
 * Avoids eager startup probes at module load time.
 */
export async function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const existing = await db.select({ id: shops.id }).from(shops).limit(1);
        if (existing.length === 0) {
          await seedDatabase();
        }
      } catch (err) {
        seedPromise = null;
        throw err;
      }
    })();
  }
  return seedPromise;
}

export async function getDefaultShop() {
  await ensureDatabaseSeeded();
  const [shop] = await db.select().from(shops).limit(1);
  if (!shop) {
    throw new Error('Default shop record is unavailable.');
  }
  return shop;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const shop = await getDefaultShop();
    const normalizedEmail = email.trim().toLowerCase();

    // Check if an existing seeded or pre-invited user matches this email
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0 && existingByEmail[0].uid !== uid) {
      const [linked] = await db
        .update(users)
        .set({
          uid,
          fullName: displayName?.trim() || existingByEmail[0].fullName,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return linked;
    }

    // Check if any real (non-seeded) admin has signed in yet; if not, grant ADMIN to first owner sign-in
    const allUsers = await db
      .select({ id: users.id, uid: users.uid, role: users.role })
      .from(users)
      .where(eq(users.shopId, shop.id));

    const hasSignedInAdmin = allUsers.some(
      (u) => u.role === 'ADMIN' && !u.uid.startsWith('seed-')
    );

    const assignedRole =
      existingByEmail[0]?.role ?? (hasSignedInAdmin ? 'SERVICE_ADVISOR' : 'ADMIN');

    const result = await db
      .insert(users)
      .values({
        uid,
        shopId: shop.id,
        email: normalizedEmail,
        fullName: displayName?.trim() || normalizedEmail.split('@')[0],
        role: assignedRole,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}
