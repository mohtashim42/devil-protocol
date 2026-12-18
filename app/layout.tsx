import type { Metadata, Viewport } from "next";
import { Orbitron, Space_Grotesk } from "next/font/google";
import "./globals.css";

const orbitron = Orbitron({ subsets: ["latin"], variable: "--font-head", weight: ["400", "500", "700", "800", "900"] });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-body", weight: ["300", "400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "M5 // DEVIL PROTOCOL by Dev Mohtashim — Engineered to evolve",
  authors: [{ name: "Dev Mohtashim" }],
  creator: "Dev Mohtashim",
  description:
    "An immersive, unofficial fan-concept automotive experience: explore, customise, drive and transform a futuristic M5-inspired super sedan into a robot. Real-time 3D in the browser.",
  openGraph: {
    title: "M5 // DEVIL PROTOCOL by Dev Mohtashim",
    description: "One machine. Two identities. An interactive 3D automotive experience (unofficial fan concept).",
    images: ["/images/concept.webp"],
  },
};

export const viewport: Viewport = {
  themeColor: "#050507",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${orbitron.variable} ${grotesk.variable}`}>
      <body>{children}</body>
    </html>
  );
}
