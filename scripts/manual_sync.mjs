/**
 * Real-browser snapshot sync for RDS4 Offered Courses (NO Playwright).
 * Opens https://rds4.northsouth.edu/offered_courses in your real default browser
 * (Brave / Chrome / Edge) and waits for EITHER:
 *   1. Clicking the 1-click bookmarklet (POSTs all DataTable rows to http://127.0.0.1:4321/sync), OR
 *   2. Saving the full HTML (Ctrl+U -> Ctrl+S, or "Show All" -> Ctrl+S) to Downloads, OR
 *   3. Passing a saved HTML file path: `node scripts/manual_sync.mjs "path/to/file.html"`
 *
 * Usage:
 *   npm run sync:manual
 *   npm run sync:manual -- --no-push
 *   npm run sync:manual -- "D:\path\to\offered_courses.html"
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, statSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { execSync, spawn } from "child_process";
import http from "http";
import os from "os";
import { parseCoursesFromHTML } from "./scrape_courses.mjs";
import { pushDataToDataBranch } from "./git_data_sync.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, "..");
const RDS4_URL = "https://rds4.northsouth.edu/offered_courses";
const PORT = 4321;

const BOOKMARKLET = `javascript:(()=>{const t=jQuery.fn.dataTable.tables(true);const d=jQuery(t[0]).DataTable().rows().data().toArray().map(r=>({Course:String(r[1]||'').trim(),Section:String(r[2]||'').trim(),Faculty:String(r[3]||'').trim(),Time:String(r[4]||'').trim(),Room:String(r[5]||'').trim(),Seats:String(r[6]||'').trim(),Semester:'',Prediction:'',Records:''}));const b=document.body.innerText;const sm=b.match(/Offered Course List\\s*(?:&mdash;|—)\\s*([^\\n\\r]+)/i);const sy=b.match(/Last Synced:\\s*([^\\n\\r]+)/i);fetch('http://127.0.0.1:${PORT}/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({courses:d,semester:sm?sm[1].trim():'',lastSynced:sy?sy[1].trim():''})}).then(r=>r.json()).then(x=>alert(x.ok?'Synced '+x.count+' sections!':'Error: '+x.error)).catch(e=>alert('Sync failed: '+e))})();`;

function getDownloadDirs() {
  const dirs = new Set();
  if (process.env.OneDrive) dirs.add(join(process.env.OneDrive, "Downloads"));
  if (process.env.OneDriveConsumer) dirs.add(join(process.env.OneDriveConsumer, "Downloads"));
  dirs.add(join(os.homedir(), "OneDrive", "Downloads"));
  dirs.add(join(os.homedir(), "Downloads"));

  if (process.platform === "win32") {
    try {
      const reg = execSync(
        'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders" /v "{374DE290-123F-4565-9164-39C4925E467B}"',
        { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
      );
      const m = reg.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
      if (m) {
        const resolved = m[1].trim().replace(/%([^%]+)%/g, (_, v) => process.env[v] || "");
        if (resolved) dirs.add(resolved);
      }
    } catch {}
  }

  return [...dirs].filter((d) => existsSync(d));
}

function openInRealBrowser(url) {
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

function saveAndPush({ courses, semester, lastSynced }, shouldPush, force = false) {
  if (!courses || courses.length === 0) {
    throw new Error("No courses found in snapshot.");
  }
  if (!force && courses.length < 500) {
    throw new Error(
      `Only ${courses.length} rows found (expected 3000+). Ctrl+S only saves the visible DataTables page (50 rows). Use the bookmarklet, or Ctrl+U -> Ctrl+S, or pass --force.`
    );
  }

  const dataDir = join(PROJECT_ROOT, "data");
  mkdirSync(dataDir, { recursive: true });
  const responsePath = join(dataDir, "response.json");
  const lastUpdatedPath = join(dataDir, "last_updated.json");

  const now = new Date();
  const scrapedTime = now.toLocaleString("en-US", {
    timeZone: "Asia/Dhaka",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const cleanSynced = (lastSynced || "").replace(/\s*GMT[+-]?\d*/gi, "").trim();

  let prevSemester = "Spring 2027";
  if (existsSync(lastUpdatedPath)) {
    try {
      prevSemester = JSON.parse(readFileSync(lastUpdatedPath, "utf-8")).semester || prevSemester;
    } catch {}
  }

  writeFileSync(responsePath, JSON.stringify(courses, null, 2), "utf-8");
  writeFileSync(
    lastUpdatedPath,
    JSON.stringify(
      {
        scraped_at: scrapedTime,
        scraped_iso: now.toISOString(),
        synced_at: cleanSynced,
        semester: semester || prevSemester,
        source: "local-manual-browser",
        total_sections: courses.length,
      },
      null,
      2
    ),
    "utf-8"
  );

  console.log(`✅ Saved ${courses.length} sections (${cleanSynced || scrapedTime}).`);

  if (shouldPush) {
    const pushed = pushDataToDataBranch(PROJECT_ROOT, { responsePath, lastUpdatedPath });
    if (!pushed) {
      console.log("ℹ️ No git changes to commit.");
      return;
    }
    console.log("🚀 Committed and pushed to origin/data.");
  }
}

