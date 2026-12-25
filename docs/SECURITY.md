# Threat model

This document says what Prompt Keeper protects, from whom, and which risks we accept. It is for the people and
the AI agents who work in this repo. Use it to judge a change: be strict about what is listed here, and do not
add friction for what is not.

To report a vulnerability, follow the root `SECURITY.md`: a private security advisory, never a public
issue. "I infer" marks what was
not confirmed in code or configuration. Paths starting with `infra:` are in the maintainer's private
infrastructure repo, under the cluster's directory. **This repo and its docs site are public**
(`.github/workflows/docs.yml` publishes `docs/`): never write a hostname, an address or an unfixed exploitable
bug here.

## 1. What we protect

Prompt Keeper is a proxy in front of LiteLLM. It forwards each chat completion, stores the whole conversation
in Postgres and its images in S3, and serves a UI to search them (`src/app/api/chat/completions/route.ts`,
`src/app/api/search/route.ts`).

Ranked, most important first:

1. **The stored conversations.** Prompts, replies, tool calls and images. They can hold anything a user
   pasted, passwords included. The app does not encrypt or redact them (`prisma/schema.prisma`).
2. **Credentials.** The callers' LiteLLM keys (they spend money), `PROMPT_KEEPER_API_KEY` (it reads and
   deletes everything), the database URL, the S3 key, user passwords and sessions (`.env.example`,
   `src/lib/request-auth.ts`).
3. **The release pipeline.** A push to `main` publishes a release, and a push to `develop` the `:dev` images
   (`.github/workflows/ci.yml`). Self-hosters run the releases, and our cluster installs a new one by itself
   (`infra:apps/prompt-keeper/app/image.yaml`).
4. **The database's integrity.** Postgres is the only source of truth
   (`docs/adr/0002-search-runs-on-postgres.md`).
5. **The cluster around the app.** It shares its Postgres server and its LiteLLM with other apps
   (`infra:apps/prompt-keeper/README.md`).
6. **Availability**, last: an outage stops LLM calls, but leaks nothing.

## 2. Who can reach it

### Our deployment

- **Private network and VPN only.** The route is `lanOnly`
  (`infra:infrastructure/envoy-gateway/app/values-edge.yaml`): the gateway refuses clients outside the private
  ranges. The app is not published on the internet.
- **The network is not the login.** Other people and devices share that network. The app's own authentication
  is what protects the conversations.
- **In the cluster**, a default-deny NetworkPolicy admits only the gateway and Open WebUI. The app may reach
  DNS, Postgres, LiteLLM, S3 and public HTTPS (`infra:apps/prompt-keeper/app/networkpolicies.yaml`).
- **The pod** runs as non-root, with a read-only filesystem, no capabilities and no Kubernetes token
  (`infra:apps/prompt-keeper/app/helmrelease.yaml`).
- **Users:** sign-up is closed (`ENABLE_SIGNUP: "false"`, same file). I infer one person uses the UI. LLM
  clients all send the same LiteLLM key (`infra:apps/prompt-keeper/README.md`).
- **There is no MCP endpoint**: no route under `src/app/api/` serves one.

### What the project promises self-hosters

- Reading or deleting a conversation takes a valid session or the API key.
- After the first account, sign-up is closed unless `ENABLE_SIGNUP=true` (`src/lib/auth.ts`).
- `docker-compose.yml` publishes only the app's port on all interfaces. LiteLLM, MinIO and OpenSearch bind to
  `127.0.0.1`, and the bucket is private.
- The published images run as non-root and leave out `.env*` files (`.dockerignore`, `Dockerfile`, `Dockerfile.migrate`,
  `Dockerfile.outbox-worker`).

The self-hoster must replace every `change-me` value and create the first account (`README.md`). I infer they
must also do it before others can reach the app, and add a reverse proxy that does TLS and overwrites
`X-Forwarded-For`, which Better Auth's sign-in limit reads.

**Code in this repo must be safe for a self-hoster who exposes the app to the internet.**
"Ours is LAN only" is never a reason to weaken a default.

## 3. Attackers

| We design for | Because |
|---|---|
| Someone on the network with no credentials | They reach the login page and every public path |
| A holder of a LiteLLM key who has no account | They write conversations. They must not read, change or delete anyone else's |
| Hostile text in a conversation (a web page, a tool result, a model's reply) | It is stored, then rendered in the reader's signed-in browser |
| Another website open in the user's browser | It can send requests to the app |
| A poisoned dependency or GitHub Action | It would see every conversation and key |
| A pull request from a stranger | The repo is public, and CI runs its code |

| We do not design for | Because |
|---|---|
| One signed-in user against another | There are no roles or owners: every account reads and deletes everything (section 5) |
| Someone with root on the host, the cluster or the database | They already hold the data and the keys |
| LiteLLM or the LLM provider | They receive every prompt by design |
| Prompt injection against the calling LLM | We forward the body unchanged and run no tool. The client owns that risk |

## 4. Trust boundaries and controls

**Requests in** (`src/proxy.ts`, `src/lib/request-auth.ts`)
- Public paths: login, `/api/auth/*`, the three health probes, and CSP reports.
- `/api/chat/completions` and `/api/models` pass through without a check here. **LiteLLM authenticates them**,
  and only a successful reply is stored.
- Other API routes need the API key or a session checked in the database. The search and delete handlers check
  again with `requireAuth`, in case the proxy's matcher changes.
- The API key is compared in constant time. A value starting with `change-me` never works.
- No `Access-Control-Allow-Origin` is sent by default, so a browser lets no other origin read a reply.
  `CORS_ORIGIN` lists exact origins (`src/proxy.ts`): `*` or a bare host matches nothing. CORS is
  still not an access control: the API key or the session is.

**Accounts** (`src/lib/auth.ts`)
- Better Auth, with passwords and passkeys. New passwords are checked against known breaches, and the check
  fails closed (`docs/adr/0003-breached-password-check-fails-closed.md`).
- Better Auth's built-in rate limit is on in production (its documented default; nothing in `src/lib/auth.ts`
  changes it).

