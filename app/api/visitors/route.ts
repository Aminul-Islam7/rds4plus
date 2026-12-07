import { NextResponse } from "next/server";

const UPSTASH_URL =
  process.env.UPSTASH_REDIS_REST_URL ||
  "https://hot-adder-124963.upstash.io";
const UPSTASH_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  "gQAAAAAAAegjAAIgcDE0NzU1Y2YzMTIzMzA0ZTgzYmUwNmFhZjZhZTcxMGZmYg";
const TOTAL_VISITS_KEY = "rds4plus:total_visits";
const INITIAL_TOTAL_VISITS = 4890;

// In-memory fallback if Redis is unavailable
let localTotalVisits = INITIAL_TOTAL_VISITS;

async function incrementTotalVisits(): Promise<number> {
  if (UPSTASH_URL && UPSTASH_TOKEN) {
    try {
      const commands: (string | number)[][] = [
        ["SET", TOTAL_VISITS_KEY, INITIAL_TOTAL_VISITS, "NX"],
        ["INCR", TOTAL_VISITS_KEY],
      ];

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
        const rawTotal = results[1]?.result;
        const parsedTotal =
          typeof rawTotal === "number"
            ? rawTotal
            : typeof rawTotal === "string"
              ? parseInt(rawTotal, 10)
              : NaN;

        if (Number.isFinite(parsedTotal)) {
          return parsedTotal;
        }
      }
    } catch (err) {
      console.warn("Upstash Redis visit counter failed, using local fallback:", err);
    }
  }

  localTotalVisits += 1;
  return localTotalVisits;
}

export async function GET() {
  const totalVisits = await incrementTotalVisits();

  return NextResponse.json(
    { totalVisits },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}
