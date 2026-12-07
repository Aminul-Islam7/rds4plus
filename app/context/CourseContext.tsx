"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useCourseData } from "../hooks/useCourseData";
import { CourseData } from "../types/course";

interface CourseContextValue {
  /** The course data */
  data: CourseData | null;
  /** Currently selected semester id */
  selectedSemester: string | null;
  /** Whether data is loading */
  isLoading: boolean;
  /** Whether manual or background refresh is happening */
  isRefreshing: boolean;
  /** Error message if any */
  error: string | null;
  /** Refresh course data from server */
  refresh: () => Promise<void>;
  /** Switch active semester */
  setSemester: (semesterId: string) => Promise<void>;
  /** Total page visits across all users */
  totalVisits: number | null;
}

const CourseContext = createContext<CourseContextValue | null>(null);

interface CourseProviderProps {
  children: ReactNode;
}

export function CourseProvider({ children }: CourseProviderProps) {
  const courseData = useCourseData();
  const [totalVisits, setTotalVisits] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const recordVisit = async () => {
      try {
        const res = await fetch("/api/visitors", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active && typeof data.totalVisits === "number") {
          setTotalVisits(data.totalVisits);
        }
      } catch {
        // Silently ignore visit counter errors
      }
    };
    recordVisit();
    return () => {
      active = false;
    };
  }, []);

  return (
    <CourseContext.Provider value={{ ...courseData, totalVisits }}>
      {children}
    </CourseContext.Provider>
  );
}

export function useCourses(): CourseContextValue {
  const context = useContext(CourseContext);
  if (!context) {
    throw new Error("useCourses must be used within a CourseProvider");
  }
  return context;
}
