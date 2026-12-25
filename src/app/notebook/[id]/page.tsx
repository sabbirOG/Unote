import { eq } from "drizzle-orm";
import { Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { ConfirmAction } from "@/components/confirm";
import { Breadcrumbs } from "@/components/seo";
import { DownloadNotebook } from "@/components/notebook/downloads";
import { NotebookEditor } from "@/components/notebook/editor";
import { PagePreview } from "@/components/notebook/preview";
import { db, schema } from "@/db";
import { pageMeta } from "@/lib/seo";
import { plural } from "@/lib/utils";
import { deleteNotebook } from "@/server/actions/notebook";
import { getUser } from "@/server/auth";

const { notebooks, profiles, users } = schema;

const load = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db
    .select({ id: notebooks.id, ownerId: notebooks.ownerId, title: notebooks.title, pages: notebooks.pages, updatedAt: notebooks.updatedAt, author: profiles.displayName, username: profiles.username, status: users.status })
    .from(notebooks)
    .innerJoin(profiles, eq(profiles.userId, notebooks.ownerId))
    .innerJoin(users, eq(users.id, notebooks.ownerId))
    .where(eq(notebooks.id, id));
  return row ?? null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const book = await load((await params).id);
  if (!book) return { title: "Notebook", robots: { index: false } };
  const typed = book.pages.flat().flatMap((item) => ("text" in item && typeof item.text === "string" ? [item.text] : [])).join(" ");
  return pageMeta({ title: `${book.title} — notebook`, description: `A ${book.pages.length}-page notebook by ${book.author}. ${typed}`, path: `/notebook/${book.id}`, type: "article" });
}

export default async function NotebookPage({ params }: { params: Promise<{ id: string }> }) {
  const book = await load((await params).id);
  if (!book) notFound();
  const user = await getUser();
  const owner = user?.id === book.ownerId;
  const remove = (owner || user?.role === "admin") && (
    <ConfirmAction action={deleteNotebook} fields={{ id: book.id }} trigger={<><Trash2 className="size-4" />Delete</>} triggerClassName="btn btn-danger"
      title="Delete this notebook?" description="It is removed from the site for everyone." confirmLabel="Delete notebook" />
  );

  return (
    <div className="container-page py-6">
      <Breadcrumbs trail={[{ name: "Notebooks", href: "/notebook" }, { name: book.title, href: `/notebook/${book.id}` }]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold break-words">{book.title}</h1>
          <p className="text-sm text-muted">By {book.status === "active" ? <Link href={`/u/${book.username}`} className="link">{book.author}</Link> : book.author} · {plural(book.pages.length, "page")}</p>
        </div>
        <div className="flex gap-2">
          {!owner && <DownloadNotebook pages={book.pages} title={book.title} />}
          {remove}
        </div>
      </div>
      <div className="mt-5">
        {owner ? <NotebookEditor key={book.id} id={book.id} initialTitle={book.title} initialPages={book.pages} version={book.updatedAt.getTime()} signedIn /> : (
          <div className="mx-auto max-w-3xl space-y-4">
            {book.pages.map((page, i) => <div key={i} className="overflow-hidden rounded-lg border border-line"><PagePreview page={page} label={`Page ${i + 1}`} /></div>)}
          </div>
        )}
      </div>
    </div>
  );
}
