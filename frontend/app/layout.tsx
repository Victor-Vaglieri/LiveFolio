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
  title: `${GITHUB_USERNAME || 'Victor Vaglieri'} | LiveFolio`,
  description: "Real-time VS Code style activity portfolio",
  icons: {
    icon: '/image.ico',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${ibmPlexSans.variable} ${ibmPlexMono.variable}`}>
      <body className="antialiased font-sans bg-vscode-bg text-vscode-text h-screen flex flex-col">
        <div className="flex flex-1 overflow-hidden">
          <ActivityBar />
          <div className="flex-1 flex flex-col min-w-0">
            <Tabs />
            <div className="flex-1 overflow-auto bg-vscode-bg p-4">
              {children}
            </div>
          </div>
        </div>
        <StatusBar />
      </body>
    </html>
  );
}
