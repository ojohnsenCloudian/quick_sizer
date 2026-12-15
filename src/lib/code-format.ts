// Access codes for saved sizings. Client-safe: no server imports.
//
// Share code: 6 digits, opens a sizing read-only ("482913").
// Edit code:  8 characters starting with a letter, written as two groups ("K7MQ-4QXZ"). Older sizings
//             still have 6-digit edit codes, which keep working.
// Letters and digits that look alike (0/O, 1/I/L) are left out, so a code read aloud or copied by hand
// comes through intact.

export const EDIT_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const EDIT_ALPHABET = `23456789${EDIT_LETTERS}`;
export const EDIT_CODE_LENGTH = 8;

/**
 * What someone typed or pasted, cleaned up: upper case, no spaces or dashes. A code that starts with a
 * digit is a 6-digit code; one that starts with a letter is an edit code.
 */
export function cleanCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (!s) return "";
  return /^\d/.test(s) ? s.replace(/\D/g, "").slice(0, 6) : s.slice(0, EDIT_CODE_LENGTH);
}

/** "digits" for a full 6-digit code, "edit" for a full new-style edit code, null while incomplete or invalid. */
export function codeKind(clean: string): "digits" | "edit" | null {
  if (/^\d{6}$/.test(clean)) return "digits";
  if (clean.length === EDIT_CODE_LENGTH && EDIT_LETTERS.includes(clean[0]) && [...clean].every((c) => EDIT_ALPHABET.includes(c)))
    return "edit";
  return null;
}

/** How a code is shown: "482913", or "K7MQ-4QXZ" (also while it's being typed). */
export function formatCode(clean: string): string {
  return /^[A-Z]/.test(clean) && clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

/** Characters still needed before a partly typed code is complete. */
export function codeRemaining(clean: string): number {
  if (!clean) return 6;
  return /^\d/.test(clean) ? 6 - clean.length : EDIT_CODE_LENGTH - clean.length;
}
