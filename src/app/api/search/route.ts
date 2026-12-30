import { NextRequest, NextResponse } from "next/server";
import { createLogger } from "@/lib/logger";
import { requireAuth } from "@/lib/request-auth";
import { isOpenSearchBackend } from "@/lib/search/backend";
import { searchOpenSearch } from "@/lib/search/opensearch";
import { searchPostgres } from "@/lib/search/postgres";
import { parseSearchRequest } from "@/lib/search/request";
import { signHitImages } from "@/lib/search/sign-images";
import { summarizeHit } from "@/lib/search/summary";

const log = createLogger("api:search");

export async function POST(req: NextRequest) {
  const unauthorized = await requireAuth(req);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const request = parseSearchRequest(body);
    if ("error" in request) {
      return NextResponse.json({ error: request.error }, { status: 400 });
    }

    const results = isOpenSearchBackend() ? await searchOpenSearch(request) : await searchPostgres(request);
    // The results list reads a summary of each conversation; anyone else gets the messages
    const hits = body.summary === true ? results.hits.map(summarizeHit) : results.hits;
    await signHitImages(hits);

    return NextResponse.json({
      hits: {
        hits: hits,
        total: results.total,
      },
      took: results.took,
    });
  } catch (error) {
    log.error(error, "[Search API Error]");
    return NextResponse.json(
      {
        hits: {
          hits: [],
          total: { value: 0 },
        },
        took: 0,
        error: "Search failed",
      },
      { status: 500 },
    );
  }
}
