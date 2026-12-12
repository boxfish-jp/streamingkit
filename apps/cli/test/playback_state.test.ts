import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  adjustPlaybackVolume,
  defaultPlaybackState,
  loadPlaybackState,
  parsePlaybackState,
  resetPlaybackChannel,
  savePlaybackState,
  setPlaybackDevice,
  setPlaybackVolume,
  togglePlaybackMute,
  updatePlaybackState,
} from "../src/playback_state.js";

const temporaryDirectories: string[] = [];

const createTemporaryDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), "playback-state-test-"));
  temporaryDirectories.push(directory);
  return directory;
};

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("parsePlaybackState", () => {
  test("壊れた入力で既定値を返す", () => {
    expect(parsePlaybackState(null)).toEqual(defaultPlaybackState());
    expect(parsePlaybackState("broken")).toEqual(defaultPlaybackState());
    expect(parsePlaybackState({ channels: "broken" })).toEqual(
      defaultPlaybackState(),
    );
  });

  test("範囲外のvolumeを0から200へクランプする", () => {
    const state = parsePlaybackState({
      version: 1,
      channels: [
        { channel: 0, volume: 250, muted: false, device: "default" },
        { channel: 1, volume: -5, muted: true, device: "speaker" },
      ],
    });

    expect(state.channels[0].volume).toBe(200);
    expect(state.channels[1].volume).toBe(0);
    expect(state.channels[1].muted).toBe(true);
    expect(state.channels[1].device).toBe("speaker");
  });

  test("欠けたチャンネルを既定値で補う", () => {
    const state = parsePlaybackState({
      version: 1,
      channels: [{ channel: 4, volume: 120, muted: true, device: "default" }],
    });

    expect(state.channels).toHaveLength(5);
    expect(state.channels[0]).toEqual({
      channel: 0,
      volume: 50,
      muted: false,
      device: "default",
    });
    expect(state.channels[4].volume).toBe(120);
  });

  test("不正なチャンネル番号の項目を捨てる", () => {
    const state = parsePlaybackState({
      version: 1,
      channels: [
        { channel: 9, volume: 200, muted: true, device: "speaker" },
        { channel: "0", volume: 200, muted: true, device: "speaker" },
      ],
    });

    expect(state).toEqual(defaultPlaybackState());
  });
});

describe("loadPlaybackState", () => {
  test("ファイルが無い場合に既定値を返す", async () => {
    const directory = await createTemporaryDirectory();

    await expect(
      loadPlaybackState(join(directory, "missing.json")),
    ).resolves.toEqual(defaultPlaybackState());
  });

  test("壊れたJSONの場合に既定値を返す", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "playback.json");
    await writeFile(path, "broken json", "utf8");

    await expect(loadPlaybackState(path)).resolves.toEqual(
      defaultPlaybackState(),
    );
  });
});

describe("savePlaybackState", () => {
  test("保存した状態を読み戻せる", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "nested", "livestream_kit", "playback.json");
    const state = defaultPlaybackState();
    state.channels[2].volume = 90;
    state.channels[2].device = "speaker";

    await savePlaybackState(path, state);

    await expect(loadPlaybackState(path)).resolves.toEqual(state);
  });
});

describe("adjustPlaybackVolume", () => {
  test("チャンネルの音量を5ずつ増減する", () => {
    const state = defaultPlaybackState();

    expect(adjustPlaybackVolume(state, 0, 5).volume).toBe(55);
    expect(adjustPlaybackVolume(state, 0, -5).volume).toBe(50);
  });

  test("ミュート中に音量を変えるとミュートを解除する", () => {
    const state = defaultPlaybackState();
    state.channels[1].muted = true;

    const updated = adjustPlaybackVolume(state, 1, 5);

    expect(updated.volume).toBe(55);
    expect(updated.muted).toBe(false);
  });

  test("上限で音量を止める", () => {
    const state = defaultPlaybackState();
    state.channels[0].volume = 200;

    expect(adjustPlaybackVolume(state, 0, 5).volume).toBe(200);
  });

  test("不正なチャンネル番号で例外を投げる", () => {
    const state = defaultPlaybackState();

    expect(() => adjustPlaybackVolume(state, 9, 5)).toThrow();
  });
});

describe("setPlaybackVolume", () => {
  test("チャンネルの音量を指定値に設定してミュートを解除する", () => {
    const state = defaultPlaybackState();
    state.channels[3].muted = true;

    const updated = setPlaybackVolume(state, 3, 300);

    expect(updated.volume).toBe(200);
    expect(updated.muted).toBe(false);
  });
});

describe("togglePlaybackMute", () => {
  test("チャンネルのミュートを切替える", () => {
    const state = defaultPlaybackState();

    expect(togglePlaybackMute(state, 4).muted).toBe(true);
    expect(togglePlaybackMute(state, 4).muted).toBe(false);
  });
});

describe("resetPlaybackChannel", () => {
  test("チャンネルを既定値へ戻す", () => {
    const state = defaultPlaybackState();
    state.channels[0].volume = 190;
    state.channels[0].muted = true;
    state.channels[0].device = "speaker";

    expect(resetPlaybackChannel(state, 0)).toEqual({
      channel: 0,
      volume: 50,
      muted: false,
      device: "default",
    });
  });
});

describe("updatePlaybackState", () => {
  test("並行した音量アップが更新を失わず上限へ届く", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "playback.json");
    const state = defaultPlaybackState();
    state.channels[0].volume = 0;
    await savePlaybackState(path, state);

    await Promise.all(
      Array.from({ length: 20 }, () =>
        updatePlaybackState(path, (current) =>
          adjustPlaybackVolume(current, 0, 5),
        ),
      ),
    );

    const loaded = await loadPlaybackState(path);
    expect(loaded.channels[0].volume).toBe(100);
  });

  test("保持者が死んだロックを奪って更新できる", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "playback.json");
    await writeFile(
      `${path}.lock`,
      `99999999\ndead-token\n${Date.now()}\n`,
      "utf8",
    );

    const updated = await updatePlaybackState(path, (current) =>
      adjustPlaybackVolume(current, 1, 5),
    );

    expect(updated.volume).toBe(55);
    expect((await loadPlaybackState(path)).channels[1].volume).toBe(55);
    await expect(stat(`${path}.lock`)).rejects.toThrow();
  });
});

describe("setPlaybackDevice", () => {
  test("チャンネルの出力先を設定する", () => {
    const state = defaultPlaybackState();

    expect(setPlaybackDevice(state, 2, "speaker").device).toBe("speaker");
  });
});
