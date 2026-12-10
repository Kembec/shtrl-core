// Short codes come from the platform CSPRNG; rejection sampling keeps every symbol equally likely.

const ALPHABET = "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_PATTERN = new RegExp(`^[${ALPHABET}]{6,16}$`);

export function generateCode(length: number, random: (bytes: Uint8Array) => void = fillRandom): string {
  const limit = 256 - (256 % ALPHABET.length);
  let code = "";
  const buffer = new Uint8Array(length * 2);
  while (code.length < length) {
    random(buffer);
    for (const byte of buffer) {
      if (byte >= limit) continue;
      code += ALPHABET[byte % ALPHABET.length];
      if (code.length === length) break;
    }
  }
  return code;
}

export function isValidCode(code: string): boolean {
  return CODE_PATTERN.test(code);
}

function fillRandom(bytes: Uint8Array): void {
  crypto.getRandomValues(bytes);
}
