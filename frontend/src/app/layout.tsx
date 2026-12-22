import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import NavBar from "@/components/NavBar";
import MotionProvider from "@/components/MotionProvider";
import AuthModal from "@/components/AuthModal";
import AlertToasts from "@/components/AlertToasts";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const display = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "CoinSight",
  description: "Live crypto markets, price predictions and data-driven insights",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${display.variable}`}>
        <AuthProvider>
          <NavBar />
          <MotionProvider>
            <main className="page">{children}</main>
          </MotionProvider>
          <footer className="footer">
            CoinSight • Data from CoinGecko • Built with FastAPI &amp; Next.js • Not financial advice
          </footer>
          <AuthModal />
          <AlertToasts />
        </AuthProvider>
      </body>
    </html>
  );
}
