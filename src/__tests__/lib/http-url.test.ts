import { parseHttpUrl } from "@/lib/http-url";

describe("parseHttpUrl", () => {
  it.each(["https://example.com/page?q=1", "http://localhost:3000", "HTTPS://EXAMPLE.COM"])("parses %s", (value) => {
    expect(parseHttpUrl(value)?.href).toBe(new URL(value).href);
  });

  it.each([
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "example.com",
    "localhost:3000",
    "//example.com",
    "/relative",
    "*",
    "null",
    "",
  ])("rejects %j", (value) => {
    expect(parseHttpUrl(value)).toBeNull();
  });
});
