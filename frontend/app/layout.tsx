import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import ActivityBar from "@/components/ActivityBar";
import StatusBar from "@/components/StatusBar";
import Tabs from "@/components/Tabs";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

const GITHUB_USERNAME = process.env.GITHUB_USERNAME;

export const metadata: Metadata = {
  title: `${GITHUB_USERNAME || "Victor Vaglieri"} | LiveFolio`,
  description: "Event-driven software engineering portfolio and real-time GitHub activity telemetry",
  icons: {
    icon: "/image.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${ibmPlexSans.variable} ${ibmPlexMono.variable}`}>
      <body className="antialiased font-sans bg-vscode-bg text-vscode-text h-dvh flex flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-md focus:bg-vscode-highlight focus:text-vscode-bg focus:font-semibold focus:text-sm focus-ring"
        >
          Skip to main content
        </a>
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <ActivityBar />
          <div className="flex-1 flex flex-col min-w-0">
            <Tabs />
            <main
              id="main-content"
              tabIndex={-1}
              className="flex-1 overflow-auto workspace-canvas px-4 py-4 sm:px-6 focus:outline-none"
            >
              {children}
            </main>
          </div>
        </div>
        <StatusBar />
      </body>
    </html>
  );
}
