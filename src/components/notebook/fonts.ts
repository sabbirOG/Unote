import "@fontsource-variable/caveat";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/lora";
import "@fontsource-variable/noto-sans-bengali";
import "@fontsource-variable/noto-serif-bengali";
import "@fontsource-variable/nunito";
import "@fontsource/patrick-hand";
import type { FontId, TextItem } from "@/lib/notebook";

// Files download only when a page uses them. Bangla letters missing from a font fall back to Noto Bengali.
const bangla = '"Noto Sans Bengali Variable", sans-serif';
export const FONTS: Record<FontId, { label: string; stack: string }> = {
  inter: { label: "Inter", stack: `"Inter Variable", ${bangla}` },
  nunito: { label: "Nunito", stack: `"Nunito Variable", ${bangla}` },
  lora: { label: "Lora", stack: `"Lora Variable", "Noto Serif Bengali Variable", serif` },
  fraunces: { label: "Fraunces", stack: `"Fraunces Variable", "Noto Serif Bengali Variable", serif` },
  caveat: { label: "Caveat (handwriting)", stack: `"Caveat Variable", ${bangla}` },
  patrick: { label: "Patrick Hand (handwriting)", stack: `"Patrick Hand", ${bangla}` },
  mono: { label: "JetBrains Mono", stack: `"JetBrains Mono Variable", ${bangla}` },
  "bangla-sans": { label: "Noto Sans Bangla", stack: bangla },
  "bangla-serif": { label: "Noto Serif Bangla", stack: `"Noto Serif Bengali Variable", serif` },
};
export const CODE_STACK = FONTS.mono.stack;

export const textStack = (item: Pick<TextItem, "font">) => FONTS[item.font ?? "inter"].stack;
export const textFont = (item: Pick<TextItem, "font" | "bold" | "italic" | "size">) =>
  `${item.italic ? "italic " : ""}${item.bold ? 700 : 400} ${item.size}px ${textStack(item)}`;
