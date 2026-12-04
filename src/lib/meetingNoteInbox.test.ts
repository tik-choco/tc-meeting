import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Meeting, Segment } from "../types";
import { buildMeetingNote, createMeetingNoteItem, prepareMeetingNote, sendMeetingNote, splitMeetingSummary } from "./meetingNoteInbox";
import type { MeetingNoteSelection } from "./meetingNoteInbox";
import { storageAdd } from "./mistClient";

vi.mock("./mistClient", () => ({ storageAdd: vi.fn() }));

const key = "tc-shared-meeting-note-inbox-v1";
const createdAt = "2026-01-02T03:04:05Z";
const meeting: Meeting = {
  id: "m", title: "Project meeting", createdAt, updatedAt: createdAt, durationMs: 14000,
  status: "stopped", source: "mic", language: "en", nextSeq: 2, keepAudio: true,
  assist: { translateTo: "ja", liveNotes: false },
  summary: { text: "## Overview\nDiscussed the schedule.\n\n## Decisions\n- Launch on Tuesday.\n\n## Action items\n- Send invites.",
    createdAt, segmentCount: 1 },
};
const segment: Segment = {
  id: "m:0", meetingId: "m", seq: 0, startMs: 5000, endMs: 14000, text: "Original utterance", status: "done",
  edited: false, attempts: 0, mimeType: "audio/wav", hasAudio: true,
  proofread: { source: "Original utterance", text: "Corrected utterance", at: createdAt },
  translation: { source: "Original utterance", text: "発言の訳", lang: "ja", at: createdAt },
};
const segments: Segment[] = [segment, { ...segment, id: "m:1", text: "Pending utterance", status: "pending" }];
const headings = { decisions: "Decisions", transcript: "Transcript" };

function draft(overrides: Partial<MeetingNoteSelection> = {}, current = meeting) {
  return buildMeetingNote(prepareMeetingNote(current, segments), {
    summary: false, decisions: true, transcript: false, timestamps: false, proofread: false, translation: false, ...overrides,
  }, headings)!;
}

