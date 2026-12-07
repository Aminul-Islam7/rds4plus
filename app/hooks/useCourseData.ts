"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { CourseData, ApiResponse } from "../types/course";

interface UseCourseDataReturn {
  /** The course data */
  data: CourseData | null;
  /** Currently selected semester id (null = default/current) */
  selectedSemester: string | null;
  /** Whether data is initial loading */
  isLoading: boolean;
  /** Whether a background/manual refresh or semester switch is happening */
  isRefreshing: boolean;
  /** Error message if any */
  error: string | null;
  /** Manually refresh course data without full page reload */
  refresh: () => Promise<void>;
  /** Switch to a different semester */
  setSemester: (semesterId: string) => Promise<void>;
}

export function useCourseData(): UseCourseDataReturn {
  const [data, setData] = useState<CourseData | null>(null);
  const [selectedSemester, setSelectedSemester] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const semesterRef = useRef<string | null>(null);

  const fetchData = useCallback(async (semesterId: string | null, isManual = false) => {
    try {
      if (isManual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      const params = new URLSearchParams({ _t: String(Date.now()) });
      if (semesterId) {
        params.set("semester", semesterId);
      }

      const response = await fetch(`/api/courses?${params.toString()}`, { cache: "no-store" });
      const result: ApiResponse<CourseData> = await response.json();

      if (result.success && result.data) {
        setData(result.data);
        const activeId = result.data.meta.semesterId || semesterId;
        semesterRef.current = activeId;
        setSelectedSemester(activeId);
      } else {
        throw new Error(result.error || "Failed to load course data");
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      setError(errorMessage);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(null, false);
  }, [fetchData]);

  const refresh = useCallback(async () => {
    await fetchData(semesterRef.current, true);
  }, [fetchData]);

  const setSemester = useCallback(async (semesterId: string) => {
    if (semesterId === semesterRef.current) return;
    await fetchData(semesterId, true);
  }, [fetchData]);

  return { data, selectedSemester, isLoading, isRefreshing, error, refresh, setSemester };
}
