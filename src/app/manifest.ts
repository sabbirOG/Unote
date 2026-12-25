import type { MetadataRoute } from "next";

/** Lets phones add the site to the home screen, which iPhones need before they allow notifications. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NotesforNotes",
    short_name: "NotesforNotes",
    description: "Find, preview and share academic notes.",
    start_url: "/",
    display: "standalone",
    background_color: "#fff5d1",
    theme_color: "#fff5d1",
    icons: [192, 512].flatMap((n) => (["any", "maskable"] as const).map((purpose) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose }))),
  };
}
