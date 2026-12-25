import { relations, sql, type SQL } from "drizzle-orm";
import { type AnyPgColumn,
  boolean, check, customType, index, integer, jsonb, pgEnum, pgTable, primaryKey,
  serial, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

import type { NotebookPage } from "../lib/notebook";
import type { Writer } from "../lib/unote";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const userRole = pgEnum("user_role", ["user", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "suspended"]);
export const noteStatus = pgEnum("note_status", ["pending", "approved", "rejected"]);
export const reportStatus = pgEnum("report_status", ["open", "resolved", "dismissed"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("user"),
  status: userStatus("status").notNull().default("active"),
  createdAt: createdAt(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  /** When they proved the address is theirs. Until then they cannot publish anything. */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
}, (t) => [uniqueIndex("users_email_uq").on(t.email)]);

export const universities = pgTable("universities", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull().default(""),
  slug: text("slug").notNull().unique(),
  location: text("location").notNull().default(""),
});

export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
});

/** Which departments each university has. */
export const universityDepartments = pgTable("university_departments", {
  universityId: integer("university_id").notNull().references(() => universities.id, { onDelete: "cascade" }),
  departmentId: integer("department_id").notNull().references(() => departments.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.universityId, t.departmentId] })]);

export const subjects = pgTable("subjects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "set null" }),
}, (t) => [index("subjects_department_idx").on(t.departmentId)]);

export const courses = pgTable("courses", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  subjectId: integer("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  universityId: integer("university_id").references(() => universities.id, { onDelete: "cascade" }),
}, (t) => [uniqueIndex("courses_code_university_uq").on(t.code, t.universityId)]);

export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
});

export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  universityId: integer("university_id").references(() => universities.id, { onDelete: "set null" }),
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "set null" }),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // SHA-256 of the cookie token
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

/** A browser that gets notifications while the site is closed. It ends with the session it was turned on in. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: createdAt(),
}, (t) => [index("push_subscriptions_session_idx").on(t.sessionId)]);

/** Something that went wrong on the server, counted once for each kind, for administrators to see. */
export const problems = pgTable("problems", {
  key: text("key").primaryKey(),
  place: text("place").notNull(),
  message: text("message").notNull(),
  count: integer("count").notNull().default(1),
  createdAt: createdAt(),
  lastAt: timestamp("last_at", { withTimezone: true }).notNull().defaultNow(),
});

