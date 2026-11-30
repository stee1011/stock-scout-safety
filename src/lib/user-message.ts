export function userFacingError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message && !/^(error|undefined|null)$/i.test(error.message)) {
    const text = error.message.trim();
    if (text && !text.includes(" at ") && text.length < 180) return text;
  }
  return fallback;
}
