import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { CourseProvider } from "./context/CourseContext";
import { ThemeProvider } from "./context/ThemeContext";
import { Analytics } from "@vercel/analytics/next";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const TITLE = "NSU RDS4+ | Plan & Rank Sections Before Advising Starts";
const DESCRIPTION =
  "Pre-plan your NSU advising with backup sections. Search offered courses, rank faculty, filter by course, day, or time – synced with RDS4.";

export const metadata: Metadata = {
  metadataBase: new URL("https://rds4plus.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "NSU",
    "North South University",
    "RDS4",
    "RDS4+",
    "NSU RDS4",
    "RDS4 North South University",
    "NSU Advising",
    "NSU Course Advising",
    "NSU Pre-Advising",
    "NSU Pre-Advising Tool",
    "NSU Offered Courses",
    "NSU Course Schedule",
    "NSU Section Planner",
    "NSU Faculty Search",
    "Course Registration",
    "Routine Planner",
  ],
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://rds4plus.vercel.app",
    siteName: "RDS4+",
    type: "website",
    images: [
      {
        url: "/og-image.jpg",
        alt: "RDS4+ NSU Advising Planner preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og-image.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('rds4plus_theme');var d=s==='dark'||(!s&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${inter.variable} font-sans antialiased bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100`}>
        <ThemeProvider>
          <CourseProvider>
            {children}
          </CourseProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
