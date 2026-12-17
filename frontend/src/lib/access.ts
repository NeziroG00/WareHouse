/**
 * كلمة فتح البرنامج: تُتحقق بـ PBKDF2-SHA256 مع ملح، ولا تُخزَّن الكلمة نفسها.
 * ملاحظة: هذا حاجز للواجهة، وليس تشفيراً لقاعدة البيانات.
 */
const SALT_HEX = "9c10e301c629d5142cdec9df72555ca3";
const HASH_HEX = "29be6539c4310ddc1e15bebbe5561375da7114762cc1be9788df486a13d9652d";
const ITERATIONS = 200000;

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function checkOpenPassword(password: string): Promise<boolean> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromHex(SALT_HEX), iterations: ITERATIONS },
    key,
    256,
  );
  return toHex(new Uint8Array(bits)) === HASH_HEX;
}
