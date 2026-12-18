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
    let ctx: AudioContext | undefined;
    let stream: MediaStream | undefined;
    (async () => {
      if (!phoneQuality) {
        await room.localParticipant.setMicrophoneEnabled(true);
        return;
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      ctx = new AudioContext({ sampleRate: 8000 });
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(stream).connect(dest);
      await room.localParticipant.publishTrack(dest.stream.getAudioTracks()[0]!, { source: Track.Source.Microphone });
    })();
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
    };
  }, [room, phoneQuality]);
  return null;
}