async function main() {
  const args = process.argv.slice(2);
  const shouldPush = !args.includes("--no-push");
  const force = args.includes("--force");
  const fileArg = args.find((a) => !a.startsWith("--"));

  if (fileArg) {
    const html = readFileSync(fileArg, "utf-8");
    const parsed = parseCoursesFromHTML(html);
    saveAndPush(parsed, shouldPush, force);
    return;
  }

  const downloadDirs = getDownloadDirs();
  const startTime = Date.now();

  console.log("🌐 Opening RDS4 in your default browser (Brave/Chrome)...");
  openInRealBrowser(RDS4_URL);
  console.log("👉 Once the course table loads in your browser, do ONE of these:");
  console.log("   1. Click your RDS4 Sync Bookmarklet (fastest — 1 click, grabs all rows):");
  console.log(`\n      ${BOOKMARKLET}\n`);
  console.log("   2. OR press Ctrl+U (View Source) -> Ctrl+S to save full HTML into Downloads");
  console.log(`      Watching: ${downloadDirs.join(", ")}`);

  await new Promise((resolve, reject) => {
    let finished = false;
    let pollTimer;
    let timeoutTimer;

    const cleanup = () => {
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      server.close();
    };

    const server = http.createServer((req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Allow-Private-Network", "true");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === "POST" && req.url === "/sync") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          try {
            const payload = JSON.parse(body);
            const parsed = payload.html ? parseCoursesFromHTML(payload.html) : payload;
            saveAndPush(parsed, shouldPush, force);
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, count: parsed.courses.length }));
            finished = true;
            cleanup();
            resolve();
          } catch (err) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: err.message }));
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    server.listen(PORT, "127.0.0.1");

    pollTimer = setInterval(() => {
      if (finished) return;
      for (const dir of downloadDirs) {
        try {
          const files = readdirSync(dir)
            .filter((f) => /\.html?$/i.test(f))
            .map((f) => {
              const fullPath = join(dir, f);
              return { fullPath, mtimeMs: statSync(fullPath).mtimeMs };
            })
            .filter((f) => f.mtimeMs >= startTime)
            .sort((a, b) => b.mtimeMs - a.mtimeMs);

          for (const file of files) {
            const html = readFileSync(file.fullPath, "utf-8");
            if (html.includes("Offered Course List") && html.includes("<tbody>")) {
              console.log(`📄 Detected saved file: ${file.fullPath}`);
              const parsed = parseCoursesFromHTML(html);
              saveAndPush(parsed, shouldPush, force);
              finished = true;
              cleanup();
              resolve();
              return;
            }
          }
        } catch (err) {
          console.warn(`⚠️ ${err.message}`);
        }
      }
    }, 1000);

    timeoutTimer = setTimeout(() => {
      if (!finished) {
        cleanup();
        reject(new Error("Timed out after 5 minutes waiting for bookmarklet or saved HTML."));
      }
    }, 5 * 60 * 1000);
  });
}

main().catch((err) => {
  console.error(`❌ Manual sync failed: ${err.message}`);
  process.exit(1);
});
