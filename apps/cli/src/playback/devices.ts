import { execFile } from "node:child_process";

export interface AudioSink {
  name: string;
  description: string;
  isDefault: boolean;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;

const findDefaultSinkName = (
  dump: Record<string, unknown>[],
): string | null => {
  for (const item of dump) {
    const info = asRecord(item.info);
    const props = asRecord(info?.props) ?? asRecord(item.props);
    if (props?.["metadata.name"] !== "default") continue;
    const metadata = info?.metadata ?? item.metadata;
    if (!Array.isArray(metadata)) continue;
    for (const entry of metadata) {
      const record = asRecord(entry);
      if (record?.key !== "default.audio.sink") continue;
      const value = asRecord(record.value);
      if (typeof value?.name === "string") return value.name;
    }
  }
  return null;
};

export const parseAudioSinks = (dump: unknown): AudioSink[] => {
  if (!Array.isArray(dump)) return [];
  const records = dump
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null);
  const defaultSinkName = findDefaultSinkName(records);
  const sinks: AudioSink[] = [];
  for (const item of records) {
    if (item.type !== "PipeWire:Interface:Node") continue;
    const props = asRecord(asRecord(item.info)?.props);
    if (!props) continue;
    if (props["media.class"] !== "Audio/Sink") continue;
    const name = props["node.name"];
    if (typeof name !== "string" || !name) continue;
    const description = props["node.description"];
    sinks.push({
      name,
      description: typeof description === "string" ? description : name,
      isDefault: name === defaultSinkName,
    });
  }
  return sinks;
};

const PW_DUMP_TIMEOUT_MS = 5_000;

export const listAudioSinks = async (): Promise<AudioSink[]> => {
  const stdout = await new Promise<string>((resolve, reject) => {
    execFile(
      "pw-dump",
      { maxBuffer: 16 * 1024 * 1024, timeout: PW_DUMP_TIMEOUT_MS },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
  });
  return parseAudioSinks(JSON.parse(stdout) as unknown);
};
