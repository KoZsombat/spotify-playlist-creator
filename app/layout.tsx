import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Crate — a playlist from a sentence",
  description:
    "Sign in with Spotify, describe the music in your own words, add a few anchor tracks, and review a playlist of 10 to 200 tracks before publishing.",
  icons: {
    icon: "/logo.svg",
    shortcut: "/logo.svg",
    apple: "/logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-bg font-sans text-fg antialiased">
        {children}
      </body>
    </html>
  );
}
