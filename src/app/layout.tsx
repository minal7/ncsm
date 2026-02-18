import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/contexts/ThemeProvider";
import { AuthProvider } from "@/contexts/AuthContext";
import { Navbar } from "@/components/layout/Navbar";
import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import { IncomingCallBanner } from "@/components/calls/IncomingCallBanner";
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
  title: "NCSM - National Car Social Media",
  description:
    "The ultimate car enthusiast social platform. Share your rides, discover car events, and connect with fellow gearheads.",
  keywords: ["cars", "social media", "car events", "automotive", "car community"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <ThemeProvider>
          <AuthProvider>
            <div className="min-h-screen bg-background">
              <Navbar />
              <IncomingCallBanner />
              <div className="flex">
                <Sidebar />
                <main className="flex-1 pb-20 md:pb-0 md:ml-64 min-h-[calc(100vh-64px)]">
                  <div className="max-w-6xl mx-auto px-4 py-6">
                    {children}
                  </div>
                </main>
              </div>
              <MobileNav />
            </div>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
