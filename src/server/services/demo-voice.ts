import "server-only";

/**
 * Demo voice heartbeats (in-process). The demo call screen pings every few seconds; a connection
 * without a heartbeat for 15 s is treated as disconnected (closed tab, lost network, locked phone).
 */
const g = globalThis as unknown as { __demoHeartbeats?: Map<string, number> };
const beats = (g.__demoHeartbeats ??= new Map());

export function touchDemoHeartbeat(sessionId: string, connectionId: string): void {
  beats.set(`${sessionId}:${connectionId}`, Date.now());
}

export function lastDemoHeartbeat(sessionId: string, connectionId: string): number | undefined {
  return beats.get(`${sessionId}:${connectionId}`);
}

export function clearDemoHeartbeat(sessionId: string, connectionId: string): void {
  beats.delete(`${sessionId}:${connectionId}`);
}
