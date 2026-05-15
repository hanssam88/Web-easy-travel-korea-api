import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Easy Travel Korea",
  description: "No-login Korea travel route quiz MVP.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
