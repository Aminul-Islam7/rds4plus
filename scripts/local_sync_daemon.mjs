/**
 * RDS4+ Local Background Sync Daemon
 *
 * Runs locally on your PC every 5 minutes.
 * Scrapes RDS4, checks if the course catalog or sync timestamp is newer/different
 * than the server, and automatically commits & pushes to GitHub if updated.
 *
 * Usage:
 *   node scripts/local_sync_daemon.mjs
 */

import { readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { fetchRDS4Courses } from "./scrape_courses.mjs";
import { fetchRemoteDataMetadata, pushDataToDataBranch } from "./git_data_sync.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, "..");
const INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

// Ensure logs directory exists
const LOG_DIR = join(PROJECT_ROOT, "logs");
mkdirSync(LOG_DIR, { recursive: true });
const LOG_FILE = join(LOG_DIR, "sync_daemon.log");

function log(msg) {
  const ts = new Date().toLocaleString("en-US", {
    timeZone: "Asia/Dhaka",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  const line = `[${ts}] ${msg}`;
  console.log(line);
  try {
    appendFileSync(LOG_FILE, line + "\n", "utf-8");
  } catch {}
}

async function fetchRemoteMetadata() {
  try {
    return await fetchRemoteDataMetadata();
  } catch (err) {
    log(`⚠️ Remote metadata fetch error: ${err.message}`);
  }
  return null;
}

async function syncCycle() {
  log("🔍 Checking RDS4 for course updates...");

  let scraped;
  try {
    scraped = await fetchRDS4Courses();
  } catch (err) {
    log(`❌ Scrape error: ${err.message}`);
    return;
  }

  const { courses, semester, lastSynced } = scraped;
  if (!courses || courses.length === 0) {
    log("⚠️ No courses returned from RDS4. Skipping sync.");
    return;
  }

  const cleanSynced = (lastSynced || "").replace(/\s*GMT[+-]?\d*/gi, "").trim();

  // Load existing local response.json
  const dataDir = join(PROJECT_ROOT, "data");
  mkdirSync(dataDir, { recursive: true });
  const responsePath = join(dataDir, "response.json");
  const lastUpdatedPath = join(dataDir, "last_updated.json");

  let existingLocalCourses = "";
  if (existsSync(responsePath)) {
    try {
      existingLocalCourses = readFileSync(responsePath, "utf-8");
    } catch {}
  }

  let existingLocalMeta = null;
  if (existsSync(lastUpdatedPath)) {
    try {
      existingLocalMeta = JSON.parse(readFileSync(lastUpdatedPath, "utf-8"));
    } catch {}
  }

  // Load remote GitHub metadata for comparison
  const remoteMeta = await fetchRemoteMetadata();

  const newCoursesJson = JSON.stringify(courses, null, 2);
  const coursesChangedLocally = existingLocalCourses.trim() !== newCoursesJson.trim();

  // Compare with remote: did sections count change?
  const remoteSections = remoteMeta?.total_sections ?? 0;
  const remoteSyncedAt = remoteMeta?.synced_at ?? "";

  const hasSectionCountChange = remoteSections > 0 && courses.length !== remoteSections;

  log(`📊 Scraped: ${courses.length} sections | Last Synced: "${cleanSynced}" | Remote: "${remoteSyncedAt}" (${remoteSections} sections)`);

  // ONLY trigger commit & push if actual course data or section count changed
  // (Do NOT trigger git commits if course data is identical, even if RDS4 bumped synced_at timestamp)
  const shouldUpdate =
    coursesChangedLocally ||
    hasSectionCountChange ||
    !remoteMeta;

  if (!shouldUpdate) {
    log(`✅ Server course data is already up-to-date (no changes in courses or sections). (Next check in 5 mins)`);
    return;
  }

  log("🔄 Course data changes detected! Saving and pushing to server...");

  // Write files
  const scrapeDate = new Date();
  const scrapedTime = scrapeDate.toLocaleString("en-US", {
    timeZone: "Asia/Dhaka",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  const lastUpdatedData = {
    scraped_at: scrapedTime,
    scraped_iso: scrapeDate.toISOString(),
    synced_at: cleanSynced,
    semester: semester || existingLocalMeta?.semester || "Spring 2027",
    source: "local-pc-daemon",
    total_sections: courses.length,
  };

  writeFileSync(responsePath, newCoursesJson, "utf-8");
  writeFileSync(lastUpdatedPath, JSON.stringify(lastUpdatedData, null, 2), "utf-8");

  // Push to Git (`data` branch — never triggers Vercel deployments)
  try {
    log("🚀 Pushing updated data to origin/data...");
    const pushed = pushDataToDataBranch(PROJECT_ROOT, { responsePath, lastUpdatedPath });
    if (!pushed) {
      log("ℹ️ No git changes on data branch.");
      return;
    }
    log(`🎉 Successfully updated data branch with ${courses.length} courses! (Scraped at ${scrapedTime})`);
  } catch (gitErr) {
    log(`❌ Git sync error: ${gitErr.message}`);
  }
}

log("==================================================");
log("🚀 RDS4+ Local Sync Daemon started (5 min interval)");
log("==================================================");

// Run first cycle immediately
syncCycle().finally(() => {
  // Schedule recurring runs
  setInterval(() => {
    syncCycle().catch((err) => log(`❌ Cycle error: ${err.message}`));
  }, INTERVAL_MS);
});
