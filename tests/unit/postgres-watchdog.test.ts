import net from "node:net";
import { describe, expect, it } from "vitest";
import { createPostgresDb, DatabaseTimeoutError } from "@/server/db/postgres";

/**
 * A database connection that silently died (e.g. while a serverless instance was frozen) never answers.
 * Simulated with a TCP server that accepts connections and never replies.
 */
describe("データベース接続の監視（サーバーレス対策）", () => {
  it("応答のないクエリは待ち続けずに失敗し、次のクエリは新しい接続を使う", async () => {
    let connections = 0;
    const sockets = new Set<net.Socket>();
    const server = net.createServer((s) => {
      connections++;
      sockets.add(s);
      s.on("error", () => undefined);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as net.AddressInfo;
    const db = createPostgresDb(`postgres://user:pass@127.0.0.1:${port}/db`, { queryTimeoutMs: 300 });
    try {
      const started = Date.now();
      await expect(db.query("select 1")).rejects.toBeInstanceOf(DatabaseTimeoutError);
      expect(Date.now() - started).toBeLessThan(5_000);
      const before = connections;
      await expect(db.tx((q) => q.query("select 1"))).rejects.toBeInstanceOf(DatabaseTimeoutError);
      expect(connections).toBeGreaterThan(before);
    } finally {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
