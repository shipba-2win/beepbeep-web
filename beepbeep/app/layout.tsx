import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { ClickSpark } from "@/components/bits/ClickSpark";
import { NavigationDock } from "@/components/nav/NavigationDock";
import { RoundsPill, RoundsProvider } from "@/components/rounds/RoundsProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BeepBeep · Mapa acústico en vivo",
  description: "Mapa 3D en tiempo real de los dispositivos de la sesión, medido con sonido directo en el navegador.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="bg-ink-0 text-text">
        <ClickSpark>
          {/* Rounds keep running across pages: the layout survives client-side navigation. */}
          <RoundsProvider>
            {children}
            {/* The dock reads the URL (usePathname); outside Suspense that blocks prerendering every route. */}
            <Suspense fallback={null}>
              <NavigationDock />
              <RoundsPill />
            </Suspense>
          </RoundsProvider>
        </ClickSpark>
      </body>
    </html>
  );
}
