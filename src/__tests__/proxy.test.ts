import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { auth } from "@/lib/auth";

jest.mock("@/lib/auth", () => ({
  auth: { api: { getSession: jest.fn() } },
}));

const getSession = auth.api.getSession as unknown as jest.Mock;

const FORGED_COOKIE = "better-auth.session_token=forged";
const VALID_SESSION = { session: { id: "session" }, user: { id: "user" } };

const request = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(`http://localhost:3000${path}`, init);

// NextResponse.next() carries this header; a redirect or a 401 does not
const passedThrough = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("proxy", () => {
  beforeEach(() => {
    getSession.mockReset();
    getSession.mockResolvedValue(null);
  });

  describe("API routes", () => {
    it.each([
      ["POST", "/api/search"],
      ["DELETE", "/api/search/some-id"],
    ])("rejects %s %s with a forged session cookie", async (method, path) => {
      const response = await proxy(request(path, { method, headers: { cookie: FORGED_COOKIE } }));

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Unauthorized" });
      expect(getSession).toHaveBeenCalled();
    });

    it("rejects a forged __Secure- session cookie", async () => {
      const response = await proxy(
        request("/api/search", { method: "POST", headers: { cookie: "__Secure-better-auth.session_token=forged" } }),
      );

      expect(response.status).toBe(401);
    });

    it("rejects a request with no credentials", async () => {
      const response = await proxy(request("/api/search", { method: "POST" }));

      expect(response.status).toBe(401);
    });

    it("rejects a session lookup that throws", async () => {
      getSession.mockRejectedValue(new Error("database down"));

      const response = await proxy(request("/api/search", { method: "POST", headers: { cookie: FORGED_COOKIE } }));

      expect(response.status).toBe(401);
    });

    it("lets a validated session through", async () => {
      getSession.mockResolvedValue(VALID_SESSION);

      const response = await proxy(request("/api/search", { method: "POST", headers: { cookie: FORGED_COOKIE } }));

      expect(passedThrough(response)).toBe(true);
    });

    // The proxy can't forward a refreshed cookie, so the lookup must not write a refresh
    it.each(["/api/search", "/"])("checks the session for %s without refreshing it", async (path) => {
      getSession.mockResolvedValue(VALID_SESSION);

      await proxy(request(path, { headers: { cookie: FORGED_COOKIE } }));

      expect(getSession).toHaveBeenCalledWith(expect.objectContaining({ query: { disableRefresh: true } }));
    });

    it("lets the configured API key through without a session lookup", async () => {
      const response = await proxy(
        request("/api/search", { method: "POST", headers: { "X-Prompt-Keeper-API-Key": "test-api-key" } }),
      );

      expect(passedThrough(response)).toBe(true);
      expect(getSession).not.toHaveBeenCalled();
    });

    it("never accepts the .env.example placeholder API key", async () => {
      const configured = process.env.PROMPT_KEEPER_API_KEY;
      process.env.PROMPT_KEEPER_API_KEY = "change-me";
      try {
        const response = await proxy(
          request("/api/search", { method: "POST", headers: { "X-Prompt-Keeper-API-Key": "change-me" } }),
        );

        expect(response.status).toBe(401);
      } finally {
        process.env.PROMPT_KEEPER_API_KEY = configured;
      }
    });

    it("rejects a wrong API key", async () => {
      const response = await proxy(
        request("/api/search", { method: "POST", headers: { "X-Prompt-Keeper-API-Key": "test-api-kez" } }),
      );

      expect(response.status).toBe(401);
    });

    it.each(["/api/chat/completions", "/api/completions", "/api/models"])(
      "passes LiteLLM route %s through for LiteLLM to authenticate",
      async (path) => {
        const response = await proxy(request(path, { method: "POST" }));

        expect(passedThrough(response)).toBe(true);
        expect(getSession).not.toHaveBeenCalled();
      },
    );

    it.each(["/api/auth/sign-in/email", "/api/healthz", "/api/readyz", "/api/livez", "/api/csp-report"])(
      "keeps public path %s public",
      async (path) => {
        const response = await proxy(request(path));

        expect(passedThrough(response)).toBe(true);
      },
    );

    it("does not treat /api/auth-prefixed lookalikes as public", async () => {
      const response = await proxy(request("/api/authx", { headers: { cookie: FORGED_COOKIE } }));

      expect(response.status).toBe(401);
    });

    it("answers preflight requests without authentication", async () => {
      const response = await proxy(request("/api/search", { method: "OPTIONS" }));

      expect(passedThrough(response)).toBe(true);
    });
  });

  describe("CORS", () => {
    const configured = process.env.CORS_ORIGIN;

    afterEach(() => {
      if (configured === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = configured;
    });

    const allowedOrigin = async (corsOrigin: string | undefined, origin: string) => {
      if (corsOrigin === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = corsOrigin;
      const response = await proxy(request("/api/healthz", { headers: { Origin: origin } }));
      return response.headers.get("access-control-allow-origin");
    };

    it.each([
      ["https://example.com", "https://example.com"],
      ["https://example.com/", "https://example.com"],
      ["https://example.com:443", "https://example.com"],
      ["https://other.test, http://localhost:5173", "http://localhost:5173"],
      // Desktop apps and browser extensions send their own scheme
      ["https://other.test, app://obsidian.md", "app://obsidian.md"],
    ])("with CORS_ORIGIN=%s allows %s", async (corsOrigin, origin) => {
      expect(await allowedOrigin(corsOrigin, origin)).toBe(origin);
    });

    it.each([
      ["https://example.com", "https://evilexample.com"],
      ["https://example.com", "https://example.com.evil.net"],
      ["https://example.com", "https://sub.example.com"],
      ["https://example.com", "http://example.com"],
      ["https://example.com", "https://example.com:8443"],
      // Entries without a scheme used to match any origin ending with them
      ["example.com", "https://evilexample.com"],
      ["example.com", "https://example.com"],
      // Parses as a URL with the opaque origin "null", which a sandboxed page sends
      ["localhost:3000", "null"],
      ["*", "https://example.com"],
      ["", "https://example.com"],
      [undefined, "https://example.com"],
    ])("with CORS_ORIGIN=%s does not allow %s", async (corsOrigin, origin) => {
      expect(await allowedOrigin(corsOrigin, origin)).toBeNull();
    });
  });

  describe("UI routes", () => {
    it.each(["/", "/?q=secret"])("redirects %s to /login with a forged session cookie", async (path) => {
      const response = await proxy(request(path, { headers: { cookie: FORGED_COOKIE } }));

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    });

    it("redirects to /login without a cookie", async () => {
      const response = await proxy(request("/"));

      expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    });

    it("does not accept the API key in place of a session", async () => {
      const response = await proxy(request("/", { headers: { "X-Prompt-Keeper-API-Key": "test-api-key" } }));

      expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    });

    it("renders for a validated session", async () => {
      getSession.mockResolvedValue(VALID_SESSION);

      const response = await proxy(request("/", { headers: { cookie: FORGED_COOKIE } }));

      expect(passedThrough(response)).toBe(true);
    });

    it("keeps /login public", async () => {
      const response = await proxy(request("/login"));

      expect(passedThrough(response)).toBe(true);
      expect(getSession).not.toHaveBeenCalled();
    });

    it("sends the report-only CSP and its reporting endpoint", async () => {
      const response = await proxy(request("/login"));

      expect(response.headers.get("content-security-policy-report-only")).toContain(
        "report-uri /api/csp-report; report-to csp-endpoint",
      );
      expect(response.headers.get("content-security-policy")).toBeNull();
      expect(response.headers.get("reporting-endpoints")).toBe('csp-endpoint="/api/csp-report"');
    });
  });
});
