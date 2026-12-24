/** The parsed URL when it is an absolute http(s) one, else null (javascript:, data:, a relative path, junk). */
export function parseHttpUrl(value: string): URL | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}
