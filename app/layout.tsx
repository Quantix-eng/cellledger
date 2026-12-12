import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Source_Serif_4 } from "next/font/google";
import { Footer } from "@/components/site/Footer";
import { Header, KeyPhraseBanner } from "@/components/site/Header";
import { APP_NAME } from "@/lib/copy";
import { demoHref } from "@/lib/demos";
import { loadReports } from "@/lib/reports";
import "./globals.css";

const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono" });
const serif = Source_Serif_4({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-source-serif" });

export const metadata: Metadata = {
  title: { default: `${APP_NAME}: misidentified cell lines in new preprints`, template: `%s · ${APP_NAME}` },
  description:
    "Check a bioRxiv or medRxiv preprint for misidentified or cross-contaminated cell lines, against the ICLAC v14 register and Cellosaurus.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const r = loadReports();
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body className="min-h-screen">
        <KeyPhraseBanner />
        <Header demoHref={demoHref(r.state === "ok" ? r.data : null)} />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
