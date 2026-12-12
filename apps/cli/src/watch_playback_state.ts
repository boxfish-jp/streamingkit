import { mkdir } from "node:fs/promises";
import { dirname, resolve as resolvePath } from "node:path";
import { watchFile } from "watch_file";
import {
  defaultPlaybackChannel,
  defaultPlaybackState,
  type PlaybackChannel,
  type PlaybackState,
  tryLoadPlaybackState,
} from "./playback_state.js";

type Watcher = Awaited<ReturnType<typeof watchFile>>;

export class WatchPlaybackState {
  private _path: string;
  private _state: PlaybackState = defaultPlaybackState();
  private _watcher: Watcher | null = null;
  private _ready: Promise<void>;
  private _disposed = false;
  private _reloadChain: Promise<void> = Promise.resolve();
  private _generation = 0;

  constructor(path: string) {
    this._path = resolvePath(path);
    this._ready = this._start();
  }

  get ready(): Promise<void> {
    return this._ready;
  }

  getChannel = (channel: number): PlaybackChannel => {
    const found = this._state.channels.find((item) => item.channel === channel);
    return found ? { ...found } : defaultPlaybackChannel(channel);
  };

  dispose = async (): Promise<void> => {
    this._disposed = true;
    const watcher = this._watcher;
    this._watcher = null;
    await watcher?.remove();
  };

  private _start = async (): Promise<void> => {
    await mkdir(dirname(this._path), { recursive: true });
    const watcher = await watchFile(dirname(this._path), ".json");
    if (this._disposed) {
      await watcher.remove();
      return;
    }
    this._watcher = watcher;
    watcher.on((_event, changedPath) => {
      if (this._disposed) return;
      if (resolvePath(changedPath) !== this._path) return;
      void this._reload();
    });
    await this._reload();
  };

  private _reload = (): Promise<void> => {
    const generation = ++this._generation;
    const run = this._reloadChain.then(async () => {
      const state = await tryLoadPlaybackState(this._path);
      if (!state || this._disposed || generation !== this._generation) return;
      this._state = state;
    });
    this._reloadChain = run.catch(() => {});
    return run;
  };
}
