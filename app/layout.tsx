import type { Metadata, Viewport } from "next";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "SkillExchange — Learn a skill. Prove it. Earn by teaching it.",
    template: "%s · SkillExchange",
  },
  description:
    "Peer-verified skill library, competency assessments, credit economy, and AI study assistant across Indian school boards and university streams in English, Hindi, and Kannada.",
  openGraph: {
    title: "SkillExchange — Learn a skill. Prove it. Earn by teaching it.",
    description:
      "Peer-verified lessons with recency-weighted credibility scores, skill assessments, credits, and AI study guidance.",
    type: "website",
    siteName: "SkillExchange",
  },
  twitter: {
    card: "summary_large_image",
    title: "SkillExchange — Learn a skill. Prove it. Earn by teaching it.",
    description:
      "Peer-verified skill library across CBSE, ICSE, State boards, Commerce, Science, Law, and Engineering.",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SkillExchange",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#4F46E5" },
    { media: "(prefers-color-scheme: dark)", color: "#0F172A" },
  ],
};

const themeInitScript = `
(function() {
  try {
    var t = localStorage.getItem('skillexchange-theme-v2');
    if (t === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {
    document.documentElement.classList.remove('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head suppressHydrationWarning>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Nunito:wght@700;800;900&family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Noto+Sans+Kannada:wght@400;500;600;700&display=swap"
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen text-foreground font-sans antialiased selection:bg-indigo-500/25"
      >
        <script
          id="se-theme-init"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