beforeEach(() => {
  localStorage.removeItem(key);
  vi.mocked(storageAdd).mockReset().mockResolvedValue("");
  vi.stubGlobal("BroadcastChannel", undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("meeting note Markdown", () => {
  it("sends the summary and decisions independently, using the meeting date", () => {
    const decisions = draft({ proofread: true, translation: true });
    expect(decisions).toEqual({
      meetingId: meeting.id, title: meeting.title, createdAt, sections: ["decisions"],
      markdown: "# Project meeting\n\n2026-01-02 · 0:14\n\n## Decisions\n\n- Launch on Tuesday.\n",
    });
    const summary = draft({ summary: true, decisions: false });
    expect(summary.sections).toEqual(["summary"]);
    expect(summary.markdown).toContain("Discussed the schedule.");
    expect(summary.markdown).toContain("Send invites.");
    expect(summary.markdown).not.toMatch(/Decisions|Launch on Tuesday|utterance/);
    expect(draft({ decisions: false })).toBeNull();
  });

  it("includes transcript additions only when opted in and excludes nonfinal and stale transcript data", () => {
    const plain = draft({ decisions: false, transcript: true });
    expect(plain.sections).toEqual(["transcript"]);
    expect(plain.markdown).toContain("## Transcript\n\nOriginal utterance");
    expect(plain.markdown).not.toMatch(/\[0:05\]|Corrected|発言の訳|Pending|Launch/);
    const annotated = draft({ transcript: true, timestamps: true, proofread: true, translation: true });
    expect(annotated.sections).toEqual(["decisions", "transcript"]);
    expect(annotated.markdown).toContain("[0:05] Original utterance\n✎ Corrected utterance\n発言の訳");
    const stale = prepareMeetingNote(meeting, [{ ...segment, text: "New original" }]);
    const refreshed = buildMeetingNote(stale, {
      summary: false, decisions: false, transcript: true, timestamps: false, proofread: true, translation: true,
    }, headings);
    expect(refreshed?.markdown).toContain("New original");
    expect(refreshed?.markdown).not.toMatch(/Corrected|発言の訳/);
  });

  it.each(["## Decisions", "### **決定事項**", "## 3. 决策", "**決策：**"])("extracts %s up to the next section", heading => {
    const minutes = `## Overview\nDiscussed.\n\n${heading}\n- Approved.\n\n## Action items\n- Follow up.`;
    expect(splitMeetingSummary(minutes)).toEqual({
      summary: "## Overview\nDiscussed.\n\n## Action items\n- Follow up.", decisions: "- Approved.",
    });
  });

  it("ignores heading examples in code and does not offer an explicit empty decisions section", () => {
    const example = "~~~markdown\n## Decisions\nThis is an example.\n~~~";
    expect(splitMeetingSummary(`${example}\n\n## Decisions\n- None.`)).toEqual({ summary: example, decisions: "" });
  });
});

describe("meeting note delivery", () => {
  it("uses the stored CID and keeps the ID stable across sends and storage outcomes", async () => {
    const preview = draft();
    vi.mocked(storageAdd).mockResolvedValueOnce("test-cid").mockRejectedValueOnce(new Error("Storage unavailable"));
    const stored = await createMeetingNoteItem(preview);
    const inline = await createMeetingNoteItem(preview);
    expect(storageAdd).toHaveBeenCalledWith(new TextEncoder().encode(preview.markdown));
    expect(stored).toMatchObject({ cid: "test-cid", meetingId: meeting.id, title: meeting.title, createdAt, format: "markdown", sections: ["decisions"] });
    expect(stored).not.toHaveProperty("text");
    expect(inline).toMatchObject({ id: stored.id, cid: "", text: preview.markdown });
    expect(await createMeetingNoteItem(preview)).toMatchObject({ id: stored.id, cid: "", text: preview.markdown });
    expect((await createMeetingNoteItem(draft({ summary: true }))).id).not.toBe(stored.id);
    expect((await createMeetingNoteItem(draft({}, { ...meeting, id: "another" }))).id).not.toBe(stored.id);
  });

  it("writes the v1 topic before notifying the same tab and other tabs", async () => {
    const channel = { postMessage: vi.fn(), close: vi.fn() };
    const Channel = vi.fn(function () { return channel; });
    vi.stubGlobal("BroadcastChannel", Channel);
    const local = vi.fn((_event: Event) => JSON.parse(localStorage.getItem(key)!));
    window.addEventListener("tc-shared-bus-local-update", local, { once: true });
    const preview = draft();
    await sendMeetingNote(preview);

    const record = JSON.parse(localStorage.getItem(key)!);
    expect(record).toEqual({ cid: "", updatedAt: expect.any(String), from: "tc-meeting", meta: { items: [{
      id: expect.any(String), meetingId: meeting.id, title: meeting.title, createdAt, sentAt: expect.any(String),
      format: "markdown", cid: "", text: preview.markdown, sections: ["decisions"],
    }] } });
    expect(local).toHaveReturnedWith(record);
    const message = { v: 1, type: "updated", topic: "meeting-note-inbox", cid: "", from: "tc-meeting", updatedAt: record.updatedAt };
    expect(local.mock.calls).toHaveLength(1);
    expect(local.mock.calls[0][0]).toMatchObject({ detail: message });
    expect(Channel).toHaveBeenCalledWith("tc-shared-bus-v1");
    expect(channel.postMessage).toHaveBeenCalledWith(message);
    expect(channel.close).toHaveBeenCalledOnce();
  });

  it("preserves recent items, replaces a resend in place of adding a duplicate, and bounds inbox size", async () => {
    const preview = draft();
    const olderItem = await createMeetingNoteItem(draft({ summary: true }));
    const items = Array.from({ length: 30 }, (_, index) => ({ ...olderItem, id: `older-${index}` }));
    localStorage.setItem(key, JSON.stringify({ cid: "", updatedAt: createdAt, from: "tc-meeting", meta: { items } }));
    await sendMeetingNote(preview);
    vi.mocked(storageAdd).mockResolvedValueOnce("new-cid");
    await sendMeetingNote(preview);
    const result = JSON.parse(localStorage.getItem(key)!).meta.items;
    expect(result).toHaveLength(30);
    expect(result.slice(0, -1)).toEqual(items.slice(1));
    expect(result.at(-1)).toMatchObject({ title: meeting.title, cid: "new-cid" });
    expect(result.at(-1)).not.toHaveProperty("text");
  });

  it("reports a failed inbox write without announcing success", async () => {
    const setItem = vi.fn(() => { throw new DOMException("Quota", "QuotaExceededError"); });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem });
    const notify = vi.spyOn(window, "dispatchEvent");
    await expect(sendMeetingNote(draft())).rejects.toMatchObject({ name: "QuotaExceededError" });
    expect(setItem).toHaveBeenCalledWith(key, expect.any(String));
    expect(notify).not.toHaveBeenCalled();
  });
});
