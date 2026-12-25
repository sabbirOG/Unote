/**
 * npm run db:seed            reference data only (universities, subjects, categories)
 * npm run db:seed -- --demo  plus sample accounts and resources (never in production)
 */
import "./env";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { closeDb, db, schema } from "../src/db";
import { slugify } from "../src/lib/utils";
import { hashPassword, randomId } from "../src/server/crypto";
import { storage } from "../src/server/storage";
import * as data from "./seed-data";
import { universities } from "./universities";
import { universityDepartments } from "./university-departments";

const demo = process.argv.includes("--demo");
if (demo && (process.env.NODE_ENV === "production" || process.env.DATABASE_URL) && !process.argv.includes("--force")) {
  throw new Error("Demo data is for local development. Refusing to seed it into an external database.");
}

async function makePdf(title: string, pages: string[][]) {
  const pdf = await PDFDocument.create();
  const body = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const [heading, ...paragraphs] of pages) {
    const page = pdf.addPage([595, 842]);
    let y = 780;
    const write = (text: string, size: number, font = body) => {
      let line = "";
      const flush = () => { page.drawText(line, { x: 56, y, size, font, color: rgb(0.09, 0.09, 0.11) }); y -= size * 1.6; line = ""; };
      for (const word of text.split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (line && font.widthOfTextAtSize(next, size) > 483) flush();
        line = line ? `${line} ${word}` : word;
      }
      flush();
      y -= 6;
    };
    write("NotesforNotes sample resource", 9);
    write(title, 17, bold);
    y -= 12;
    write(heading, 14, bold);
    paragraphs.forEach((p) => write(p, 11.5));
  }
  return Buffer.from(await pdf.save());
}

/** Loaded once, on databases old and new, so later removals by an administrator stay removed. */
async function seedUniversityDepartments() {
  const [done] = await db.select().from(schema.universityDepartments).limit(1);
  if (done) return;
  const names = [...new Set(Object.values(universityDepartments).flat())];
  const known = new Set((await db.select({ name: schema.departments.name }).from(schema.departments)).map((d) => d.name));
  const added = names.filter((name) => !known.has(name)).map((name) => ({ name, slug: slugify(name) }));
  if (added.length) await db.insert(schema.departments).values(added).onConflictDoNothing();
  const departmentIds = new Map((await db.select().from(schema.departments)).map((d) => [d.name, d.id]));
  const universityIds = new Map((await db.select().from(schema.universities)).map((u) => [u.slug, u.id]));
  const links = Object.entries(universityDepartments).flatMap(([slug, list]) => list.flatMap((name) => {
    const universityId = universityIds.get(slug);
    const departmentId = departmentIds.get(name);
    return universityId && departmentId ? [{ universityId, departmentId }] : [];
  }));
  if (links.length) await db.insert(schema.universityDepartments).values(links).onConflictDoNothing();
}

// Deploys pass --if-empty so entries an administrator removed do not come back.
if (process.argv.includes("--if-empty")) {
  const [any] = await db.select({ id: schema.universities.id }).from(schema.universities).limit(1);
  if (any) {
    await seedUniversityDepartments();
    console.log("Reference data already present.");
    await closeDb();
    process.exit(0);
  }
}

const id = async (table: typeof schema.universities | typeof schema.departments | typeof schema.subjects | typeof schema.categories, slug: string) => {
  const [row] = await db.select({ id: table.id }).from(table).where(eq(table.slug, slug));
  return row?.id ?? null;
};

await db.insert(schema.universities).values(universities.map(([name, shortName, slug, location]) => ({ name, shortName, slug, location }))).onConflictDoNothing();
// Early versions shipped three made-up universities. Their sample notes stay, without a university.
await db.delete(schema.universities).where(and(inArray(schema.universities.slug, ["northfield", "riverside", "eastbridge"]), eq(schema.universities.location, "Sample campus")));
for (const [name, slug] of data.departments) await db.insert(schema.departments).values({ name, slug }).onConflictDoNothing();
for (const [name, slug, dept] of data.subjects) {
  await db.insert(schema.subjects).values({ name, slug, departmentId: await id(schema.departments, dept) }).onConflictDoNothing();
}
for (const [name, slug] of data.categories) await db.insert(schema.categories).values({ name, slug }).onConflictDoNothing();
await seedUniversityDepartments();

if (demo) {
  const userIds: string[] = [];
  const passwordHash = await hashPassword(data.demoPassword);
  for (const u of data.demoUsers) {
    let [row] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, u.email));
    if (!row) {
      [row] = await db.insert(schema.users).values({ email: u.email, passwordHash, role: u.role, emailVerifiedAt: new Date() }).returning({ id: schema.users.id });
      await db.insert(schema.profiles).values({ userId: row.id, username: u.username, displayName: u.displayName });
    }
    userIds.push(row.id);
  }

  for (const [i, n] of data.demoNotes.entries()) {
    const subjectId = await id(schema.subjects, n.subject);
    const [subject] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, subjectId!));
    const [course] = await db.select({ id: schema.courses.id }).from(schema.courses).where(eq(schema.courses.code, n.code));
    if (!course) await db.insert(schema.courses).values({ code: n.code, title: subject.name, subjectId });
    const [exists] = await db.select({ id: schema.notes.id }).from(schema.notes).where(eq(schema.notes.title, n.title));
    if (exists) continue;
    const owner = userIds[1 + (i % 2)];
    const bytes = await makePdf(n.title, n.pages);
    const key = `${owner}/${randomUUID()}.pdf`;
    await storage().put(key, bytes, "application/pdf");
    await db.insert(schema.notes).values({
      slug: `${slugify(n.title)}-${randomId(6)}`,
      ownerId: owner,
      title: n.title,
      description: `Sample study material covering ${n.keywords}. Written to demonstrate the NotesforNotes library.`,
      keywords: n.keywords,
      courseCode: n.code,
      subjectId,
      departmentId: subject.departmentId,
      categoryId: await id(schema.categories, n.category),
      semester: n.sem,
      fileKey: key,
      fileName: `${slugify(n.title)}.pdf`,
      fileExt: "pdf",
      fileSize: bytes.length,
      pageCount: n.pages.length,
      status: n.status ?? "approved",
      featured: n.featured ?? false,
      createdAt: new Date(Date.now() - (data.demoNotes.length - i) * 86_400_000),
    });
  }
  // A page from before PINs were needed; new ones like it can no longer be made.
  await db.insert(schema.pads).values({ slug: "old-public-page", content: "", revision: 1 }).onConflictDoNothing();
}

console.log(demo ? "Seeded reference and demo data." : "Seeded reference data.");
await closeDb();
