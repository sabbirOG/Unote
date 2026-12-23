import "@fontsource-variable/arimo";
import "@fontsource-variable/caveat";
import "@fontsource-variable/dancing-script";
import "@fontsource-variable/gelasio";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/lora";
import "@fontsource-variable/noto-sans-bengali";
import "@fontsource-variable/noto-serif-bengali";
import "@fontsource-variable/nunito";
import "@fontsource-variable/oswald";
import "@fontsource-variable/playfair-display";
import "@fontsource/anton";
import "@fontsource/architects-daughter";
import "@fontsource/atma";
import "@fontsource/comic-neue";
import "@fontsource/cousine";
import "@fontsource/galada";
import "@fontsource/gochi-hand";
import "@fontsource/hind-siliguri";
import "@fontsource/homemade-apple";
import "@fontsource/indie-flower";
import "@fontsource/kalam";
import "@fontsource/pacifico";
import "@fontsource/patrick-hand";
import "@fontsource/permanent-marker";
import "@fontsource/reenie-beanie";
import "@fontsource/shadows-into-light";
import "@fontsource/tinos";
import type { FontId, TextItem } from "@/lib/notebook";

// All free to use and shipped with the site, so a page looks the same on every device. Each file downloads
// only when it is shown. Bangla letters missing from a font come from Noto Bengali.
const sans = '"Noto Sans Bengali Variable", sans-serif';
const serif = '"Noto Serif Bengali Variable", serif';
export const FONTS: Record<FontId, { group: string; label: string; stack: string }> = {
  caveat: { group: "Handwriting", label: "Caveat", stack: `"Caveat Variable", ${sans}` },
  patrick: { group: "Handwriting", label: "Patrick Hand", stack: `"Patrick Hand", ${sans}` },
  kalam: { group: "Handwriting", label: "Kalam", stack: `"Kalam", ${sans}` },
  indie: { group: "Handwriting", label: "Indie Flower", stack: `"Indie Flower", ${sans}` },
  shadows: { group: "Handwriting", label: "Shadows Into Light", stack: `"Shadows Into Light", ${sans}` },
  gochi: { group: "Handwriting", label: "Gochi Hand", stack: `"Gochi Hand", ${sans}` },
  architect: { group: "Handwriting", label: "Architects Daughter", stack: `"Architects Daughter", ${sans}` },
  reenie: { group: "Handwriting", label: "Reenie Beanie", stack: `"Reenie Beanie", ${sans}` },
  apple: { group: "Handwriting", label: "Homemade Apple", stack: `"Homemade Apple", ${sans}` },
  dancing: { group: "Handwriting", label: "Dancing Script", stack: `"Dancing Script Variable", ${sans}` },
  marker: { group: "Handwriting", label: "Permanent Marker", stack: `"Permanent Marker", ${sans}` },
  inter: { group: "Clean", label: "Inter", stack: `"Inter Variable", ${sans}` },
  nunito: { group: "Clean", label: "Nunito", stack: `"Nunito Variable", ${sans}` },
  arimo: { group: "Clean", label: "Arimo (like Arial)", stack: `"Arimo Variable", ${sans}` },
  comic: { group: "Clean", label: "Comic Neue (like Comic Sans)", stack: `"Comic Neue", ${sans}` },
  tinos: { group: "Classic", label: "Tinos (like Times New Roman)", stack: `"Tinos", ${serif}` },
  gelasio: { group: "Classic", label: "Gelasio (like Georgia)", stack: `"Gelasio Variable", ${serif}` },
  lora: { group: "Classic", label: "Lora", stack: `"Lora Variable", ${serif}` },
  fraunces: { group: "Classic", label: "Fraunces", stack: `"Fraunces Variable", ${serif}` },
  playfair: { group: "Classic", label: "Playfair Display", stack: `"Playfair Display Variable", ${serif}` },
  anton: { group: "Headlines", label: "Anton (like Impact)", stack: `"Anton", ${sans}` },
  oswald: { group: "Headlines", label: "Oswald", stack: `"Oswald Variable", ${sans}` },
  pacifico: { group: "Headlines", label: "Pacifico", stack: `"Pacifico", ${sans}` },
  mono: { group: "Typewriter", label: "JetBrains Mono", stack: `"JetBrains Mono Variable", ${sans}` },
  cousine: { group: "Typewriter", label: "Cousine (like Courier New)", stack: `"Cousine", ${sans}` },
  "bangla-sans": { group: "বাংলা", label: "Noto Sans Bangla", stack: `${sans}` },
  "bangla-serif": { group: "বাংলা", label: "Noto Serif Bangla", stack: `${serif}` },
  siliguri: { group: "বাংলা", label: "Hind Siliguri", stack: `"Hind Siliguri", ${sans}` },
  atma: { group: "বাংলা", label: "Atma", stack: `"Atma", ${sans}` },
  galada: { group: "বাংলা", label: "Galada", stack: `"Galada", ${sans}` },
};
export const CODE_STACK = FONTS.mono.stack;

export const textStack = (item: Pick<TextItem, "font">) => FONTS[item.font ?? "inter"].stack;
export const textFont = (item: Pick<TextItem, "font" | "bold" | "italic" | "size">) =>
  `${item.italic ? "italic " : ""}${item.bold ? 700 : 400} ${item.size}px ${textStack(item)}`;
