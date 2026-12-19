"use client";
import { useEffect } from "react";
import { useRoomContext } from "@livekit/components-react";
import { Track } from "livekit-client";

/**
 * Publishes the microphone. With phoneQuality on, audio is resampled to 8 kHz first,
 * so rehearsals sound like a real phone line (what the speech-to-text will get from the dialler).
 */
export function Mic({ phoneQuality }: { phoneQuality: boolean }) {
  const room = useRoomContext();
  useEffect(() => {
    let cancelled = false;
    let ctx: AudioContext | undefined;
    let stream: MediaStream | undefined;
    let published: MediaStreamTrack | undefined;

    (async () => {
      if (!phoneQuality) {
        await room.localParticipant.setMicrophoneEnabled(true);
        return;
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (cancelled) return stream.getTracks().forEach((t) => t.stop());
      ctx = new AudioContext({ sampleRate: 8000 });
      // Created outside a click, so browsers start it suspended: it would send silence until resumed.
      await ctx.resume();
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(stream).connect(dest);
      const track = dest.stream.getAudioTracks()[0]!;
      if (cancelled) return;
      await room.localParticipant.publishTrack(track, { source: Track.Source.Microphone });
      if (cancelled) return void room.localParticipant.unpublishTrack(track);
      published = track;
    })().catch((err) => console.error("microphone setup failed", err));

    return () => {
      // React runs effects twice in dev: unpublish this run's track so the agent never listens to a dead one.
      cancelled = true;
      if (published) void room.localParticipant.unpublishTrack(published);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
    };
  }, [room, phoneQuality]);
  return null;
}
