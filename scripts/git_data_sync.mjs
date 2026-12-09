/**
 * Git helpers to commit & push `data/response.json` and `data/last_updated.json`
 * directly to the `data` branch without touching `main` or the working index.
 */

import { execSync } from "child_process";
import { rmSync } from "fs";
import { join } from "path";
import os from "os";

const DATA_BRANCH = "data";
const REMOTE_DATA_META_URL =
  `https://raw.githubusercontent.com/Aminul-Islam7/rds4plus/${DATA_BRANCH}/data/last_updated.json`;

function runGit(cmd, cwd, env = process.env) {
  return execSync(cmd, {
    cwd,
    env,
    encoding: "utf-8",
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}

export async function fetchRemoteDataMetadata() {
  const res = await fetch(`${REMOTE_DATA_META_URL}?_t=${Date.now()}`, {
    cache: "no-store",
    headers: { "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  return await res.json();
}

/**
 * Commits `data/response.json` and `data/last_updated.json` onto `origin/data`
 * using an isolated temp index file so `main` and `.git/index` are untouched.
 * Returns `true` if a new commit was pushed, `false` if tree was identical.
 */
export function pushDataToDataBranch(projectRoot, { responsePath, lastUpdatedPath }) {
  const tempIndex = join(os.tmpdir(), `rds4plus-data-index-${process.pid}-${Date.now()}`);
  const env = { ...process.env, GIT_INDEX_FILE: tempIndex };

  try {
    runGit(`git fetch origin ${DATA_BRANCH}`, projectRoot);
    const parentSha = runGit("git rev-parse FETCH_HEAD", projectRoot);
    const parentTree = runGit(`git show -s --format=%T ${parentSha}`, projectRoot);

    const responseBlob = runGit(`git hash-object -w "${responsePath}"`, projectRoot);
    const metaBlob = runGit(`git hash-object -w "${lastUpdatedPath}"`, projectRoot);

    runGit(`git read-tree ${parentSha}`, projectRoot, env);
    runGit(
      `git update-index --add --cacheinfo 100644,${responseBlob},data/response.json`,
      projectRoot,
      env
    );
    runGit(
      `git update-index --add --cacheinfo 100644,${metaBlob},data/last_updated.json`,
      projectRoot,
      env
    );

    const nextTree = runGit("git write-tree", projectRoot, env);
    if (nextTree === parentTree) {
      return false;
    }

    const commitSha = runGit(
      `git -c user.name="Aminul-Islam-Fardin" -c user.email="stephantagodj@gmail.com" commit-tree ${nextTree} -p ${parentSha} -m "chore(data): sync latest RDS4 course data [skip ci] [vercel skip]"`,
      projectRoot,
      env
    );
    runGit(`git push origin ${commitSha}:refs/heads/${DATA_BRANCH}`, projectRoot);
    return true;
  } finally {
    rmSync(tempIndex, { force: true });
  }
}
