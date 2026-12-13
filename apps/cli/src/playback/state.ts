import { randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface PlaybackChannel {
  channel: number;
  volume: number;
  muted: boolean;
  device: string;
}

export interface PlaybackState {
  version: number;
  channels: PlaybackChannel[];
}

export const PLAYBACK_CHANNEL_COUNT = 5;
export const DEFAULT_PLAYBACK_VOLUME = 50;
export const MAX_PLAYBACK_VOLUME = 200;
export const PLAYBACK_VOLUME_STEP = 5;
export const DEFAULT_PLAYBACK_DEVICE = "default";

export const defaultPlaybackChannel = (channel: number): PlaybackChannel => ({
  channel,
  volume: DEFAULT_PLAYBACK_VOLUME,
  muted: false,
  device: DEFAULT_PLAYBACK_DEVICE,
});

export const defaultPlaybackChannels = (): PlaybackChannel[] =>
  Array.from({ length: PLAYBACK_CHANNEL_COUNT }, (_, channel) =>
    defaultPlaybackChannel(channel),
  );

export const defaultPlaybackState = (): PlaybackState => ({
  version: 1,
  channels: defaultPlaybackChannels(),
});

export const resolvePlaybackStatePath = (preference?: string): string => {
  const specified = preference?.trim();
  if (specified) return specified;
  const configHome = process.env.XDG_CONFIG_HOME?.trim();
  const base = configHome || join(homedir(), ".config");
  return join(base, "livestream_kit", "playback.json");
};

export const clampPlaybackVolume = (volume: number): number => {
  if (!Number.isFinite(volume)) return DEFAULT_PLAYBACK_VOLUME;
  return Math.min(MAX_PLAYBACK_VOLUME, Math.max(0, Math.round(volume)));
};

const parsePlaybackChannel = (raw: unknown): PlaybackChannel | null => {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const channel = record.channel;
  if (
    typeof channel !== "number" ||
    !Number.isInteger(channel) ||
    channel < 0 ||
    channel >= PLAYBACK_CHANNEL_COUNT
  ) {
    return null;
  }
  const device =
    typeof record.device === "string" && record.device.trim()
      ? record.device.trim()
      : DEFAULT_PLAYBACK_DEVICE;
  return {
    channel,
    volume:
      typeof record.volume === "number"
        ? clampPlaybackVolume(record.volume)
        : DEFAULT_PLAYBACK_VOLUME,
    muted: typeof record.muted === "boolean" ? record.muted : false,
    device,
  };
};

export const parsePlaybackState = (raw: unknown): PlaybackState => {
  const state = defaultPlaybackState();
  if (!raw || typeof raw !== "object") return state;
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.channels)) return state;
  for (const item of record.channels) {
    const channel = parsePlaybackChannel(item);
    if (channel) state.channels[channel.channel] = channel;
  }
  return state;
};

export const loadPlaybackState = async (path: string): Promise<PlaybackState> =>
  (await tryLoadPlaybackState(path)) ?? defaultPlaybackState();

export const savePlaybackState = async (
  path: string,
  state: PlaybackState,
): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await rename(temporaryPath, path);
};

const STATE_LOCK_TIMEOUT_MS = 10_000;
const STATE_LOCK_STALE_MS = 10_000;
const STATE_LOCK_RETRY_MS = 10;

const lockPathOf = (path: string): string => `${path}.lock`;

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const parseLockContent = (
  content: string,
): { pid: number; token: string; createdAt: number } | null => {
  const [pidText, token, createdAtText] = content.trim().split("\n");
  const pid = Number(pidText);
  const createdAt = Number(createdAtText);
  if (
    !Number.isInteger(pid) ||
    pid <= 0 ||
    !token ||
    !Number.isFinite(createdAt)
  ) {
    return null;
  }
  return { pid, token, createdAt };
};

