// Opening a saved sizing from a code typed elsewhere (home page, "Open saved"): the code travels to the
// sizing's page in this tab's session storage, not in the address, so it never lands in browser history,
// server logs or a copied link.

const key = (token: string) => `qs-open:${token}`;

export function handOffCode(token: string, code: string) {
  try {
    sessionStorage.setItem(key(token), code);
  } catch {
    // Storage blocked: the page will simply ask for the code.
  }
}

/** The code handed over for this sizing, read once. */
export function takeHandedOffCode(token: string): string {
  try {
    const code = sessionStorage.getItem(key(token)) ?? "";
    sessionStorage.removeItem(key(token));
    return code;
  } catch {
    return "";
  }
}
