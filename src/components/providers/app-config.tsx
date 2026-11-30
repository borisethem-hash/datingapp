"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ClientConfig } from "@/server/client-config";

const Ctx = createContext<ClientConfig | null>(null);

export function AppConfigProvider({ value, children }: { value: ClientConfig; children: ReactNode }) {
  return <Ctx value={value}>{children}</Ctx>;
}

export function useAppConfig(): ClientConfig {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAppConfig must be used inside AppConfigProvider");
  return v;
}