**Data from LLM clients is hostile** (`src/app/api/chat/completions/route.ts`)
- A continuation updates a conversation only if the SHA-256 of the caller's key matches, or if the row has no
  key recorded.
- Only PNG, JPEG, GIF or WebP with matching bytes reach S3. A client's `s3://` URL is refused. Search signs
  only keys under our own prefix, for one hour (`src/lib/image-types.ts`, `src/lib/s3.ts`).
- Markdown is sanitized, and remote images do not load (`src/components/search/markdown-content.tsx`,
  `src/lib/markdown.ts`).

**Search**
- Postgres: every value is a bound parameter of `Prisma.sql` (`src/lib/search/postgres.ts`). `src/` has no
  `$queryRawUnsafe`, `$executeRawUnsafe` or `Prisma.raw`.
- OpenSearch: user text goes in the `query` field of a JSON body, never into the structure
  (`src/lib/search/opensearch.ts`).
- Query length, terms, page size and depth are capped (`SEARCH_LIMITS`, `src/lib/defaults.ts`).

**Requests out:** the session cookie, our API key and proxy credentials are removed before LiteLLM sees the
request (`src/lib/litellm-headers.ts`). **Browser:** `nosniff`, `X-Frame-Options: DENY` and a referrer policy (`next.config.ts`). The
Content-Security-Policy only reports for now (`src/lib/content-security-policy.ts`).

**Supply chain**
- Actions are pinned to a commit and base images to a digest. Dependencies wait 7 days
  (`docs/adr/0004-dependencies-wait-seven-days.md`).
- Pull requests build images without secrets and never publish (`.github/workflows/ci.yml`).
- `security.yml` runs `npm audit`, CodeQL, and Trivy and Docker Scout on the app's `:latest` image. The image
  scans do not cover the migrate and outbox-worker images.
- **CodeQL blocks the merge**, and so the release: its pull request check fails on a new error or a high or
  critical security alert, and the maintainer's agents merge only on green CI. No ruleset enforces it:
  GitHub's code scanning rule also refuses the release job's direct push to `main`. `npm audit` and the
  image scans do not block: a new advisory with no fix would otherwise stop every release.
- `audit-fix.yml` is started by hand. The job that runs npm code has a read-only token. The built-in token
  opens its pull request, which starts no CI: close and reopen it to get CodeQL's check before the merge.

## 5. Accepted risks

These follow from how the app is built today. Do not raise them as findings, and do not add code against them,
unless Max decides otherwise:

- **Every account sees every conversation.** No per-user ownership, roles or sharing. This stays as it is.
- **LLM clients share one LiteLLM key.** A key per client needs a database for LiteLLM. Revisit if a client
  leaves Max's control.
- **The API key is all-powerful.** One key, no scopes, no expiry.
- **Conversations are stored in clear, secrets included.** Search needs the text.
- **Small disclosures.** `/api/readyz` tells anyone if search and LiteLLM are up. LiteLLM's error text reaches
  the caller. The caller-key hash has no salt (real keys are random).
- **A signed-in user can run slow searches.** The caps above are enough.
- **The CSP allows `'unsafe-inline'`.** Nonces would make every page render per request.
- **The CSP only reports.** It starts to block after one week with no report except browser extensions, as
  `README.md` says. Reports are logged at `warn`, so our deployment runs at `LOG_LEVEL: warn`
  (`infra:apps/prompt-keeper/app/helmrelease.yaml`).
- **Deleted conversations stay in our backups** until those expire (`infra:infrastructure/postgres/README.md`,
  30 days on the database's main backup).
- **A scanner finding in code we never run**, such as `npm` inside the base image or a development dependency.
  Update it in the routine run, not as an emergency.
- **The first visitor to a new install becomes its first user** (`src/lib/auth.ts`).

## 6. Rules for agents

**Do it without asking**, through a pull request with green CI and a review:
- Fix a vulnerability, tighten validation, add a security test.
- Update dependencies, Actions and base images within ADR 0004, its override for an urgent security fix
  included.
- Refactor auth, search or storage code when the controls in section 4 still hold and their tests still pass.
- Close a scanner alert that section 5 covers, with the reason.

**Ask Max first:**
- Make a route public, or remove or weaken an authentication check.
- Expose our deployment to the internet, or open sign-up on it.
- Send conversation content to a new third party (analytics, error tracking, another LLM).
- Delete stored conversations or images in bulk, or ship a migration that loses data.
- Rotate or replace a live secret: every client that uses it breaks.
- Give a workflow new secrets or wider write access, or publish images from unreviewed code.
- Publish a security advisory, or accept a new risk in section 5.

**Always:** never put a real conversation, key, cookie or password in a test, an issue, a commit or a log. If
a control in section 4 changes, update this file in the same pull request.
