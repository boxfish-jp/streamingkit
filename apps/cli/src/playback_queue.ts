import { PlaybackPlayer, type PlaybackRequest } from "./playback_player.js";
import {
  defaultPlaybackChannel,
  PLAYBACK_CHANNEL_COUNT,
  type PlaybackChannel,
} from "./playback_state.js";

export interface PlaybackQueueItem {
  channel: number;
  buffer: Uint8Array;
}

export interface PlaybackPlayerLike {
  play: (request: PlaybackRequest, signal?: AbortSignal) => Promise<boolean>;
}

type GetPlaybackChannel = (channel: number) => PlaybackChannel;

const queueIndexOf = (channel: number): number => {
  if (channel === 0 || channel === 1) return 0;
  if (channel === 2 || channel === 3) return 1;
  return 2;
};

class PlaybackQueue {
  private _items: PlaybackQueueItem[] = [];
  private _player: PlaybackPlayerLike;
  private _getChannel: GetPlaybackChannel;
  private _playing: Promise<void> | null = null;
  private _abortController: AbortController | null = null;
  private _disposed = false;

  constructor(player: PlaybackPlayerLike, getChannel: GetPlaybackChannel) {
    this._player = player;
    this._getChannel = getChannel;
  }

  add = (item: PlaybackQueueItem): void => {
    if (this._disposed) return;
    this._items.push(item);
    void this._play();
  };

  dispose = async (): Promise<void> => {
    this._disposed = true;
    this._items = [];
    this._abortController?.abort();
    await this._playing?.catch(() => {});
  };

  private _play = (): Promise<void> => {
    if (this._playing) return this._playing;
    const abortController = new AbortController();
    this._abortController = abortController;
    this._playing = (async (): Promise<void> => {
      try {
        while (!this._disposed && this._items.length > 0) {
          const item = this._items.shift();
          if (!item) break;
          const channel = this._getChannel(item.channel);
          if (channel.muted || channel.volume === 0) continue;
          await this._player.play(
            { channel, buffer: item.buffer },
            abortController.signal,
          );
        }
      } finally {
        this._playing = null;
        this._abortController = null;
        if (!this._disposed && this._items.length > 0) void this._play();
      }
    })();
    return this._playing;
  };
}

export class PlaybackQueues {
  private _queues: PlaybackQueue[];

  constructor(
    getChannel: GetPlaybackChannel,
    player: PlaybackPlayerLike = new PlaybackPlayer(),
  ) {
    const getChannelWithFallback = (channel: number): PlaybackChannel => {
      try {
        return getChannel(channel);
      } catch {
        return defaultPlaybackChannel(channel);
      }
    };
    this._queues = [0, 1, 2].map(
      () => new PlaybackQueue(player, getChannelWithFallback),
    );
  }

  enqueue = (item: PlaybackQueueItem): void => {
    if (
      !Number.isInteger(item.channel) ||
      item.channel < 0 ||
      item.channel >= PLAYBACK_CHANNEL_COUNT
    ) {
      console.error(`playback: 不正なチャンネルです: ${item.channel}`);
      return;
    }
    this._queues[queueIndexOf(item.channel)].add(item);
  };

  dispose = async (): Promise<void> => {
    await Promise.all(this._queues.map((queue) => queue.dispose()));
  };
}
