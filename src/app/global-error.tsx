"use client";

/** Last resort: the root layout itself failed (e.g. database unreachable). Must not depend on it. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="ja">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", textAlign: "center", padding: 16 }}>
        <title>ページを表示できませんでした</title>
        <div>
          <h1 style={{ fontSize: 20 }}>ページを表示できませんでした</h1>
          <p style={{ color: "#555", fontSize: 14 }}>一時的な問題が発生しています。時間をおいて、もう一度お試しください。</p>
          <button type="button" onClick={() => retry()} style={{ marginTop: 16, padding: "10px 20px", borderRadius: 999, border: 0, background: "#7357E8", color: "#fff", fontWeight: 700 }}>
            もう一度試す
          </button>
        </div>
      </body>
    </html>
  );
}
