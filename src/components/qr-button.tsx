"use client";

import { QrCode } from "lucide-react";
import { useState } from "react";
import { encode } from "uqr";
import { Dialog } from "./dialog";

/**
 * Shows this page's address as a QR code, drawn on the device so the link is sent nowhere.
 * `secret` goes in the part after #, which browsers never send to a server.
 */
export function QrButton({ secret }: { secret?: string }) {
  const [url, setUrl] = useState("");
  const code = url ? encode(secret ? `${url}#k=${secret}` : url, { border: 2 }) : null;
  return (
    <Dialog trigger={<><QrCode className="size-4" />QR code</>} title="Open on another device" description={secret ? "Scan this with a phone or tablet camera. It opens the page without the PIN, so show it only to people you trust." : "Scan this with a phone or tablet camera."}
      onOpen={() => setUrl(window.location.href.split(/[?#]/)[0])}>
      {code && (
        <>
          <svg viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label="QR code for this page" shapeRendering="crispEdges" className="mx-auto w-full max-w-72 rounded-2xl bg-white">
            <path fill="#000" d={code.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("")} />
          </svg>
          <p className="mt-3 text-center text-xs break-all text-muted">{url}</p>
        </>
      )}
    </Dialog>
  );
}
