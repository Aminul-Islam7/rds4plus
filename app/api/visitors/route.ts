import { NextRequest, NextResponse } from "next/server";

const UPSTASH_URL =
  process.env.UPSTASH_REDIS_REST_URL ||
  "https://hot-adder-124963.upstash.io";
const UPSTASH_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  "gQAAAAAAAegjAAIgcDE0NzU1Y2YzMTIzMzA0ZTgzYmUwNmFhZjZhZTcxMGZmYg";
const REDIS_KEY = "rds4plus:active_visitors";
const TOTAL_VISITS_KEY = "rds4plus:total_visits";
const INITIAL_TOTAL_VISITS = 4890;
const TIMEOUT_MS = 30 * 1000; // 30 seconds inactivity window

// In-memory fallback if Redis is unavailable
const localVisitors = new Map<string, number>();
let localTotalVisits = INITIAL_TOTAL_VISITS;

function pruneLocalVisitors(now: number) {
  for (const [id, ts] of localVisitors.entries()) {
    if (now - ts > TIMEOUT_MS) {
      localVisitors.delete(id);
    }
  }
}

async function handlePresence(
  visitorId: string | null,
  isLeaving = false,
  incrementTotal = false
): Promise<{ count: number; totalVisits: number }> {
  const now = Date.now();

  if (UPSTASH_URL && UPSTASH_TOKEN) {
    try {
      const commands: (string | number)[][] = [
        ["ZREMRANGEBYSCORE", REDIS_KEY, "0", now - TIMEOUT_MS],
      ];

      if (visitorId) {
        if (isLeaving) {
          commands.push(["ZREM", REDIS_KEY, visitorId]);
        } else {
          commands.push(["ZADD", REDIS_KEY, now, visitorId]);
        }
      }

      const zcardIdx = commands.length;
      commands.push(["ZCARD", REDIS_KEY]);
      commands.push(["EXPIRE", REDIS_KEY, 86400]);

      let totalVisitsIdx: number;
      if (incrementTotal && !isLeaving) {
        commands.push(["SET", TOTAL_VISITS_KEY, INITIAL_TOTAL_VISITS, "NX"]);
        totalVisitsIdx = commands.length;
        commands.push(["INCR", TOTAL_VISITS_KEY]);
      } else {
        commands.push(["SET", TOTAL_VISITS_KEY, INITIAL_TOTAL_VISITS, "NX"]);
        totalVisitsIdx = commands.length;
        commands.push(["GET", TOTAL_VISITS_KEY]);
      }

      const res = await fetch(`${UPSTASH_URL}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${UPSTASH_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(commands),
        cache: "no-store",
      });

      if (res.ok) {
        const results = await res.json();
        const count = results[zcardIdx]?.result;
        const rawTotal = results[totalVisitsIdx]?.result;
        const parsedTotal =
          typeof rawTotal === "number"
            ? rawTotal
            : typeof rawTotal === "string"
              ? parseInt(rawTotal, 10)
              : NaN;

        if (typeof count === "number") {
          return {
            count: Math.max(1, count),
            totalVisits: Number.isFinite(parsedTotal) ? parsedTotal : INITIAL_TOTAL_VISITS,
          };
        }
      }
    } catch (err) {
      console.warn("Upstash Redis presence check failed, using local fallback:", err);
    }
  }

  // Local in-memory fallback
  pruneLocalVisitors(now);
  if (visitorId) {
    if (isLeaving) {
      localVisitors.delete(visitorId);
    } else {
      localVisitors.set(visitorId, now);
    }
  }
  if (incrementTotal && !isLeaving) {
    localTotalVisits += 1;
  }
  return {
    count: Math.max(1, localVisitors.size),
    totalVisits: localTotalVisits,
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const { count, totalVisits } = await handlePresence(id, false, true);

  return NextResponse.json(
    { count, totalVisits },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const id = body.id || null;
    const isLeaving = body.action === "leave";
    const { count, totalVisits } = await handlePresence(id, isLeaving, false);

    return NextResponse.json(
      { count, totalVisits },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch {
    const { count, totalVisits } = await handlePresence(null, false, false);
    return NextResponse.json({ count, totalVisits });
  }
}
