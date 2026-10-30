import type { Metadata } from "next";
import { Inter } from "next/font/google";
import NavBar from "@/components/NavBar";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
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
      <body className={inter.variable}>
        <NavBar />
        <main className="page">{children}</main>
        <footer className="footer">
          CoinSight • Data from CoinGecko • Built with FastAPI &amp; Next.js • Not financial advice
        </footer>
      </body>
    </html>
  );
}
