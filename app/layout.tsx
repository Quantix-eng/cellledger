import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { APP_NAME, SUBTITLE } from "@/lib/copy";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: { default: `${APP_NAME}: ${SUBTITLE}`, template: `%s · ${APP_NAME}` },
  description:
    "Audit an open-access journal article or a bioRxiv/medRxiv preprint for misidentified or cross-contaminated cell lines, against the ICLAC v14 register and Cellosaurus. Public API and open data for editors.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        <Header />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
