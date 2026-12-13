import { readFile } from "node:fs/promises";
import type { ErrorMessage, Message, NotifyMessage } from "kit_models";

type EnqueuePlayback = (channel: number, buffer: Uint8Array) => void;
type EmitPlaybackMessage = (message: Message) => void;

const NOTIFICATION_CHANNEL = 4;
const PING_INTERVAL_MS = 30_000;
const ERROR_SOUND_INTERVAL_MS = 60_000;

const NOTIFY_SOUND_FILES: Partial<Record<NotifyMessage["status"], string>> = {
  clientSocketConnected: "client_socket_connected.wav",
  successfulAddSpotifyQueue: "spotify_add_queue.wav",
  startNicoNicoStreaming: "start_niconico_streaming.wav",
  endNicoNicoStreaming: "end_niconico_streaming.wav",
  startYoutubeStreaming: "start_youtube_streaming.wav",
  endYoutubeStreaming: "end_youtube_streaming.wav",
};

const ERROR_SOUND_FILES: Partial<Record<ErrorMessage["status"], string>> = {
  clientSocketConnection: "client_socket_connection_error.wav",
  clientSocketDisconnected: "client_socket_disconnected.wav",
  serverFailedToGetSpotifyToken: "server_failed_to_get_spotify_token.wav",
  serverFailedToAddSpotifyQueue: "server_failed_to_add_spotify_queue.wav",
  serverSpotifyTokenNotFound: "server_spotify_token_not_found.wav",
  serverStopComment: "server_stop_comment.wav",
  serverWatchComment: "server_watch_comment.wav",
  serverGetStreamInfo: "server_get_stream_info.wav",
  serverSynthesize: "server_synthesize.wav",
  serverReadEducation: "server_read_education.wav",
  serverWriteEducation: "server_write_education.wav",
};

interface PlaybackSoundsOptions {
  enqueue: EnqueuePlayback;
  emitMessage: EmitPlaybackMessage;
}

export class PlaybackSounds {
  private _enqueue: EnqueuePlayback;
  private _emitMessage: EmitPlaybackMessage;
  private _soundBuffers = new Map<string, Uint8Array>();
  private _lastError = { status: "", time: 0 };
  private _pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: PlaybackSoundsOptions) {
    this._enqueue = options.enqueue;
    this._emitMessage = options.emitMessage;
  }

  handleMessage = (message: Message): void => {
    if (message.type === "synthesized") {
      this._enqueue(message.channel, message.buffer);
      return;
    }
    if (message.type === "error") {
      void this._handleError(message.status, message.time);
      return;
    }
    if (message.type === "notify") {
      const file = NOTIFY_SOUND_FILES[message.status];
      if (file) void this._playSoundFile(file);
    }
  };

  handleConnect = (): void => {
    const file = NOTIFY_SOUND_FILES.clientSocketConnected;
    if (file) void this._playSoundFile(file);
  };

  handleDisconnect = (): void => {
    void this._handleError("clientSocketDisconnected", Date.now());
  };

  handleConnectError = (): void => {
    void this._handleError("clientSocketConnection", Date.now());
  };

  startPing = (): void => {
    if (this._pingTimer) return;
    this._pingTimer = setInterval(() => {
      this._emitMessage({ type: "ping", who: "client" });
    }, PING_INTERVAL_MS);
  };

  dispose = (): void => {
    if (this._pingTimer) clearInterval(this._pingTimer);
    this._pingTimer = null;
  };

  private _handleError = async (
    status: ErrorMessage["status"],
    time: number,
  ): Promise<void> => {
    const file = ERROR_SOUND_FILES[status];
    if (!file) return;
    if (status === "clientSocketConnection") {
      if (
        this._lastError.status !== status &&
        this._lastError.time + ERROR_SOUND_INTERVAL_MS < time
      ) {
        this._lastError = { status, time: Date.now() };
        await this._playSoundFile(file);
      }
      return;
    }
    if (status === "clientSocketDisconnected") {
      if (
        this._lastError.status !== status ||
        this._lastError.time + ERROR_SOUND_INTERVAL_MS < time
      ) {
        this._lastError = { status, time: Date.now() };
        await this._playSoundFile(file);
      }
      return;
    }
    this._lastError = { status, time: Date.now() };
    await this._playSoundFile(file);
  };

  private _playSoundFile = async (file: string): Promise<void> => {
    try {
      this._enqueue(NOTIFICATION_CHANNEL, await this._loadSoundFile(file));
    } catch (error) {
      console.error(`playback: 効果音の読み込みに失敗しました: ${file}`, error);
    }
  };

  private _loadSoundFile = async (file: string): Promise<Uint8Array> => {
    const cached = this._soundBuffers.get(file);
    if (cached) return cached;
    const url = new URL(`../../assets/${file}`, import.meta.url);
    const buffer = await readFile(url);
    this._soundBuffers.set(file, buffer);
    return buffer;
  };
}
