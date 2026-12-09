import { NextResponse } from "next/server";
import { parseBffJson } from "@/app/lib/bffParser";
import { CourseData, SemesterOption } from "@/app/types/course";
import { promises as fs } from "fs";
import path from "path";

// ─── Config ───────────────────────────────────────────────────────────────────
const RDS4_URL = "https://rds4.northsouth.edu/offered_courses";
const SEMESTERS_DIR = path.join(process.cwd(), "data", "semesters");

/** Server-side in-memory TTL cache (1 minute so scraper updates appear quickly) */
const CACHE_TTL_MS = 60 * 1000;

// ─── Cache State ──────────────────────────────────────────────────────────────
let cachedData: CourseData | null = null;
let cacheTimestamp = 0;
const archiveCache = new Map<string, CourseData>();

// ─── Semester Helpers ─────────────────────────────────────────────────────────
function toSemesterId(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function getSemesterHintFromName(name: string): string {
  // "Spring 2027" → "271", "Fall 2026" → "263", "Summer 2026" → "262"
  const match = name.match(/(Spring|Summer|Fall)\s+(\d{4})/i);
  if (!match) return "271";

  const yearCode = match[2].slice(2);
  const termMap: Record<string, string> = {
    spring: "1",
    summer: "2",
    fall: "3",
  };
  const termCode = termMap[match[1].toLowerCase()] || "1";
  return `${yearCode}${termCode}`;
}

function getSemesterSortKey(label: string): number {
  const match = label.match(/(Spring|Summer|Fall)\s+(\d{4})/i);
  if (!match) return 0;
  const year = parseInt(match[2], 10);
  const termOrder: Record<string, number> = { spring: 1, summer: 2, fall: 3 };
  return year * 10 + (termOrder[match[1].toLowerCase()] || 0);
}

async function getCurrentSemesterLabel(): Promise<string> {
  try {
    const luPath = path.join(process.cwd(), "data", "last_updated.json");
    const luRaw = await fs.readFile(luPath, "utf-8");
    const lu = JSON.parse(luRaw);
    if (lu?.semester) return String(lu.semester).trim();
  } catch {
    // ignore
  }
  return "Spring 2027";
}

async function getAvailableSemesters(currentLabel: string): Promise<SemesterOption[]> {
  const currentId = toSemesterId(currentLabel);
  const options: SemesterOption[] = [
    { id: currentId, label: currentLabel, isCurrent: true },
  ];

  try {
    const entries = await fs.readdir(SEMESTERS_DIR, { withFileTypes: true });
    const archived: SemesterOption[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const id = entry.name;
      if (id === currentId) continue;

      let label = id
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");

      try {
        const luPath = path.join(SEMESTERS_DIR, id, "last_updated.json");
        const luRaw = await fs.readFile(luPath, "utf-8");
        const lu = JSON.parse(luRaw);
        if (lu?.semester) label = String(lu.semester).trim();
      } catch {
        // fallback to formatted folder name
      }

      archived.push({ id, label, isCurrent: false });
    }

    archived.sort((a, b) => getSemesterSortKey(b.label) - getSemesterSortKey(a.label));
    options.push(...archived);
  } catch {
    // data/semesters directory may not exist
  }

  return options;
}

// ─── Archived Semester Loader ─────────────────────────────────────────────────
async function loadArchivedSemester(semesterId: string): Promise<CourseData> {
  if (!/^[a-z0-9-]+$/i.test(semesterId)) {
    throw new Error("Invalid semester identifier");
  }

  const cached = archiveCache.get(semesterId);
  if (cached) return cached;

  const dir = path.join(SEMESTERS_DIR, semesterId);
  const responsePath = path.join(dir, "response.json");
  const raw = await fs.readFile(responsePath, "utf-8");
  const localData = JSON.parse(raw);

  let localLu: Record<string, unknown> | null = null;
  try {
    const luRaw = await fs.readFile(path.join(dir, "last_updated.json"), "utf-8");
    localLu = JSON.parse(luRaw);
  } catch {
    // metadata optional
  }

  const semesterName =
    (typeof localLu?.semester === "string" && localLu.semester) ||
    semesterId
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");

  const updateTime =
    (typeof localLu?.scraped_at === "string" && localLu.scraped_at) ||
    (typeof localLu?.scraped_iso === "string" && localLu.scraped_iso) ||
    (typeof localLu?.synced_at === "string" && localLu.synced_at) ||
    undefined;

  const parsed = parseBffJson(
    localData,
    updateTime,
    getSemesterHintFromName(semesterName)
  );
  archiveCache.set(semesterId, parsed);
  return parsed;
}

// ─── Fallback: remote GitHub or bundled JSON (kept fresh by local daemon & Actions) ──
async function loadFallbackData(): Promise<CourseData> {
  let localData: unknown = null;
  let localLu: Record<string, unknown> | null = null;

  try {
    const filePath = path.join(process.cwd(), "data", "response.json");
    const raw = await fs.readFile(filePath, "utf-8");
    localData = JSON.parse(raw);

    const luPath = path.join(process.cwd(), "data", "last_updated.json");
    const luRaw = await fs.readFile(luPath, "utf-8");
    localLu = JSON.parse(luRaw);
  } catch {
    // Bundled files missing or error reading
  }

  // Check GitHub raw for newer scrape (important on Vercel between deployments)
  try {
    const ghLuRes = await fetch(
      `https://raw.githubusercontent.com/Aminul-Islam7/rds4plus/data/data/last_updated.json?_t=${Date.now()}`,
      {
        cache: "no-store",
        headers: { "User-Agent": "Mozilla/5.0 RDS4Plus" },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (ghLuRes.ok) {
      const ghLu = await ghLuRes.json();
      const ghIso = new Date(ghLu.scraped_iso || 0).getTime();
      const localIso = new Date((localLu?.scraped_iso as string) || 0).getTime();

      if (ghIso >= localIso || !localData) {
        const ghDataRes = await fetch(
          `https://raw.githubusercontent.com/Aminul-Islam7/rds4plus/data/data/response.json?_t=${Date.now()}`,
          {
            cache: "no-store",
            headers: { "User-Agent": "Mozilla/5.0 RDS4Plus" },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (ghDataRes.ok) {
          const ghData = await ghDataRes.json();
          const updateTime = ghLu?.scraped_at || ghLu?.scraped_iso || ghLu?.synced_at;
          const semHint = getSemesterHintFromName(ghLu?.semester || "Spring 2027");
          return parseBffJson(ghData, updateTime, semHint);
        }
      }
    }
  } catch (err) {
    console.warn("[courses] GitHub raw fetch error:", err);
  }

  if (localData && Array.isArray(localData)) {
    const updateTime =
      (localLu?.scraped_at as string) ||
      (localLu?.scraped_iso as string) ||
      (localLu?.synced_at as string);
    const semHint = getSemesterHintFromName((localLu?.semester as string) || "Spring 2027");
    return parseBffJson(localData, updateTime, semHint);
  }

  throw new Error("No course data available locally or from GitHub");
}

// ─── Parse courses from RDS4 HTML ─────────────────────────────────────────────
interface RDS4ParseResult {
  courses: Array<{
    Course: string;
    Section: string;
    Faculty: string;
    Time: string;
    Room: string;
    Seats: string;
    Semester: string;
    Prediction: string;
    Records: string;
  }>;
  lastSynced: string;
  semester: string;
}

function parseRDS4HTML(html: string): RDS4ParseResult {
  const courses: RDS4ParseResult["courses"] = [];

  const semesterMatch = html.match(
    /Offered Course List\s*(?:&mdash;|—)\s*(.+?)<\/h1>/i
  );
  const semester = semesterMatch ? semesterMatch[1].trim() : "";

  const syncMatch = html.match(/Last Synced:\s*(.+?)(?:\s*<|$)/im);
  const lastSynced = syncMatch ? syncMatch[1].trim() : "";

  const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) {
    throw new Error("Could not find <tbody> in RDS4 HTML");
  }

  const tbody = tbodyMatch[1];
  const rowRegex = /<tr>([\s\S]*?)<\/tr>/gi;
  let rowMatch;

  while ((rowMatch = rowRegex.exec(tbody)) !== null) {
    const rowHTML = rowMatch[1];
    const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    const cells: string[] = [];
    let tdMatch;

    while ((tdMatch = tdRegex.exec(rowHTML)) !== null) {
      cells.push(tdMatch[1].trim());
    }

    if (cells.length >= 7) {
      const course = cells[1].trim();
      const section = cells[2].trim();
      const faculty = cells[3].trim();
      const time = cells[4].replace(/\s+/g, " ").trim();
      const room = cells[5].replace(/\s+/g, " ").trim();
      const seats = cells[6].replace(/\s+/g, " ").trim();

      if (course) {
        courses.push({
          Course: course,
          Section: section,
          Faculty: faculty,
          Time: time,
          Room: room,
          Seats: seats,
          Semester: "",
          Prediction: "",
          Records: "",
        });
      }
    }
  }

  return { courses, lastSynced, semester };
}

// ─── Live fetch from RDS4 ─────────────────────────────────────────────────────
async function fetchLiveData(): Promise<CourseData> {
  const res = await fetch(RDS4_URL, {
    cache: "no-store",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36",
      Accept: "text/html",
    },
  });

  if (!res.ok) {
    throw new Error(`RDS4 responded ${res.status} ${res.statusText}`);
  }

  const html = await res.text();
  const { courses, semester } = parseRDS4HTML(html);

  if (courses.length === 0) {
    throw new Error("RDS4 returned empty course list");
  }

  const semesterHint = getSemesterHintFromName(semester);
  const scrapedTime = new Date().toLocaleString("en-US", {
    timeZone: "Asia/Dhaka",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return parseBffJson(courses, scrapedTime, semesterHint);
}

// ─── Main loader with TTL cache + fallback ────────────────────────────────────
async function getCurrentCourseData(): Promise<{ data: CourseData; source: string }> {
  const now = Date.now();

  if (cachedData && now - cacheTimestamp < CACHE_TTL_MS) {
    return { data: cachedData, source: "cache" };
  }

  try {
    const live = await fetchLiveData();
    cachedData = live;
    cacheTimestamp = now;
    return { data: live, source: "live" };
  } catch (liveErr) {
    console.warn(
      "[courses] Live RDS4 fetch failed, trying fallback:",
      liveErr instanceof Error ? liveErr.message : liveErr
    );

    try {
      const fallback = await loadFallbackData();
      cachedData = fallback;
      cacheTimestamp = now;
      return { data: fallback, source: "fallback" };
    } catch (fallbackErr) {
      console.warn(
        "[courses] Fallback also failed:",
        fallbackErr instanceof Error ? fallbackErr.message : fallbackErr
      );

      if (cachedData) {
        return { data: cachedData, source: "stale-cache" };
      }

      throw new Error(
        `Both live fetch and fallback failed. Live: ${liveErr instanceof Error ? liveErr.message : liveErr}. Fallback: ${fallbackErr instanceof Error ? fallbackErr.message : fallbackErr}`
      );
    }
  }
}

async function getCourseData(requestedSemester?: string | null): Promise<{ data: CourseData; source: string }> {
  const currentLabel = await getCurrentSemesterLabel();
  const currentId = toSemesterId(currentLabel);
  const availableSemesters = await getAvailableSemesters(currentLabel);

  if (requestedSemester && requestedSemester !== currentId) {
    const archived = await loadArchivedSemester(requestedSemester);
    return {
      data: {
        ...archived,
        meta: {
          ...archived.meta,
          semesterId: requestedSemester,
          isArchived: true,
          availableSemesters,
        },
      },
      source: "archive",
    };
  }

  const { data, source } = await getCurrentCourseData();
  return {
    data: {
      ...data,
      meta: {
        ...data.meta,
        semesterId: toSemesterId(data.meta.semester || currentLabel),
        isArchived: false,
        availableSemesters,
      },
    },
    source,
  };
}

// ─── Route Handler ────────────────────────────────────────────────────────────
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const isCheck =
      url.searchParams.get("check") === "1" ||
      url.searchParams.get("meta") === "1";
    const semesterParam = url.searchParams.get("semester");

    const { data, source } = await getCourseData(semesterParam);

    const payload = isCheck
      ? {
          success: true,
          meta: data.meta,
          timestamp: new Date().toISOString(),
        }
      : {
          success: true,
          data,
          timestamp: new Date().toISOString(),
        };

    const response = NextResponse.json(payload);
    response.headers.set(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, proxy-revalidate"
    );
    response.headers.set("X-Data-Source", source);

    return response;
  } catch (error) {
    console.error("[courses] Fatal error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to load course data",
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
