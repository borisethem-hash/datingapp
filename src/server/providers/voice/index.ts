import "server-only";
import { getEnv, getServiceStatus } from "@/server/env";
import { Errors } from "@/server/errors";
import type { VoiceProvider } from "./types";

export * from "./types";

export async function getVoiceProvider(): Promise<VoiceProvider> {
  if (getEnv().demoMode) return (await import("./demo")).demoVoiceProvider;
  if (getServiceStatus().voice !== "ok") throw Errors.notConfigured("音声通話サービス（LiveKit）");
  return (await import("./livekit")).livekitVoiceProvider;
}
