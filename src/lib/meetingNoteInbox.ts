import type { Meeting, Segment } from "../types";
import { browserLocks } from "./db";
import { formatMeetingMarkdown } from "./export";
import { storageAdd } from "./mistClient";
import { publishShared, readShared, sharedKey } from "./sharedBus";

export const MEETING_NOTE_TOPIC = "meeting-note-inbox";
const MAX_INBOX_ITEMS = 30;

type Section = "summary" | "decisions" | "transcript";
export type MeetingNoteSelection = Record<Section | "timestamps" | "proofread" | "translation", boolean>;

interface MeetingNoteMetadata {
  meetingId: string;
  title: string;
  createdAt: string;
  sections: Section[];
}

interface MeetingNoteDraft extends MeetingNoteMetadata {
  markdown: string;
}

interface MeetingNoteItem extends MeetingNoteMetadata {
  id: string;
  sentAt: string;
  format: "markdown";
  cid: string;
  text?: string;
}

const DECISIONS_HEADING = /^(?:decisions?(?: made)?|(?:key|meeting) decisions|決定(?:事項|内容)?|決定したこと|决定(?:事项|内容)?|决策(?:事项)?|決策(?:事項)?|決議(?:事項)?|决议(?:事项)?)$/iu;
const SECTION_HEADING = /^(?:overview|summary|key points|action items|open questions|概要|要約|要約と要点|要点|重要なポイント|アクション(?:項目|アイテム)?|未解決(?:の課題|の質問|事項)?|概述|摘要|要點|重點|重点|行动事项|行動事項|行動項目|待解决问题|待解決問題)$/iu;
const NO_DECISIONS = /^(?:[-*+] |1\. )?\s*(?:none(?: stated| recorded)?|n\/a|no decisions(?: were made)?|なし|特になし|決定事項なし|无|暂无|没有|無|暫無|沒有)[.!。]?$/iu;

/** Extract explicit decisions sections from saved minutes in any supported locale. */
export function splitMeetingSummary(markdown: string): { summary: string; decisions: string } {
  const summary: string[] = [];
  const decisions: string[] = [];
  let decisionLevel = 0;
  let fence = "";
  for (const line of markdown.split(/\r?\n/)) {
    if (!fence) {
      const heading = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/u.exec(line);
      const bold = /^ {0,3}\*\*(.+?)\*\*[:：]?[ \t]*$/u.exec(line);
      const label = (heading?.[2] ?? bold?.[1] ?? "").normalize("NFKC")
        .replace(/^\*\*(.+?)\*\*:?$/u, "$1")
        .replace(/^(?:\d+[.)、]|[-*+])\s*/u, "").replace(/:\s*$/u, "").trim();
      const level = heading?.[1].length ?? 6;
      if (DECISIONS_HEADING.test(label)) {
        if (decisions.length) decisions.push("");
        decisionLevel = level;
        continue;
      }
      if ((heading && level <= decisionLevel) || SECTION_HEADING.test(label)) decisionLevel = 0;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
    }
    (decisionLevel ? decisions : summary).push(line);
  }
  const decisionText = decisions.join("\n").trim();
  return { summary: summary.join("\n").trim(), decisions: NO_DECISIONS.test(decisionText) ? "" : decisionText };
}

export function prepareMeetingNote(meeting: Meeting, segments: Segment[]) {
  return {
    meeting,
    segments,
    ...splitMeetingSummary(meeting.summary?.text ?? ""),
    hasTranscript: segments.some(segment => segment.status === "done" && segment.text.trim()),
  };
}

export function buildMeetingNote(
  { meeting, segments, summary, decisions, hasTranscript }: ReturnType<typeof prepareMeetingNote>,
  selection: MeetingNoteSelection,
  headings: Pick<Record<Section, string>, "decisions" | "transcript">,
): MeetingNoteDraft | null {
  const sections: Section[] = [];
  const blocks: string[] = [];
  if (selection.summary && summary) {
    sections.push("summary");
    blocks.push(summary);
  }
  if (selection.decisions && decisions) {
    sections.push("decisions");
    blocks.push(`## ${headings.decisions}\n\n${decisions}`);
  }
  const includeTranscript = selection.transcript && hasTranscript;
  if (includeTranscript) {
    sections.push("transcript");
    blocks.push(`## ${headings.transcript}`);
  }
  if (!sections.length) return null;
  return {
    meetingId: meeting.id,
    title: meeting.title,
    createdAt: meeting.createdAt,
    sections,
    markdown: formatMeetingMarkdown(meeting, blocks, includeTranscript ? segments : [], selection),
  };
}

export async function createMeetingNoteItem({ markdown, ...metadata }: MeetingNoteDraft): Promise<MeetingNoteItem> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify([metadata.meetingId, markdown])));
  const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  let cid = "";
  try {
    cid = (await storageAdd(encoder.encode(markdown))).trim();
  } catch {
    // The block store may be unavailable in a local-only meeting session.
  }
  return { ...metadata, id, sentAt: new Date().toISOString(), format: "markdown", cid, ...(!cid && { text: markdown }) };
}

export async function sendMeetingNote(draft: MeetingNoteDraft): Promise<void> {
  const item = await createMeetingNoteItem(draft);
  const append = () => {
    const previous = readShared(MEETING_NOTE_TOPIC)?.meta.items;
    const items = Array.isArray(previous)
      ? previous.filter(entry => typeof entry?.id === "string" && entry.id !== item.id)
      : [];
    publishShared(MEETING_NOTE_TOPIC, "", { items: [...items, item].slice(-MAX_INBOX_ITEMS) });
  };
  const locks = browserLocks();
  if (locks) await locks.request(sharedKey(MEETING_NOTE_TOPIC), append);
  else append();
}
