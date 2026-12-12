import { execFile } from "node:child_process";

export const runPlaybackCli = (
  command: string,
  args: string[],
  playbackConfigPath?: string,
): Promise<string> =>
  new Promise((resolve, reject) => {
    const fullArgs = playbackConfigPath
      ? [...args, "--playback-config", playbackConfigPath]
      : args;
    execFile(
      command,
      fullArgs,
      { maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
  });

export const runPlaybackCliJson = async <T>(
  command: string,
  args: string[],
  playbackConfigPath?: string,
): Promise<T> =>
  JSON.parse(await runPlaybackCli(command, args, playbackConfigPath)) as T;