export const passwordResets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** Where the link was sent. It works only while the account still has this address. */
  email: text("email"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const emailVerifications = pgTable("email_verifications", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const pinResets = pgTable("pin_resets", {
  tokenHash: text("token_hash").primaryKey(),
  slug: text("slug").notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** Someone credited on a note: a member when `userId` is set, otherwise just a name. */
export type Person = { name: string; userId?: string };

export const notes = pgTable("notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  keywords: text("keywords").notNull().default(""),
  courseCode: text("course_code").notNull().default(""),
  courseId: integer("course_id").references(() => courses.id, { onDelete: "set null" }),
  subjectId: integer("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "set null" }),
  universityId: integer("university_id").references(() => universities.id, { onDelete: "set null" }),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
  semester: integer("semester"),
  fileKey: text("file_key").notNull(),
  fileName: text("file_name").notNull(),
  fileExt: text("file_ext").notNull(),
  fileSize: integer("file_size").notNull(),
  pageCount: integer("page_count"),
  status: noteStatus("status").notNull().default("pending"),
  rejectionReason: text("rejection_reason").notNull().default(""),
  featured: boolean("featured").notNull().default(false),
  viewCount: integer("view_count").notNull().default(0),
  downloadCount: integer("download_count").notNull().default(0),
  likeCount: integer("like_count").notNull().default(0),
  downCount: integer("down_count").notNull().default(0),
  people: jsonb("people").$type<Person[]>().notNull().default([]),
  ratingSum: integer("rating_sum").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  /** When followers were told. Kept here so that clearing notifications does not bring the news back. */
  announcedAt: timestamp("announced_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  search: tsvector("search").generatedAlwaysAs((): SQL => sql`
    setweight(to_tsvector('english', coalesce(${notes.title}, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(${notes.courseCode}, '') || ' ' || coalesce(${notes.keywords}, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(${notes.description}, '')), 'C')`),
}, (t) => [
  index("notes_search_idx").using("gin", t.search),
  index("notes_status_created_idx").on(t.status, t.createdAt),
  index("notes_owner_idx").on(t.ownerId),
  index("notes_subject_idx").on(t.subjectId),
  index("notes_department_idx").on(t.departmentId),
  index("notes_university_idx").on(t.universityId),
  check("notes_semester_range", sql`${t.semester} is null or ${t.semester} between 1 and 12`),
]);

const userId = () => uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" });
const noteId = () => uuid("note_id").notNull().references(() => notes.id, { onDelete: "cascade" });

export const follows = pgTable("follows", {
  followerId: uuid("follower_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  followingId: uuid("following_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.followerId, t.followingId] }), index("follows_following_idx").on(t.followingId)]);

// A member's vote on a note: 1 up, -1 down.
export const likes = pgTable("likes", { userId: userId(), noteId: noteId(), value: integer("value").notNull().default(1), device: text("device"), createdAt: createdAt() },
  (t) => [primaryKey({ columns: [t.userId, t.noteId] }), index("likes_note_idx").on(t.noteId), uniqueIndex("likes_device_uq").on(t.device, t.noteId)]);

export const bookmarks = pgTable("bookmarks", { userId: userId(), noteId: noteId(), createdAt: createdAt() },
  (t) => [primaryKey({ columns: [t.userId, t.noteId] }), index("bookmarks_note_idx").on(t.noteId)]);

export const downloads = pgTable("downloads", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  noteId: noteId(),
  createdAt: createdAt(),
}, (t) => [index("downloads_user_idx").on(t.userId, t.createdAt), index("downloads_note_idx").on(t.noteId)]);

export const reviews = pgTable("reviews", {
  id: serial("id").primaryKey(),
  userId: userId(),
  noteId: noteId(),
  rating: integer("rating").notNull(),
  body: text("body").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("reviews_user_note_uq").on(t.userId, t.noteId),
  index("reviews_note_idx").on(t.noteId),
  check("reviews_rating_range", sql`${t.rating} between 1 and 5`),
]);

export const comments = pgTable("comments", {
  id: serial("id").primaryKey(),
  userId: userId(),
  noteId: noteId(),
  // The comment this one answers. Replies are one level deep and go when it goes.
  parentId: integer("parent_id").references((): AnyPgColumn => comments.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: createdAt(),
  editedAt: timestamp("edited_at", { withTimezone: true }),
}, (t) => [index("comments_note_idx").on(t.noteId, t.createdAt), index("comments_user_idx").on(t.userId, t.createdAt), index("comments_parent_idx").on(t.parentId)]);

export const commentVotes = pgTable("comment_votes", {
  userId: userId(),
  commentId: integer("comment_id").notNull().references(() => comments.id, { onDelete: "cascade" }),
  value: integer("value").notNull(),
  device: text("device"),
}, (t) => [primaryKey({ columns: [t.userId, t.commentId] }), index("comment_votes_comment_idx").on(t.commentId), uniqueIndex("comment_votes_device_uq").on(t.device, t.commentId)]);

/** Votes by visitors without an account, one for each device. Exactly one of the two targets is set. */
export const guestVotes = pgTable("guest_votes", {
  id: serial("id").primaryKey(),
  device: text("device").notNull(),
  noteId: uuid("note_id").references(() => notes.id, { onDelete: "cascade" }),
  commentId: integer("comment_id").references(() => comments.id, { onDelete: "cascade" }),
  value: integer("value").notNull(),
}, (t) => [uniqueIndex("guest_votes_note_uq").on(t.noteId, t.device), uniqueIndex("guest_votes_comment_uq").on(t.commentId, t.device)]);

export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
  noteId: noteId(),
  commentId: integer("comment_id").references(() => comments.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  status: reportStatus("status").notNull().default("open"),
  createdAt: createdAt(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [index("reports_status_idx").on(t.status, t.createdAt)]);

export const adminActivities = pgTable("admin_activities", {
  id: serial("id").primaryKey(),
  adminId: uuid("admin_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  target: text("target").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: createdAt(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const pads = pgTable("pads", {
  slug: text("slug").primaryKey(),
  content: text("content").notNull().default(""),
  revision: integer("revision").notNull().default(0),
  writer: jsonb("writer").$type<Writer>(),
  /** Hash of the cookie of the browser that made a private page. */
  owner: text("owner"),
  /** The member who made it, when signed in. They own it on every device and can reset its PIN by email. */
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  /** Hash of the PIN that opens a page with a short name. */
  pin: text("pin"),
  /** The owner closed this address. Kept so it cannot be reused. */
  revoked: boolean("revoked").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

export const notesRelations = relations(notes, ({ one }) => ({
  owner: one(users, { fields: [notes.ownerId], references: [users.id] }),
}));

export const notebooks = pgTable("notebooks", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  universityId: integer("university_id").references(() => universities.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  pages: jsonb("pages").$type<NotebookPage[]>().notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("notebooks_owner_idx").on(t.ownerId), index("notebooks_updated_idx").on(t.updatedAt), index("notebooks_university_idx").on(t.universityId)]);

export const userActivities = pgTable("user_activities", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("user_activities_created_idx").on(t.createdAt), index("user_activities_user_idx").on(t.userId)]);

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: userId(),
  message: text("message").notNull(),
  link: text("link").notNull(),
  // Chooses the icon; actor is who did it, when someone did.
  kind: text("kind").notNull().default("info"),
  actor: text("actor").notNull().default(""),
  read: boolean("read").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);
