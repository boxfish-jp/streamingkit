import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { YoutubeClient } from "../src/index.js";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  resolveURL: vi.fn(),
  getBasicInfo: vi.fn(),
  getInfo: vi.fn(),
}));

vi.mock("youtubei.js", () => ({
  default: { create: mocks.create },
  UniversalCache: vi.fn(),
  YTNodes: {},
}));

describe("YoutubeClient", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.create.mockResolvedValue({
      resolveURL: mocks.resolveURL,
      getBasicInfo: mocks.getBasicInfo,
      getInfo: mocks.getInfo,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("getLiveChatId", () => {
    test("配信中の場合はvideoIdを返す", async () => {
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "live-video-id" },
      });
      mocks.getBasicInfo.mockResolvedValue({
        basic_info: {
          is_live: true,
          start_timestamp: new Date(Date.now() - 60_000),
        },
      });

      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).resolves.toBe("live-video-id");
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          generate_session_locally: true,
          retrieve_player: false,
          retrieve_innertube_config: false,
        }),
      );
      expect(mocks.resolveURL).toHaveBeenCalledWith(
        "https://www.youtube.com/@boxfish_jp/live",
      );
      expect(mocks.getBasicInfo).toHaveBeenCalledWith("live-video-id");
    });

    test("未開始の場合はnullを返す", async () => {
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "upcoming-video-id" },
      });
      mocks.getBasicInfo.mockResolvedValue({
        basic_info: {
          is_live: false,
          is_upcoming: true,
        },
      });

      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).resolves.toBeNull();
    });

    test("オフラインの場合はnullを返す", async () => {
      mocks.resolveURL.mockResolvedValue({
        payload: { browseId: "UCqISdfvMMXfhgAJf-03pwXA" },
      });

      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).resolves.toBeNull();
      expect(mocks.getBasicInfo).not.toHaveBeenCalled();
    });

    test("配信中でstart_timestampがnullでもvideoIdを返す", async () => {
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "live-video-id" },
      });
      mocks.getBasicInfo.mockResolvedValue({
        basic_info: {
          is_live: true,
          start_timestamp: null,
        },
      });

      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).resolves.toBe("live-video-id");
    });

    test("配信中でstart_timestampが未来でもvideoIdを返す", async () => {
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "live-video-id" },
      });
      mocks.getBasicInfo.mockResolvedValue({
        basic_info: {
          is_live: true,
          start_timestamp: new Date(Date.now() + 60_000),
        },
      });

      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).resolves.toBe("live-video-id");
    });

    test("resolveURLが失敗した場合は例外を投げてcauseをログに出す", async () => {
      const error = Object.assign(new Error("resolve failed"), {
        cause: new Error("network error"),
      });
      mocks.resolveURL.mockRejectedValue(error);
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).rejects.toBe(error);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining(
          "YouTubeの配信ID取得に失敗しました: resolve failed",
        ),
        error.cause,
      );
    });

    test("getBasicInfoが失敗した場合は例外を投げてcauseをログに出す", async () => {
      const error = Object.assign(new Error("basic info failed"), {
        cause: new Error("network error"),
      });
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "live-video-id" },
      });
      mocks.getBasicInfo.mockRejectedValue(error);
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).rejects.toBe(error);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining(
          "YouTubeの配信ID取得に失敗しました: basic info failed",
        ),
        error.cause,
      );
    });

    test("Innertube生成に失敗しても次回は再生成して配信IDを返す", async () => {
      const createError = new Error("create failed");
      mocks.create.mockRejectedValueOnce(createError);
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "live-video-id" },
      });
      mocks.getBasicInfo.mockResolvedValue({
        basic_info: {
          is_live: true,
          start_timestamp: new Date(Date.now() - 60_000),
        },
      });
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).rejects.toBe(createError);
      await expect(client.getLiveChatId()).resolves.toBe("live-video-id");
      expect(mocks.create).toHaveBeenCalledTimes(2);
      expect(mocks.resolveURL).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining(
          "YouTubeの配信ID取得に失敗しました: create failed",
        ),
      );
    });

    test("2回呼んでもInnertubeを1回だけ生成する", async () => {
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "live-video-id" },
      });
      mocks.getBasicInfo.mockResolvedValue({
        basic_info: {
          is_live: true,
          start_timestamp: new Date(Date.now() - 60_000),
        },
      });
      const client = new YoutubeClient("@boxfish_jp");

      await expect(client.getLiveChatId()).resolves.toBe("live-video-id");
      await expect(client.getLiveChatId()).resolves.toBe("live-video-id");
      expect(mocks.create).toHaveBeenCalledTimes(1);
    });

    test("同時に2回呼んでもInnertubeを1回だけ生成する", async () => {
      mocks.resolveURL.mockResolvedValue({
        payload: { videoId: "live-video-id" },
      });
      mocks.getBasicInfo.mockResolvedValue({
        basic_info: {
          is_live: true,
          start_timestamp: new Date(Date.now() - 60_000),
        },
      });
      const client = new YoutubeClient("@boxfish_jp");

      await expect(
        Promise.all([client.getLiveChatId(), client.getLiveChatId()]),
      ).resolves.toEqual(["live-video-id", "live-video-id"]);
      expect(mocks.create).toHaveBeenCalledTimes(1);
    });
  });

  describe("startGetChat", () => {
    test("配信中のチャット取得を開始する", async () => {
      const livechat = { on: vi.fn(), start: vi.fn() };
      mocks.getInfo.mockResolvedValue({ getLiveChat: () => livechat });
      const client = new YoutubeClient("@boxfish_jp");

      await client.startGetChat("live-video-id");

      expect(mocks.create).toHaveBeenCalledTimes(1);
      expect(mocks.getInfo).toHaveBeenCalledWith("live-video-id");
      expect(livechat.start).toHaveBeenCalledTimes(1);
    });

    test("チャット取得に失敗した場合はエラーを通知して次回再試行する", async () => {
      const error = new Error("get info failed");
      const livechat = { on: vi.fn(), start: vi.fn() };
      mocks.getInfo.mockRejectedValueOnce(error).mockResolvedValue({
        getLiveChat: () => livechat,
      });
      const messages: unknown[] = [];
      const client = new YoutubeClient("@boxfish_jp");
      client.on("onMessage", (message) => messages.push(message));

      await client.startGetChat("live-video-id");

      expect(messages).toContainEqual(
        expect.objectContaining({
          type: "error",
          status: "serverFailedToGetYoutubeComment",
          message: "Youtube API Error :get info failed",
        }),
      );
      expect(livechat.start).not.toHaveBeenCalled();

      await client.startGetChat("live-video-id");

      expect(mocks.create).toHaveBeenCalledTimes(1);
      expect(mocks.getInfo).toHaveBeenCalledTimes(2);
      expect(livechat.start).toHaveBeenCalledTimes(1);
    });
  });
});
