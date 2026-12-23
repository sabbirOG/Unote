"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { logUser } from "../activity";
import { getUser } from "../auth";
import { joinUniversity, universityExists } from "../universities";
import { parse } from "./shared";

const optionalId = z.preprocess((v) => (v ? Number(v) : null), z.number().int().positive().nullable());

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return { error: "Please sign in again." };
  const { data, error } = parse(z.object({
    displayName: z.string().trim().min(2, "Enter your name").max(60),
    bio: z.string().trim().max(300),
    universityId: optionalId,
    departmentId: optionalId,
  }), form);
  if (error) return error;
  if (data.universityId && !(await universityExists(data.universityId))) return { error: "Choose your university from the list." };
  if (data.universityId && !user.universityId) await joinUniversity(user.id, data.universityId);
  await db.update(schema.profiles).set(data).where(eq(schema.profiles.userId, user.id));
  await logUser(user.id, "profile.update");
  revalidatePath("/", "layout");
  return { ok: "Profile updated." };
}
