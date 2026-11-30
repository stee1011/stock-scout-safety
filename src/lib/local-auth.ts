import type { LocalUser, UserRole } from "@/db/types";

const PBKDF2_ITERATIONS = 120_000;

const WORKER_SECTIONS = [
  "dashboard",
  "inventory",
  "stock-in",
  "stock-out",
  "transactions",
  "reports",
  "messages",
  "scan",
  "item",
];

function encodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: toArrayBuffer(saltBytes), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return { hash: encodeBytes(new Uint8Array(derived)), salt: encodeBytes(saltBytes) };
}

export async function verifyPassword(password: string, user: LocalUser): Promise<boolean> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: toArrayBuffer(decodeBytes(user.passwordSalt)),
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    key,
    256,
  );
  const actual = new Uint8Array(derived);
  const expected = decodeBytes(user.passwordHash);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) {
    difference |= (actual[index] ?? 0) ^ (expected[index] ?? 0);
  }
  return difference === 0;
}

export function newSessionToken(): string {
  return encodeBytes(crypto.getRandomValues(new Uint8Array(32)));
}

export function canAccessSection(role: UserRole, section: string): boolean {
  if (role === "admin") return true;
  return WORKER_SECTIONS.includes(section);
}

export function canViewCosts(role: UserRole): boolean {
  return role === "admin";
}

export function isSensitiveMovementVisible(role: UserRole, movementUserId: string, currentUserId: string): boolean {
  return role === "admin" || movementUserId === currentUserId;
}

export function stockOutError(available: number, requested: number): string | null {
  if (!Number.isFinite(requested) || requested <= 0) return "Enter a quantity greater than zero.";
  if (requested > available) return `Only ${available} units are available.`;
  return null;
}

export function passwordPolicyError(password: string): string | null {
  if (password.length < 8) return "Use at least eight characters.";
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Include upper-case, lower-case, and numeric characters.";
  }
  return null;
}
