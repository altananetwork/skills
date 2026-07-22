import type { Metadata, Viewport } from "next";
import { Inter_Tight } from "next/font/google";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { site } from "@/lib/site";
import "./globals.css";

// Self-hosted at build time, so the brand typeface is not a render blocking
// third party request. globals.css reads it through --font-inter-tight.
const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter-tight",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: site.title, template: "%s" },
  description: site.description,
  applicationName: site.name,
  authors: [{ name: "Altana Network", url: site.parentUrl }],
  creator: "Altana Network",
  publisher: "Altana Network",
  category: "technology",
  icons: { icon: "/assets/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#3665E4",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={interTight.variable}>
      <body>
        <Nav />
        {children}
        <Footer />
      </body>
    </html>
  );
}
