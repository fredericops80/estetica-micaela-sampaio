import type { Locale } from "@/i18n";

/** Copy that only exists in the 3D version. Move to the dictionaries once approved. */
export const livingCopy: Record<Locale, { hint: string; hintTouch: string; closing: [string, string]; closingText: string }> = {
  pt: {
    hint: "Passe a mão sobre a pele. Clique para deixar cair uma gota.",
    hintTouch: "Toque na pele para deixar cair uma gota.",
    closing: ["E do cuidado,", "também."],
    closingText: "A pele lembra-se de tudo. Comece hoje a dar-lhe boas memórias.",
  },
  en: {
    hint: "Run your hand over the skin. Click to let a drop fall.",
    hintTouch: "Tap the skin to let a drop fall.",
    closing: ["Including", "the care."],
    closingText: "Skin remembers everything. Start giving it good memories today.",
  },
};
