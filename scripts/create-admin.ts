/** ADMIN_PASSWORD=... npm run admin:create -- you@example.com "Your Name" */
import "./env";
import { eq } from "drizzle-orm";
import { closeDb, db, schema } from "../src/db";
import { slugify } from "../src/lib/utils";
import { hashPassword, randomId } from "../src/server/crypto";

const [rawEmail, name = "Administrator"] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();
if (!email?.includes("@")) throw new Error('Usage: npm run admin:create -- you@example.com "Your Name"');

const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
if (existing) {
  await db.update(schema.users).set({ role: "admin", status: "active", emailVerifiedAt: new Date() }).where(eq(schema.users.id, existing.id));
  console.log(`${email} is now an administrator.`);
} else {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 12) throw new Error("Set ADMIN_PASSWORD (at least 12 characters).");
  const [user] = await db.insert(schema.users).values({ email, role: "admin", emailVerifiedAt: new Date(), passwordHash: await hashPassword(password) }).returning();
  await db.insert(schema.profiles).values({ userId: user.id, displayName: name, username: `${slugify(name).replace(/-/g, "_").slice(0, 16) || "admin"}_${randomId(4)}` });
  console.log(`Created administrator ${email}.`);
}
await closeDb();
