"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface AudioMessageProps {
  src: string;
  fallbackText?: string;
}

/** Encodes decoded PCM Float32 channels into a standard 16-bit PCM WAV Blob. */
function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const numChannels = channels.length;
  const numFrames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function isOggContainer(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x4f && // 'O'
    bytes[1] === 0x67 && // 'g'
    bytes[2] === 0x67 && // 'g'
    bytes[3] === 0x53    // 'S'
  );
}

/**
 * Audio player with automatic Ogg/Opus WASM decoding fallback for browsers
 * (like iOS/macOS Safari) that do not natively play WhatsApp .ogg voice notes.
 */
export default function AudioMessage({ src, fallbackText }: AudioMessageProps) {
  const [mode, setMode] = useState<"native" | "needs-decode" | "loading" | "decoded" | "error">("native");
  const [decodedUrl, setDecodedUrl] = useState<string | null>(null);
  const [autoPlay, setAutoPlay] = useState(false);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const probe = document.createElement("audio");
    const canOgg = probe.canPlayType("audio/ogg; codecs=opus") || probe.canPlayType("audio/ogg");
    if (!canOgg) {
      setMode("needs-decode");
    }
  }, []);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  const decodeAudio = useCallback(
    async (playAfter: boolean) => {
      setMode("loading");
      setAutoPlay(playAfter);
      try {
        const res = await fetch(src);
        if (!res.ok) {
          setMode("error");
          return;
        }
        const raw = new Uint8Array(await res.arrayBuffer());
        let blob: Blob;

        if (isOggContainer(raw)) {
          const { OggOpusDecoder } = await import("ogg-opus-decoder");
          const decoder = new OggOpusDecoder();
          try {
            await decoder.ready;
            const { channelData, sampleRate } = await decoder.decodeFile(raw);
            if (!channelData.length || !channelData[0]?.length) {
              throw new Error("Áudio Ogg vazio");
            }
            blob = encodeWav(channelData, sampleRate);
          } finally {
            decoder.free();
          }
        } else {
          const contentType = res.headers.get("content-type") || "audio/mpeg";
          blob = new Blob([raw], { type: contentType });
        }

        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current);
        }
        const url = URL.createObjectURL(blob);
        blobUrlRef.current = url;
        setDecodedUrl(url);
        setMode("decoded");
      } catch {
        setMode("error");
      }
    },
    [src]
  );

  if (mode === "error") {
    return (
      <p className="mb-1 text-xs italic" style={{ color: "var(--wa-text-muted)" }}>
        {fallbackText || "🎤 Áudio indisponível"}
      </p>
    );
  }

  if (mode === "needs-decode" || mode === "loading") {
    return (
      <button
        type="button"
        onClick={() => decodeAudio(true)}
        disabled={mode === "loading"}
        className="mb-1 flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-opacity disabled:opacity-60"
        style={{
          minWidth: "230px",
          background: "color-mix(in srgb, var(--wa-text) 10%, transparent)",
          color: "var(--wa-text)",
        }}
      >
        <span>{mode === "loading" ? "⏳" : "▶"}</span>
        <span>{mode === "loading" ? "Carregando áudio..." : "Ouvir áudio"}</span>
      </button>
    );
  }

  if (mode === "decoded" && decodedUrl) {
    return (
      <audio
        controls
        autoPlay={autoPlay}
        src={decodedUrl}
        className="mb-1 h-10 max-w-full"
        style={{ minWidth: "230px" }}
      />
    );
  }

  return (
    <audio
      controls
      preload="metadata"
      src={src}
      onError={() => decodeAudio(false)}
      className="mb-1 h-10 max-w-full"
      style={{ minWidth: "230px" }}
    />
  );
}
