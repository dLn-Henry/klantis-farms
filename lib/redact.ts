// Error text may quote what someone typed. Strip the obvious personal data and secrets before storing it.
export function redact(text: string): string {
  return text
    .replace(/[^\s@"'()<>]+@[^\s@"'()<>]+\.[a-z]{2,}/gi, "[email]")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[token]")
    .replace(/\b(sk|pk|sb_secret|sb_publishable)_[A-Za-z0-9_-]{8,}/g, "[key]")
    .replace(/\+?\d[\d ()-]{7,}\d/g, "[number]")
    .slice(0, 500);
}
