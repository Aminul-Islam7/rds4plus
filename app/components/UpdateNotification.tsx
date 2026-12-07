"use client";

import { useEffect, useState, useRef } from "react";
import { useCourses } from "../context/CourseContext";

const THIRTY_MINUTES_MS = 30 * 60 * 1000;
const CHECK_INTERVAL_MS = 60 * 1000;

export function UpdateNotification() {
  const { data, refresh, isRefreshing } = useCourses();
  const [hasUpdate, setHasUpdate] = useState(false);
  const [updateTime, setUpdateTime] = useState<string>("");
  const [dismissedKey, setDismissedKey] = useState<string>("");
  const loadedAtRef = useRef<number>(0);
  const currentMetaRef = useRef(data?.meta);

  useEffect(() => {
    currentMetaRef.current = data?.meta;
    loadedAtRef.current = Date.now();
  }, [data?.meta]);

  useEffect(() => {
    const checkServerForUpdates = async () => {
      if (currentMetaRef.current?.isArchived) return;
      if (Date.now() - loadedAtRef.current < THIRTY_MINUTES_MS) return;

      try {
        const res = await fetch(`/api/courses?check=1&_t=${Date.now()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;

        const json = await res.json();
        if (!json?.success || !json?.meta) return;

        const remoteLastUpdated = json.meta.lastUpdated;
        const remoteSections = json.meta.totalSections;

        const currentLastUpdated = currentMetaRef.current?.lastUpdated;
        const currentSections = currentMetaRef.current?.totalSections;

        const isDifferent =
          (remoteLastUpdated && remoteLastUpdated !== currentLastUpdated) ||
          (remoteSections && currentSections && remoteSections !== currentSections);

        if (isDifferent && remoteLastUpdated !== dismissedKey) {
          setUpdateTime(remoteLastUpdated || "Recently");
          setHasUpdate(true);
        }
      } catch {
        // Silent fail for background check
      }
    };

    const interval = setInterval(checkServerForUpdates, CHECK_INTERVAL_MS);

    const handleFocus = () => {
      if (Date.now() - loadedAtRef.current >= THIRTY_MINUTES_MS) {
        checkServerForUpdates();
      }
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [dismissedKey]);

  if (!hasUpdate || data?.meta?.isArchived || (updateTime && updateTime === data?.meta?.lastUpdated)) {
    return null;
  }

  const handleRefresh = async () => {
    setHasUpdate(false);
    await refresh();
  };

  const handleDismiss = () => {
    if (updateTime) {
      setDismissedKey(updateTime);
    }
    setHasUpdate(false);
  };

  return (
    <div
      role="alert"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-sm z-50 transition-all duration-300 transform translate-y-0 opacity-100"
    >
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl shadow-2xl dark:shadow-[0_20px_50px_rgba(0,0,0,0.95),0_4px_20px_rgba(0,0,0,0.85)] p-4 text-slate-800 dark:text-slate-100 flex items-start gap-3 select-none">
        <div className="bg-cyan-50 dark:bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 p-2.5 rounded-xl shrink-0 flex items-center justify-center">
          <svg className="h-5 w-5 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
              RDS4 Data Updated
            </h4>
            <span className="text-[10px] font-medium text-cyan-700 bg-cyan-100 dark:text-cyan-400 dark:bg-cyan-500/10 px-2 py-0.5 rounded-full shrink-0">
              New Data
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            Course changes were detected on RDS4. Would you like to update the table now?
          </p>

          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-600 dark:hover:bg-cyan-400 text-white dark:text-slate-950 text-xs font-semibold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {isRefreshing ? "Updating..." : "Refresh table"}
            </button>

            <button
              type="button"
              onClick={handleDismiss}
              className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-400 dark:hover:text-slate-200 text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
