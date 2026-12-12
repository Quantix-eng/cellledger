import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Footer } from "@/components/site/Footer";
import { Header, KeyPhraseBanner } from "@/components/site/Header";
import { APP_NAME } from "@/lib/copy";
import { demoHref } from "@/lib/demos";
import { loadReports } from "@/lib/reports";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: { default: `${APP_NAME}: misidentified cell lines in new preprints`, template: `%s · ${APP_NAME}` },
  description:
    "Check a bioRxiv or medRxiv preprint for misidentified or cross-contaminated cell lines, against the ICLAC v14 register and Cellosaurus.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const r = loadReports();
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        <KeyPhraseBanner />
        <Header demoHref={demoHref(r.state === "ok" ? r.data : null)} />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
