"use client";

import { useEffect, useState } from "react";

interface AudioMessageProps {
  src: string;
  fallbackText?: string;
}

function withMp3Format(url: string): string {
  return url.includes("?") ? `${url}&format=mp3` : `${url}?format=mp3`;
}

/**
 * Native <audio> player that automatically requests server-side MP3
 * transcoding (?format=mp3) on browsers without Ogg/Opus support (Safari/iOS).
 */
export default function AudioMessage({ src, fallbackText }: AudioMessageProps) {
  const [audioSrc, setAudioSrc] = useState<string>(src);
  const [triedMp3, setTriedMp3] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    const probe = document.createElement("audio");
    const canOgg = probe.canPlayType("audio/ogg; codecs=opus") || probe.canPlayType("audio/ogg");
    if (!canOgg) {
      setAudioSrc(withMp3Format(src));
      setTriedMp3(true);
    } else {
      setAudioSrc(src);
      setTriedMp3(false);
    }
  }, [src]);

  if (failed) {
    return (
      <p className="mb-1 text-xs italic" style={{ color: "var(--wa-text-muted)" }}>
        {fallbackText || "🎤 Áudio indisponível"}
      </p>
    );
  }

  return (
    <audio
      key={audioSrc}
      controls
      preload="metadata"
      src={audioSrc}
      onError={() => {
        if (!triedMp3) {
          setTriedMp3(true);
          setAudioSrc(withMp3Format(src));
        } else {
          setFailed(true);
        }
      }}
      className="mb-1 h-10 max-w-full"
      style={{ minWidth: "230px" }}
    />
  );
}
