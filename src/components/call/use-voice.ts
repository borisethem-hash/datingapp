"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";

export type MediaState = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected" | "error";

interface TokenResponse {
  token: string;
  url: string;
  provider: "livekit" | "demo";
}

export interface VoiceControls {
  media: MediaState;
  muted: boolean;
  error: string | null;
  outputs: MediaDeviceInfo[];
  canSelectOutput: boolean;
  toggleMute: () => void;
  selectOutput: (deviceId: string) => void;
  leave: () => void;
  /** The browser blocked audio playback (autoplay policy): a tap on enableAudio() unblocks it. */
  audioBlocked: boolean;
  enableAudio: () => void;
  /** The connection was lost or the microphone refused: join the room again. */
  canRejoin: boolean;
  rejoin: () => void;
}

const MIC_ERROR = "マイクが使用できません。ブラウザの設定でマイクを許可してから「再接続する」を押してください";
const CONNECT_ERROR = "音声に接続できませんでした。通信環境をご確認ください";
/** Automatic attempts after an unexpected disconnect (server grace period: 60 s by default). */
const MAX_AUTO_REJOIN = 8;

/**
 * Joins the call's audio room. LiveKit (WebRTC) in production; in demo mode a simulated room that
 * reports joins / heartbeats to the server so that billing and disconnect detection still work.
 * Server state (webhooks) is authoritative for billing; this hook only drives the local media.
 */