const stealStaleLock = async (path: string): Promise<boolean> => {
  const lockPath = lockPathOf(path);
  let content: string;
  try {
    content = await readFile(lockPath, "utf8");
  } catch {
    return false;
  }
  const parsed = parseLockContent(content);
  let stale = false;
  if (parsed) {
    stale =
      !isProcessAlive(parsed.pid) ||
      Date.now() - parsed.createdAt > STATE_LOCK_STALE_MS;
  } else {
    try {
      const info = await stat(lockPath);
      stale = Date.now() - info.mtimeMs > STATE_LOCK_STALE_MS;
    } catch {
      return false;
    }
  }
  if (!stale) return false;
  const stolePath = `${lockPath}.stale.${process.pid}.${randomUUID()}`;
  try {
    await rename(lockPath, stolePath);
  } catch {
    return false;
  }
  await unlink(stolePath).catch(() => {});
  return true;
};

const acquirePlaybackStateLock = async (
  path: string,
): Promise<{ token: string }> => {
  await mkdir(dirname(path), { recursive: true });
  const lockPath = lockPathOf(path);
  const token = `${process.pid}:${randomUUID()}`;
  const deadline = Date.now() + STATE_LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      const handle = await open(lockPath, "wx");
      try {
        await handle.writeFile(
          `${process.pid}\n${token}\n${Date.now()}\n`,
          "utf8",
        );
      } finally {
        await handle.close();
      }
      return { token };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    if (await stealStaleLock(path)) continue;
    if (Date.now() >= deadline) {
      throw new Error(
        `再生状態ファイルのロック取得がタイムアウトしました: ${path}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, STATE_LOCK_RETRY_MS));
  }
};

const releasePlaybackStateLock = async (
  path: string,
  token: string,
): Promise<void> => {
  const lockPath = lockPathOf(path);
  const releasingPath = `${lockPath}.releasing.${randomUUID()}`;
  try {
    await rename(lockPath, releasingPath);
  } catch {
    return;
  }
  const content = await readFile(releasingPath, "utf8").catch(() => null);
  const parsed = content ? parseLockContent(content) : null;
  if (content !== null && parsed?.token !== token) {
    await rename(releasingPath, lockPath).catch(() => {});
  }
  await unlink(releasingPath).catch(() => {});
};

export const tryLoadPlaybackState = async (
  path: string,
): Promise<PlaybackState | null> => {
  try {
    const text = await readFile(path, "utf8");
    return parsePlaybackState(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
};

export const updatePlaybackState = async (
  path: string,
  update: (state: PlaybackState) => PlaybackChannel,
): Promise<PlaybackChannel> => {
  const lock = await acquirePlaybackStateLock(path);
  try {
    const state = await loadPlaybackState(path);
    const updated = update(state);
    await savePlaybackState(path, state);
    return updated;
  } finally {
    await releasePlaybackStateLock(path, lock.token);
  }
};

const findPlaybackChannel = (
  state: PlaybackState,
  channel: number,
): PlaybackChannel => {
  const found = state.channels.find((item) => item.channel === channel);
  if (!found) throw new Error(`Invalid channel: ${channel}`);
  return found;
};

export const adjustPlaybackVolume = (
  state: PlaybackState,
  channel: number,
  delta: number,
): PlaybackChannel => {
  const target = findPlaybackChannel(state, channel);
  target.volume = clampPlaybackVolume(target.volume + delta);
  target.muted = false;
  return { ...target };
};

export const setPlaybackVolume = (
  state: PlaybackState,
  channel: number,
  volume: number,
): PlaybackChannel => {
  const target = findPlaybackChannel(state, channel);
  target.volume = clampPlaybackVolume(volume);
  target.muted = false;
  return { ...target };
};

export const togglePlaybackMute = (
  state: PlaybackState,
  channel: number,
): PlaybackChannel => {
  const target = findPlaybackChannel(state, channel);
  target.muted = !target.muted;
  return { ...target };
};

export const resetPlaybackChannel = (
  state: PlaybackState,
  channel: number,
): PlaybackChannel => {
  const target = findPlaybackChannel(state, channel);
  target.volume = DEFAULT_PLAYBACK_VOLUME;
  target.muted = false;
  target.device = DEFAULT_PLAYBACK_DEVICE;
  return { ...target };
};

export const setPlaybackDevice = (
  state: PlaybackState,
  channel: number,
  device: string,
): PlaybackChannel => {
  const target = findPlaybackChannel(state, channel);
  const specified = device.trim();
  target.device = specified || DEFAULT_PLAYBACK_DEVICE;
  return { ...target };
};
