import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listAudioSinks } from "./playback_devices.js";
import {
  DEFAULT_PLAYBACK_DEVICE,
  type PlaybackChannel,
} from "./playback_state.js";

export interface PlaybackRequest {
  channel: PlaybackChannel;
  buffer: Uint8Array;
}

const PLAYBACK_TIMEOUT_MS = 30_000;
const SINK_CACHE_MS = 10_000;
const STDERR_TAIL_LENGTH = 4_096;

let cachedSinkNames: { names: Set<string>; expiresAt: number } | null = null;

const abortError = (): Error => {
  const error = new Error("再生が中断されました");
  error.name = "AbortError";
  return error;
};

const runProcess = (
  command: string,
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let timedOut = false;
    let settled = false;
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-STDERR_TAIL_LENGTH);
    });
    const settle = (action: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      action();
    };
    const onAbort = (): void => {
      child.kill("SIGKILL");
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (error) => {
      settle(() => reject(error));
    });
    child.on("close", (code, closeSignal) => {
      settle(() => {
        if (signal?.aborted) {
          reject(abortError());
          return;
        }
        if (timedOut) {
          reject(
            new Error(
              `${command} が ${timeoutMs}ms でタイムアウトしました: ${stderr.trim()}`,
            ),
          );
          return;
        }
        if (code === 0) {
          resolve();
          return;
        }
        const detail = closeSignal
          ? `signal ${closeSignal}`
          : `code ${String(code)}`;
        reject(new Error(`${command} exited with ${detail}: ${stderr.trim()}`));
      });
    });
  });

const resolveSinkName = async (device: string): Promise<string | null> => {
  if (device === DEFAULT_PLAYBACK_DEVICE) return null;
  const now = Date.now();
  if (!cachedSinkNames || cachedSinkNames.expiresAt <= now) {
    try {
      const sinks = await listAudioSinks();
      cachedSinkNames = {
        names: new Set(sinks.map((sink) => sink.name)),
        expiresAt: now + SINK_CACHE_MS,
      };
    } catch {
      return null;
    }
  }
  return cachedSinkNames.names.has(device) ? device : null;
};

export class PlaybackPlayer {
  play = async (
    request: PlaybackRequest,
    signal?: AbortSignal,
  ): Promise<boolean> => {
    const { channel, buffer } = request;
    let directory: string | null = null;
    try {
      if (signal?.aborted) return false;
      directory = await mkdtemp(join(tmpdir(), "livestream-kit-playback-"));
      const inputPath = join(directory, "input");
      const outputPath = join(directory, "output.wav");
      await writeFile(inputPath, buffer);
      const gain = channel.volume / 50;
      await runProcess(
        "ffmpeg",
        [
          "-v",
          "error",
          "-y",
          "-i",
          inputPath,
          "-af",
          `volume=${gain}`,
          "-f",
          "wav",
          outputPath,
        ],
        PLAYBACK_TIMEOUT_MS,
        signal,
      );
      const sinkName = await resolveSinkName(channel.device);
      const args = sinkName ? ["--target", sinkName, outputPath] : [outputPath];
      try {
        await runProcess("pw-play", args, PLAYBACK_TIMEOUT_MS, signal);
      } catch (error) {
        if (!sinkName || signal?.aborted) throw error;
        await runProcess("pw-play", [outputPath], PLAYBACK_TIMEOUT_MS, signal);
      }
      return true;
    } catch (error) {
      if (!signal?.aborted) {
        console.error(
          `playback: チャンネル${channel.channel}の再生に失敗しました`,
          error,
        );
      }
      return false;
    } finally {
      if (directory) {
        await rm(directory, { recursive: true, force: true }).catch(() => {});
      }
    }
  };
}
