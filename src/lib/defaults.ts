export const DEFAULT_TIME_RANGE = "1y";
export const DEFAULT_RESULTS_SIZE = 40;

// Bounds for /api/search pagination. maxResultWindow matches OpenSearch's default index.max_result_window.
export const SEARCH_LIMITS = {
  maxResultsSize: 1000,
  maxResultWindow: 10000,
  // Characters
  maxQueryLength: 1000,
  // Words and phrases in one query: each is a condition Postgres evaluates, on every message when
  // none of them narrows the search (a query of only negations)
  maxQueryTerms: 32,
} as const;

// Where /api/search runs: "postgres" (no other service needed) or "opensearch" (needs OPENSEARCH_*
// and the outbox worker to keep the index in sync)
export const SEARCH_BACKENDS = ["postgres", "opensearch"] as const;
export type SearchBackend = (typeof SEARCH_BACKENDS)[number];
export const DEFAULT_SEARCH_BACKEND: SearchBackend = "postgres";

export const POSTGRES_SEARCH = {
  // Matching messages returned per conversation, like the OpenSearch inner_hits size
  innerHitsSize: 5,
  // Totals are exact up to here, like OpenSearch's default track_total_hits
  trackTotalHits: 10000,
  // The list snippet, like the OpenSearch highlight's fragment_size and number_of_fragments
  snippet: { size: 90, count: 2 },
} as const;

// Characters of the first prompt a search summary carries: the list shows it on two lines
export const SUMMARY_PROMPT_LENGTH = 300;

// With the Postgres backend the app drains the outbox itself (only deleted conversations' images
// are left to clean up), so it polls far less often than the OpenSearch worker
export const IN_PROCESS_OUTBOX_POLL_INTERVAL_MS = 15000;

// UI and behavior defaults
export const BREAKPOINTS = {
  // Tailwind 'sm' breakpoint
  sm: 640,
  // Useful for max-width queries
  smMax: 639,
} as const;

export const MOBILE_MEDIA_QUERY = `(max-width: ${BREAKPOINTS.smMax}px)`;

export const SEARCH_BEHAVIOR_DEFAULTS = {
  // Minimum characters before auto-search; empty string still fetches latest
  minQueryLength: 3,
  // Debounce durations
  searchDebounceMs: 600,
  filterDebounceMs: 400,
} as const;

export const FILTERS_DEFAULTS = {
  timeRange: DEFAULT_TIME_RANGE,
  resultsSize: DEFAULT_RESULTS_SIZE,
} as const;

// Roles defaults used across the app
export const DEFAULT_ROLES = ["system", "user", "assistant", "tool"] as const;
export type Role = (typeof DEFAULT_ROLES)[number];

// Content-Security-Policy violation reports (src/lib/content-security-policy.ts, POST /api/csp-report)
export const CSP_REPORTS = {
  path: "/api/csp-report",
  // The name report-to uses and Reporting-Endpoints maps to the path
  endpointName: "csp-endpoint",
  // A report-to batch carries about 1 KB per violation
  maxBodyBytes: 64 * 1024,
  // The media types browsers send reports as (application/json: older WebKit). None is a CORS-safelisted
  // type, so another site's page can't post one without a preflight the proxy doesn't grant
  contentTypes: ["application/reports+json", "application/csp-report", "application/json"],
  // Violations logged from one request; a page breaking a rule in a loop sends more
  maxViolationsPerBatch: 50,
  // Report requests from all browsers together, per process: the endpoint needs no sign-in
  rateLimit: { interval: 10 * 60_000, allowedRequests: 600 },
} as const;
