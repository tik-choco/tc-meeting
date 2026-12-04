// Publisher and reader for the shared bus v1 contract used by TC Note.
const APP_NAME = "tc-meeting";
const CHANNEL_NAME = "tc-shared-bus-v1";
const LOCAL_EVENT_NAME = "tc-shared-bus-local-update";

interface SharedRecord {
  cid: string;
  meta: Record<string, unknown>;
  updatedAt: string;
  from: string;
}

interface SharedBusMessage {
  v: 1;
  type: "updated";
  topic: string;
  cid: string;
  from: string;
  updatedAt: string;
}

export function sharedKey(topic: string): string {
  return `tc-shared-${topic}-v1`;
}

export function readShared(topic: string): SharedRecord | null {
  try {
    const raw = localStorage.getItem(sharedKey(topic));
    if (!raw) return null;
    const record = JSON.parse(raw) as Partial<SharedRecord> | null;
    return record && typeof record.cid === "string" && typeof record.updatedAt === "string"
      && typeof record.from === "string" && record.meta && typeof record.meta === "object" && !Array.isArray(record.meta)
      ? record as SharedRecord : null;
  } catch {
    return null;
  }
}

export function publishShared(topic: string, cid: string, meta: Record<string, unknown>): void {
  const updatedAt = new Date().toISOString();
  const record: SharedRecord = { cid, meta, updatedAt, from: APP_NAME };
  // Surface quota or access failures before announcing an item that cannot be read back.
  localStorage.setItem(sharedKey(topic), JSON.stringify(record));

  const message: SharedBusMessage = { v: 1, type: "updated", topic, cid, from: APP_NAME, updatedAt };
  window.dispatchEvent(new CustomEvent<SharedBusMessage>(LOCAL_EVENT_NAME, { detail: message }));
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    try {
      channel.postMessage(message);
    } finally {
      channel.close();
    }
  } catch (error) {
    // Other tabs also receive the browser's storage event.
    console.warn("tc-shared-bus: failed to broadcast topic", topic, error);
  }
}
