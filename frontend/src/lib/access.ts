import { api } from "@/lib/api";

/**
 * كلمة فتح البرنامج: تُتحقق بـ PBKDF2-SHA256 مع ملح، ولا تُخزَّن الكلمة نفسها.
 * القيمة الافتراضية مضمّنة (كلمة 0000)، وإن غيّرها الوضع الإداري تُحفظ بصمتها الجديدة
 * في ملف الإعدادات. ملاحظة: هذا حاجز للواجهة، وليس تشفيراً لقاعدة البيانات.
 */
const DEFAULT_SALT = "9c10e301c629d5142cdec9df72555ca3";
const DEFAULT_HASH = "29be6539c4310ddc1e15bebbe5561375da7114762cc1be9788df486a13d9652d";
const ITERATIONS = 200000;

type Creds = { salt: string; hash: string };

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function derive(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations: ITERATIONS },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

async function readAll(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await api.backup.uiPrefs()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function loadCreds(): Promise<Creds> {
  const c = (await readAll()).access as Partial<Creds> | undefined;
  return c?.salt && c?.hash ? { salt: c.salt, hash: c.hash } : { salt: DEFAULT_SALT, hash: DEFAULT_HASH };
}

export interface AccessFlags {
  /** هل تُطلب كلمة الفتح عند تشغيل البرنامج؟ الافتراضي: لا */
  required: boolean;
  /** الوضع الصامت للوضع الإداري: يكتب المستخدم الرقم ثم Ctrl+Enter دون نافذة */
  silent: boolean;
}

export async function loadAccessFlags(): Promise<AccessFlags> {
  const c = ((await readAll()).access ?? {}) as Partial<AccessFlags>;
  return { required: c.required === true, silent: c.silent === true };
}

export async function saveAccessFlags(patch: Partial<AccessFlags>): Promise<void> {
  const all = await readAll();
  const cur = (all.access ?? {}) as Record<string, unknown>;
  await api.backup.setUIPrefs(JSON.stringify({ ...all, access: { ...cur, ...patch } }));
  window.dispatchEvent(new Event("access:changed"));
}

export async function checkOpenPassword(password: string): Promise<boolean> {
  const c = await loadCreds();
  return (await derive(password, c.salt)) === c.hash;
}

/** يغيّر كلمة الفتح بعد التحقق من الكلمة الحالية (يُستدعى من الوضع الإداري فقط). */
export async function setOpenPassword(current: string, next: string): Promise<void> {
  if (!(await checkOpenPassword(current))) throw new Error("الكلمة الحالية غير صحيحة");
  if (next.length < 4 || next.length > 32) throw new Error("طول كلمة الفتح بين 4 و32 حرفاً");
  if (next === current) throw new Error("الكلمة الجديدة يجب أن تختلف عن الحالية");
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await derive(next, salt);
  const all = await readAll();
  const cur = (all.access ?? {}) as Record<string, unknown>;
  await api.backup.setUIPrefs(JSON.stringify({ ...all, access: { ...cur, salt, hash } }));
}
