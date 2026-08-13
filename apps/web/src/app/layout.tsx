import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppAuthShell } from "@/components/AppAuthShell";
import { DemoEphemeralBanner } from "@/components/DemoEphemeralBanner";
import { ThemeProvider } from "@/components/ThemeProvider";
import { StudioContextMenuHost } from "@/components/editor/StudioContextMenuHost";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Mono is used in secondary UI (timecodes, IDs); skip preload to avoid
// Firefox "preloaded but not used" warnings on first paint.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

function siteMetadataBase(): URL {
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  try {
    return new URL(raw);
  } catch {
    return new URL("http://localhost:3000");
  }
}

const SITE_DESCRIPTION =
  "Editor de vídeo híbrido local — automatización, timeline y export.";

export const metadata: Metadata = {
  metadataBase: siteMetadataBase(),
  title: {
    default: "Video Studio",
    template: "%s · Video Studio",
  },
  description: SITE_DESCRIPTION,
  applicationName: "Video Studio",
  keywords: [
    "video editor",
    "timeline",
    "automatización",
    "export",
    "Video Studio",
  ],
  authors: [{ name: "Video Studio" }],
  creator: "Video Studio",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
  openGraph: {
    type: "website",
    locale: "es_ES",
    siteName: "Video Studio",
    title: "Video Studio",
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/brand/og.png",
        width: 1200,
        height: 630,
        alt: "Video Studio — editor de vídeo híbrido",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Video Studio",
    description: SITE_DESCRIPTION,
    images: ["/brand/og.png"],
  },
};

/** Avoid FOUC: apply stored theme before paint (default dark). */
const themeBootScript = `
(function(){
  try {
    var t = localStorage.getItem('video-studio.theme');
    if (t !== 'light' && t !== 'dark') t = 'dark';
    document.documentElement.dataset.theme = t;
    document.documentElement.style.colorScheme = t;
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
    document.documentElement.style.colorScheme = 'dark';
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      data-theme="dark"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="flex min-h-full flex-col">
        <DemoEphemeralBanner />
        <ThemeProvider>
          <AppAuthShell>{children}</AppAuthShell>
        </ThemeProvider>
        <StudioContextMenuHost />
      </body>
    </html>
  );
}
