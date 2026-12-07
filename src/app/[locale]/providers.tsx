"use client";

import { ReactNode } from "react";
import { ClerkProvider } from "@clerk/nextjs";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider
      telemetry={false}
      appearance={{
        variables: {
          colorPrimary: "#10B981",
          colorPrimaryForeground: "#0F172A",
          colorBackground: "#ffffff",
          colorForeground: "#0F172A",
          colorSuccess: "#10B981",
          fontFamily: "Inter, system-ui, sans-serif",
          borderRadius: "0.5rem",
        },
        elements: {
          rootBox: "mx-auto",
          card: "rounded-xl border border-slate-200 shadow-md",
          headerTitle: "font-semibold text-slate-900",
          headerSubtitle: "text-slate-600",
          socialButtonsBlockButton: "border border-slate-300 hover:bg-slate-50",
          formButtonPrimary: "bg-brand-mint font-semibold text-brand-navy hover:bg-emerald-400",
        },
      }}
    >
      {children}
    </ClerkProvider>
  );
}