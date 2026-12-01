import { EventEmitter } from "event_emitter";
import type { Message } from "kit_models";
import Innertube, { UniversalCache, YTNodes } from "youtubei.js";

interface YoutubeClientMessage {
  onMessage: [message: Message];
}

export class YoutubeClient extends EventEmitter<YoutubeClientMessage> {
  private _running = false;
  private readonly _channelHandler: string;
  private _sharedInnertubePromise: Promise<Innertube> | null = null;

  constructor(channelHandler: string) {
    super();
    this._channelHandler = channelHandler;
  }

  getLiveChatId(): Promise<string | null> {
    return this._getLiveId(this._channelHandler);
  }

  async startGetChat(liveId: string): Promise<void> {
    if (this._running) return;
    this._running = true;

    try {
      const innertube = await this._getSharedInnertube();
      const videoInfo = await innertube.getInfo(liveId);
      const livechat = videoInfo.getLiveChat();
      livechat.on("start", (initial) =>
        console.log("youtube livechat started", initial),
      );
      livechat.on("chat-update", (action) => {
        if (!action.is(YTNodes.AddChatItemAction)) {
          return;
        }
        const item = action.as(YTNodes.AddChatItemAction).item;
        if (!item) {
          return;
        }

        switch (item.type) {
          case "LiveChatTextMessage":
          case "LiveChatPaidMessage": {
            const message = item.as(YTNodes.LiveChatTextMessage);
            const userId = message.author.id;
            const userName = message.author.name;
            const content = message.message.text;
            if (userId !== "UCSvjQBDgYDB5TGVmCZObcwA" && content) {
              this.emit("onMessage", {
                type: "comment",
                label: "viewer",
                site: "youtube",
                username: userName,
                rawUserId: userId,
                hashedUserId: userId,
                content,
              });
              console.log(`[YouTube] ${userName} (${userId}): ${content}`);
              break;
            }
          }
        }
      });
      livechat.on("error", (err: unknown) => {
        this.emit("onMessage", {
          type: "error",
          status: "serverFailedToGetYoutubeComment",
          time: Date.now(),
          message: `Youtube API Error :${err instanceof Error ? err.message : err}`,
        });
      });
      livechat.on("end", () => console.log("livechat end"));

      livechat.start();
    } catch (error) {
      this._running = false;
      this.emit("onMessage", {
        type: "error",
        status: "serverFailedToGetYoutubeComment",
        time: Date.now(),
        message: `Youtube API Error :${error instanceof Error ? error.message : error}`,
      });
    }
  }

  stopGetChat(): void {
    this._running = false;
  }

  private _getSharedInnertube(): Promise<Innertube> {
    if (this._sharedInnertubePromise) {
      return this._sharedInnertubePromise;
    }
    const innertubePromise = Innertube.create({
      cache: new UniversalCache(false),
      generate_session_locally: true,
      retrieve_player: false,
      retrieve_innertube_config: false,
    }).catch((error) => {
      this._sharedInnertubePromise = null;
      throw error;
    });
    this._sharedInnertubePromise = innertubePromise;
    return innertubePromise;
  }

  private async _getLiveId(channelHandle: string): Promise<string | null> {
    const handle = channelHandle.replace(/^@/, "");

    try {
      const innertube = await this._getSharedInnertube();
      const endpoint = await innertube.resolveURL(
        `https://www.youtube.com/@${handle}/live`,
      );
      const videoId = endpoint.payload?.videoId;
      if (!videoId) {
        return null;
      }

      const { basic_info: basicInfo } = await innertube.getBasicInfo(videoId);
      if (!basicInfo.is_live) {
        return null;
      }
      return videoId;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "不明なエラーが発生しました";
      const cause =
        error instanceof Error
          ? (error as { cause?: unknown }).cause
          : undefined;
      if (cause === undefined) {
        console.error(`YouTubeの配信ID取得に失敗しました: ${message}`);
      } else {
        console.error(`YouTubeの配信ID取得に失敗しました: ${message}`, cause);
      }
      throw error;
    }
  }
}
