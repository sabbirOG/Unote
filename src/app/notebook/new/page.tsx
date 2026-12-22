import type { Metadata } from "next";
import { NotebookEditor } from "@/components/notebook/editor";
import { getUser } from "@/server/auth";

export const metadata: Metadata = { title: "New notebook", robots: { index: false } };

export default async function NewNotebook() {
  const user = await getUser();
  return (
    <div className="container-page py-6">
      <h1 className="sr-only">New notebook</h1>
      <NotebookEditor id={null} signedIn={Boolean(user)} />
    </div>
  );
}
