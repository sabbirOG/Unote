"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { markNotificationsRead } from "@/server/actions/notifications";

type Item = { id: number; message: string; link: string; read: boolean; date: string };

export function NotificationList({ items }: { items: Item[] }) {
  // Kept from the first render, so new ones stay highlighted while they are being read.
  const [shown] = useState(items);
  useEffect(() => {
    if (shown.some((i) => !i.read)) void markNotificationsRead();
  }, [shown]);

  return (
    <ul className="card divide-y divide-line overflow-hidden">
      {shown.map((i) => (
        <li key={i.id} className={cn(!i.read && "bg-brand-soft")}>
          <Link href={i.link} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm hover:bg-sunken">
            <span className={cn("min-w-0 break-words", !i.read && "font-semibold")}>{i.message}</span>
            <span className="text-muted">{i.date}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
