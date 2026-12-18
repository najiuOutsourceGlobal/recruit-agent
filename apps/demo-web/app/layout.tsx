import "@livekit/components-styles";
import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Recruit agent demo · Outsource Global" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
