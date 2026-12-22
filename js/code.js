// Invite codes. Characters that look alike (0/O, 1/I/L, U/V) are left out.

export const ALPHABET = 'ABCDEFGHJKMNPQRSTWXYZ23456789';
export const CODE_LENGTH = 5;

export function createCode() {
  let code = '';
  while (code.length < CODE_LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // Skipping the uneven rest keeps all characters equally likely.
    if (byte < 256 - (256 % ALPHABET.length)) code += ALPHABET[byte % ALPHABET.length];
  }
  return code;
}

/** Accepts what people type or paste: lower case, spaces, a whole invite link. */
export function readCode(text) {
  const input = String(text ?? '');
  const fromLink = input.includes('#') ? input.slice(input.lastIndexOf('#') + 1) : input;
  return fromLink.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export function isCode(code) {
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));
}

export function inviteLink(code, base = location.href) {
  const url = new URL(base);
  url.search = '';
  url.hash = code;
  return url.href;
}

export function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
