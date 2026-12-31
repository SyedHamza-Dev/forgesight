import type { Metadata } from "next";
import { Archivo } from "next/font/google";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// One variable typeface for everything; headings and readouts use its width axis (globals.css).
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });

export const metadata: Metadata = {
  title: { default: "ForgeSight", template: "%s · ForgeSight" },
  description: "Find out why an air compressor acts strange, on replayed metro train data (MetroPT-3).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="flex min-h-dvh flex-col">
        <TooltipProvider delayDuration={200}>
          <div className="flex flex-1 flex-col">{children}</div>
          <Toaster position="bottom-right" />
        </TooltipProvider>
      </body>
    </html>
  );
}
