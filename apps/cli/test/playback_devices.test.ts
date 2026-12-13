import { describe, expect, test } from "vitest";
import { parseAudioSinks } from "../src/playback/devices.js";

const sinkNode = (name: string, description?: string) => ({
  type: "PipeWire:Interface:Node",
  info: {
    props: {
      "media.class": "Audio/Sink",
      "node.name": name,
      ...(description ? { "node.description": description } : {}),
    },
  },
});

describe("parseAudioSinks", () => {
  test("シンクの名前と説明と既定判定を返す", () => {
    const sinks = parseAudioSinks([
      sinkNode("alsa_output.speaker", "スピーカー"),
      sinkNode("alsa_output.headphones"),
      {
        type: "PipeWire:Interface:Node",
        info: {
          props: {
            "media.class": "Audio/Source",
            "node.name": "alsa_input.mic",
          },
        },
      },
      {
        type: "PipeWire:Interface:Metadata",
        info: {
          props: { "metadata.name": "default" },
          metadata: [
            {
              key: "default.audio.sink",
              value: { name: "alsa_output.headphones" },
            },
          ],
        },
      },
    ]);

    expect(sinks).toEqual([
      {
        name: "alsa_output.speaker",
        description: "スピーカー",
        isDefault: false,
      },
      {
        name: "alsa_output.headphones",
        description: "alsa_output.headphones",
        isDefault: true,
      },
    ]);
  });

  test("配列でない入力で空の一覧を返す", () => {
    expect(parseAudioSinks(null)).toEqual([]);
    expect(parseAudioSinks("broken")).toEqual([]);
    expect(parseAudioSinks([null, 42, {}])).toEqual([]);
  });
});
