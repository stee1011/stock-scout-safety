export function createOwnerMessage(text: string): string {
  return text.trim();
}

export function openWhatsApp(phone: string, message: string): boolean {
  const number = phone.replace(/[^\d]/g, "");
  if (!number || !message.trim()) return false;
  const url = `https://wa.me/${number}?text=${encodeURIComponent(message.trim())}`;
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  return opened !== null;
}