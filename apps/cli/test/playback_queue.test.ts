import { describe, expect, test } from "vitest";
import {
  type PlaybackPlayerLike,
  PlaybackQueues,
} from "../src/playback/queue.js";
import {
  defaultPlaybackChannel,
  type PlaybackChannel,
} from "../src/playback/state.js";

class FakePlayer implements PlaybackPlayerLike {
  calls: { channel: number; signal?: AbortSignal }[] = [];
  private _releasers: (() => void)[] = [];

  play = (
    request: { channel: PlaybackChannel; buffer: Uint8Array },
    signal?: AbortSignal,
  ): Promise<boolean> => {
    this.calls.push({ channel: request.channel.channel, signal });
    return new Promise<boolean>((resolve) => {
      let finished = false;
      const finish = (value: boolean): void => {
        if (finished) return;
        finished = true;
        resolve(value);
      };
      this._releasers.push(() => finish(true));
      signal?.addEventListener("abort", () => finish(false), { once: true });
    });
  };

  releaseAll = (): void => {
    for (const release of this._releasers.splice(0)) release();
  };
}

const tick = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.resolve();
};

const createQueues = (
  player: FakePlayer,
  overrides: Partial<PlaybackChannel>[] = [],
): PlaybackQueues => {
  const channels = Array.from({ length: 5 }, (_, channel) => ({
    ...defaultPlaybackChannel(channel),
    ...overrides[channel],
  }));
  return new PlaybackQueues(
    (channel) => channels[channel] ?? defaultPlaybackChannel(channel),
    player,
  );
};

const item = (channel: number) => ({
  channel,
  buffer: new Uint8Array([1, 2, 3]),
});

describe("PlaybackQueues", () => {
  test("同系統のチャンネルは直列に再生する", async () => {
    const player = new FakePlayer();
    const queues = createQueues(player);

    queues.enqueue(item(0));
    queues.enqueue(item(1));
    await tick();

    expect(player.calls.map((call) => call.channel)).toEqual([0]);

    player.releaseAll();
    await tick();

    expect(player.calls.map((call) => call.channel)).toEqual([0, 1]);

    player.releaseAll();
    await queues.dispose();
  });

  test("別系統のチャンネルは並列に再生する", async () => {
    const player = new FakePlayer();
    const queues = createQueues(player);

    queues.enqueue(item(0));
    queues.enqueue(item(2));
    await tick();

    expect(player.calls.map((call) => call.channel).sort()).toEqual([0, 2]);

    player.releaseAll();
    await queues.dispose();
  });

  test("ミュート中と音量0のチャンネルは再生しない", async () => {
    const player = new FakePlayer();
    const queues = createQueues(player, [{ muted: true }, { volume: 0 }]);

    queues.enqueue(item(0));
    queues.enqueue(item(1));
    await tick();

    expect(player.calls).toEqual([]);
    await queues.dispose();
  });

  test("disposeで再生中を中断し、待機中の項目を捨てる", async () => {
    const player = new FakePlayer();
    const queues = createQueues(player);

    queues.enqueue(item(0));
    queues.enqueue(item(1));
    await tick();
    expect(player.calls.map((call) => call.channel)).toEqual([0]);

    await queues.dispose();

    expect(player.calls[0].signal?.aborted).toBe(true);
    expect(player.calls.map((call) => call.channel)).toEqual([0]);
  });
});
