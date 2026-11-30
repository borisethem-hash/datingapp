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
}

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
  const cleanupRef = useRef<(() => void) | null>(null);
  const muteRef = useRef<(m: boolean) => void>(() => undefined);
  const outputRef = useRef<(id: string) => void>(() => undefined);
  const canSelectOutput = typeof window !== "undefined" && typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function join() {
      setMedia("connecting");
      setError(null);
      let tk: TokenResponse;
      try {
        tk = await api<TokenResponse>("/api/calls/token", { body: { sessionId } });
      } catch (e) {
        setError(e instanceof Error ? e.message : "参加できませんでした");
        setMedia("error");
        return;
      }
      if (cancelled) return;
      if (tk.provider === "demo") return joinDemo(tk.token);
      return joinLiveKit(tk);
    }

    async function joinDemo(token: string) {
      const connectionId = `c-${crypto.randomUUID().slice(0, 18)}`;
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        setError("マイクが使用できません。ブラウザの設定でマイクを許可してください");
        setMedia("error");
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
      if (cancelled) return;
      setMedia("connected");
      const beat = setInterval(() => void send("heartbeat"), 5000);
      const onHide = () => void send("left");
      window.addEventListener("pagehide", onHide);
      muteRef.current = (m) => stream?.getAudioTracks().forEach((t) => (t.enabled = !m));
      cleanupRef.current = () => {
        clearInterval(beat);
        window.removeEventListener("pagehide", onHide);
        stream?.getTracks().forEach((t) => t.stop());
        void send("left");
      };
    }

    async function joinLiveKit(tk: TokenResponse) {
      const { Room, RoomEvent, Track, DisconnectReason } = await import("livekit-client");
      const room = new Room({ adaptiveStream: false, dynacast: false, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const audioEls: HTMLMediaElement[] = [];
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
        .on(RoomEvent.Reconnecting, () => setMedia("reconnecting"))
        .on(RoomEvent.Reconnected, () => setMedia("connected"))
        .on(RoomEvent.Disconnected, (reason) => {
          setMedia("disconnected");
          if (reason === DisconnectReason.DUPLICATE_IDENTITY) setError("別の端末でこの通話に参加したため、この端末の接続を終了しました");
        })
        .on(RoomEvent.MediaDevicesChanged, async () => {
          setOutputs(await Room.getLocalDevices("audiooutput"));
        });
      try {
        await room.connect(tk.url, tk.token, { autoSubscribe: true });
        await room.localParticipant.setMicrophoneEnabled(true);
        await room.startAudio();
      } catch {
        setError("音声に接続できませんでした。通信環境とマイクの許可をご確認ください");
        setMedia("error");
        await room.disconnect();
        return;
      }
      if (cancelled) {
        await room.disconnect();
        return;
      }
      setMedia("connected");
      setOutputs(await Room.getLocalDevices("audiooutput").catch(() => []));
      muteRef.current = (m) => void room.localParticipant.setMicrophoneEnabled(!m);
      outputRef.current = (id) => void room.switchActiveDevice("audiooutput", id);
      cleanupRef.current = () => {
        audioEls.forEach((el) => el.remove());
        void room.disconnect();
      };
    }

    void join();
    return () => {
      cancelled = true;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [sessionId, enabled]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      muteRef.current(!m);
      return !m;
    });
  }, []);
  const selectOutput = useCallback((id: string) => outputRef.current(id), []);
  const leave = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    setMedia("disconnected");
  }, []);

  return { media, muted, error, outputs, canSelectOutput, toggleMute, selectOutput, leave };
}
