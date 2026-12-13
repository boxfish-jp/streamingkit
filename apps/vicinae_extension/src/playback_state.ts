import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export interface PlaybackChannel {
  channel: number;
  volume: number;
  muted: boolean;
  device: string;
}

export interface AudioSink {
  name: string;
  description: string;
  isDefault: boolean;
}

export const PLAYBACK_CHANNEL_COUNT = 5;

export const expandHome = (path: string): string => {
  const trimmed = path.trim();
  if (!trimmed || trimmed === "~")
    return join(homedir(), ".config", "livestream_kit", "playback.json");
  if (trimmed.startsWith("~/")) return join(homedir(), trimmed.slice(2));
  return trimmed;
};

export const defaultPlaybackChannels = (): PlaybackChannel[] =>
  Array.from({ length: PLAYBACK_CHANNEL_COUNT }, (_, channel) => ({
    channel,
    volume: 50,
    muted: false,
    device: "default",
  }));

const clampVolume = (volume: number): number => {
  if (!Number.isFinite(volume)) return 50;
  return Math.min(200, Math.max(0, Math.round(volume)));
};

export const loadPlaybackChannels = async (
  path: string,
): Promise<PlaybackChannel[]> => {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as {
      channels?: unknown;
    };
    if (!Array.isArray(parsed.channels)) return defaultPlaybackChannels();
    const channels = defaultPlaybackChannels();
    for (const item of parsed.channels) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const channel = record.channel;
      if (
        typeof channel !== "number" ||
        !Number.isInteger(channel) ||
        channel < 0 ||
        channel >= PLAYBACK_CHANNEL_COUNT
      ) {
        continue;
      }
      channels[channel] = {
        channel,
        volume:
          typeof record.volume === "number" ? clampVolume(record.volume) : 50,
        muted: typeof record.muted === "boolean" ? record.muted : false,
        device:
          typeof record.device === "string" && record.device.trim()
            ? record.device.trim()
            : "default",
      };
    }
    return channels;
  } catch {
    return defaultPlaybackChannels();
  }
};
