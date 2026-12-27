import { beforeEach, describe, expect, it, vi } from "vitest";

type NodeEvent = (event: number, from: string, data: unknown, room?: string) => void;

const engine = vi.hoisted(() => ({
  created: vi.fn(),
  init: vi.fn(),
  joinRoomAsync: vi.fn(),
  leaveRoom: vi.fn(),
  sendMessage: vi.fn(),
  storageAdd: vi.fn(),
  onEvent: undefined as NodeEvent | undefined,
}));

// Only the engine wrapper is replaced; mistseed and mistai run for real.
vi.mock("@tik-choco/mistlib-web", async importOriginal => ({
  ...await importOriginal<typeof import("@tik-choco/mistlib-web")>(),
  storage_add: engine.storageAdd,
  MistNode: class {
    initialized = false;
    constructor(id: string, config: unknown) { engine.created(id, config); }
    async init() { engine.init(); this.initialized = true; }
    setConfig() { return true; }
    onEvent(handler: NodeEvent) { engine.onEvent = handler; }
    isRoomJoined() { return false; }
    joinRoomAsync(room: string) { return engine.joinRoomAsync(room); }
    leaveRoom(room: string) { engine.leaveRoom(room); }
    leaveAllRooms() {}
    sendMessage(...args: unknown[]) { engine.sendMessage(...args); }
  },
}));

const KEY = "tc-meeting:node-id";

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  engine.joinRoomAsync.mockResolvedValue(undefined);
  engine.storageAdd.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

describe("AI network rooms", () => {
  it("does not start the node on load, and keeps a per-tab id across reloads", async () => {
    localStorage.setItem(KEY, "dummy-old-id");
    const { rooms } = await import("./network");
    expect(rooms.nodeId).toBe(sessionStorage.getItem(KEY));
    expect(rooms.nodeId).not.toBe("dummy-old-id");
    expect(localStorage.getItem(KEY)).toBe("dummy-old-id");
    vi.resetModules();
    expect((await import("./network")).rooms.nodeId).toBe(rooms.nodeId);
    expect(engine.created).not.toHaveBeenCalled();
  });

  it("shares one node in the family namespace and keeps rooms apart", async () => {
    const { rooms } = await import("./network");
    const first = rooms.nodeScope("any");
    const second = rooms.nodeScope("any");
    const firstEvent = vi.fn();
    const secondEvent = vi.fn();
    first.onEvent(firstEvent);
    second.onEvent(secondEvent);
    await Promise.all([first.init(), second.init()]);
    first.joinRoom("room-a");
    second.joinRoom("room-a");
    await vi.waitFor(() => expect(engine.onEvent).toBeTypeOf("function"));

    expect(engine.created).toHaveBeenCalledOnce();
    expect(engine.created).toHaveBeenCalledWith(rooms.nodeId, {
      signaling: { mode: "nostr_auto", nostr: expect.objectContaining({
        relays: [], inviteSalt: "tik-choco-v1", inviteCode: "tik-choco-public-v1",
      }) },
    });
    expect(engine.joinRoomAsync.mock.calls).toEqual([["room-a"]]);

    const payload = new Uint8Array([1, 2]);
    first.sendMessage("peer", payload, 0, "room-a");
    await vi.waitFor(() => expect(engine.sendMessage).toHaveBeenCalledWith("peer", payload, 0, "room-a"));

    engine.onEvent!(0, "peer", payload, "other-room");
    expect(firstEvent).not.toHaveBeenCalled();
    engine.onEvent!(0, "peer", payload, "room-a");
    expect(firstEvent).toHaveBeenCalledWith(0, "peer", payload, "room-a");
    expect(secondEvent).toHaveBeenCalledWith(0, "peer", payload, "room-a");

    first.leaveRoom("room-a");
    expect(engine.leaveRoom).not.toHaveBeenCalled();
    second.leaveRoom("room-a");
    expect(engine.leaveRoom).toHaveBeenCalledWith("room-a");
  });
});

it("sends a meeting note inline without starting the node", async () => {
  // The real engine throws synchronously until a node has been initialized.
  engine.storageAdd.mockImplementation(() => { throw new Error("not initialized"); });
  await import("./network");
  const { sendMeetingNote } = await import("../meetingNoteInbox");
  await sendMeetingNote({
    meetingId: "dummy", title: "Dummy", createdAt: "2026-01-02T03:04:05Z", sections: ["summary"], markdown: "# Dummy",
  });
  const record = JSON.parse(localStorage.getItem("tc-shared-meeting-note-inbox-v1")!);
  expect(record.meta.items).toEqual([expect.objectContaining({ cid: "", text: "# Dummy" })]);
  expect(engine.storageAdd).toHaveBeenCalledOnce();
  expect(engine.created).not.toHaveBeenCalled();
  expect(engine.joinRoomAsync).not.toHaveBeenCalled();
});