export function useVoice(sessionId: string, enabled: boolean): VoiceControls {
  const [media, setMedia] = useState<MediaState>("idle");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [canRejoin, setCanRejoin] = useState(false);
  const autoTries = useRef(0);
  const mutedRef = useRef(false);
  const leftRef = useRef(false);
  const startAudioRef = useRef<() => void>(() => {});
  const cleanupRef = useRef<(() => void) | null>(null);
  const muteRef = useRef<(m: boolean) => void>(() => undefined);
  const outputRef = useRef<(id: string) => void>(() => undefined);
  const canSelectOutput = typeof window !== "undefined" && typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;

  useEffect(() => {
    if (!enabled || leftRef.current) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const fail = (message: string, auto: boolean) => {
      if (cancelled) return;
      setError(message);
      setMedia("error");
      setCanRejoin(true);
      if (auto) retryLater();
    };
    const retryLater = () => {
      if (cancelled || leftRef.current || autoTries.current >= MAX_AUTO_REJOIN) return;
      autoTries.current++;
      retryTimer = setTimeout(() => setAttempt((a) => a + 1), Math.min(1000 * autoTries.current, 5000));
    };

    async function join() {
      setMedia("connecting");
      setError(null);
      setCanRejoin(false);
      let tk: TokenResponse;
      try {
        tk = await api<TokenResponse>("/api/calls/token", { body: { sessionId } });
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        // 4xx = the call is over or not ours; only network / server trouble is worth retrying.
        return fail(e instanceof Error ? e.message : CONNECT_ERROR, status === 0 || status >= 500 || status === 429);
      }
      if (cancelled) return;
      if (tk.provider === "demo") return joinDemo(tk.token);
      return joinLiveKit(tk);
    }

    async function joinDemo(token: string) {
      const connectionId = `c-${crypto.randomUUID().slice(0, 18)}`;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        return fail(MIC_ERROR, false);
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const send = (type: "joined" | "left" | "heartbeat") =>
        fetch("/api/calls/demo-event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, token, connectionId, type }),
          keepalive: true,
        }).catch(() => undefined);
      await send("joined");
      const beat = setInterval(() => void send("heartbeat"), 5000);
      const onHide = () => void send("left");
      const cleanup = () => {
        clearInterval(beat);
        window.removeEventListener("pagehide", onHide);
        stream.getTracks().forEach((t) => t.stop());
        void send("left");
      };
      if (cancelled) return cleanup();
      window.addEventListener("pagehide", onHide);
      muteRef.current = (m) => stream.getAudioTracks().forEach((t) => (t.enabled = !m));
      muteRef.current(mutedRef.current);
      cleanupRef.current = cleanup;
      autoTries.current = 0;
      setMedia("connected");
    }

    async function joinLiveKit(tk: TokenResponse) {
      const { Room, RoomEvent, Track, DisconnectReason, MediaDeviceFailure } = await import("livekit-client");
      if (cancelled) return;
      const room = new Room({
        adaptiveStream: false,
        dynacast: false,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const audioEls: HTMLMediaElement[] = [];
      let closing = false;
      const close = () => {
        closing = true;
        audioEls.forEach((el) => el.remove());
        return room.disconnect();
      };
      room
        .on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === Track.Kind.Audio) {
            const el = track.attach();
            el.setAttribute("data-call-audio", "");
            document.body.appendChild(el);
            audioEls.push(el);
          }
        })
        .on(RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach((el) => el.remove());
        })
        .on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!room.canPlaybackAudio))
        .on(RoomEvent.Reconnecting, () => setMedia("reconnecting"))
        .on(RoomEvent.Reconnected, () => setMedia("connected"))
        .on(RoomEvent.Disconnected, (reason) => {
          if (cancelled || closing) return;
          setMedia("disconnected");
          if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
            setError("別の端末でこの通話に参加したため、この端末の接続を終了しました");
            setCanRejoin(true);
            return;
          }
          // The room was closed by the server: the call is over, the status poll shows the result.
          if (reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.PARTICIPANT_REMOVED) return;
          setError("音声の接続が切れました。再接続しています…");
          setCanRejoin(true);
          retryLater();
        })
        .on(RoomEvent.MediaDevicesChanged, async () => {
          setOutputs(await Room.getLocalDevices("audiooutput").catch(() => []));
        });
      try {
        await room.connect(tk.url, tk.token, { autoSubscribe: true });
      } catch {
        await close();
        return fail(CONNECT_ERROR, true);
      }
      if (cancelled) {
        await close();
        return;
      }
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch (e) {
        await close();
        return fail(MediaDeviceFailure.getFailure(e) ? MIC_ERROR : CONNECT_ERROR, false);
      }
      if (cancelled) {
        await close();
        return;
      }
      autoTries.current = 0;
      setMedia("connected");
      // Playback may be refused without a recent tap (reload, opened from a notification). The call
      // itself is fine: keep the room and ask for one tap instead of failing the connection.
      startAudioRef.current = () => {
        room.startAudio().then(
          () => setAudioBlocked(!room.canPlaybackAudio),
          () => setAudioBlocked(true),
        );
      };
      startAudioRef.current();
      // Muting keeps the track published (muted), so it never interrupts billing or reconnects anything.
      muteRef.current = (m) => void room.localParticipant.setMicrophoneEnabled(!m);
      if (mutedRef.current) muteRef.current(true);
      outputRef.current = (id) => void room.switchActiveDevice("audiooutput", id);
      cleanupRef.current = () => void close();
      setOutputs(await Room.getLocalDevices("audiooutput").catch(() => []));
    }

    void join();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [sessionId, enabled, attempt]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    muteRef.current(next);
    setMuted(next);
  }, []);
  const selectOutput = useCallback((id: string) => outputRef.current(id), []);
  const enableAudio = useCallback(() => startAudioRef.current(), []);
  const rejoin = useCallback(() => {
    autoTries.current = 0;
    setAttempt((a) => a + 1);
  }, []);
  const leave = useCallback(() => {
    leftRef.current = true;
    cleanupRef.current?.();
    cleanupRef.current = null;
    setMedia("disconnected");
    setCanRejoin(false);
  }, []);

  return { media, muted, error, outputs, canSelectOutput, toggleMute, selectOutput, leave, audioBlocked, enableAudio, canRejoin, rejoin };
}
