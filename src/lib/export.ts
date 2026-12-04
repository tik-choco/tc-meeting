import type { Meeting, Segment } from "../types";
import { formatClock, formatSrtTime, formatVttTime } from "./format";
export type ExportFormat = "md" | "txt" | "srt" | "vtt" | "json";
type TranscriptOptions = { timestamps?: boolean; translation?: boolean; proofread?: boolean };

function cueText(text: string, escapeMarkup = false): string {
  const cue = text.trim().split(/\r\n|[\n\r\u2028\u2029]/u).map(line => line.trim()).filter(Boolean).join("\n");
  return escapeMarkup ? cue.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") : cue;
}

function safeTitle(title: string): string {
  return Array.from(title.replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/gu, " ")
    .replace(/\s+/gu, " ").trim().replace(/^[. ]+|[. ]+$/gu, "")).slice(0, 60).join("") || "meeting";
}

function meetingDate(meeting: Meeting): string {
  return Number.isFinite(Date.parse(meeting.createdAt)) ? new Date(meeting.createdAt).toISOString().slice(0, 10) : "undated";
}

function completedSegments(segments: Segment[]): Segment[] {
  return segments.filter(s => s.status === "done" && s.text.trim()).sort((a, b) => a.seq - b.seq);
}

function proofreadText(segment: Segment): string | undefined {
  const value = segment.proofread;
  if (typeof value?.text !== "string") return undefined;
  const text = value.text.trim();
  return text && value.source === segment.text && !value.error && text !== segment.text.trim() ? text : undefined;
}

function translationText(meeting: Meeting, segment: Segment): { lang: string; text: string } | undefined {
  const value = segment.translation;
  if (typeof value?.text !== "string") return undefined;
  const text = value.text.trim();
  return text && value.source === segment.text && value.lang === meeting.assist?.translateTo && !value.error
    ? { lang: value.lang, text } : undefined;
}

function transcriptLines(meeting: Meeting, segments: Segment[], opts?: TranscriptOptions): string[] {
  return segments.map(segment => {
    const timestamp = opts?.timestamps === false ? "" : `[${formatClock(segment.startMs)}] `;
    const proofread = opts?.proofread && proofreadText(segment);
    const translation = opts?.translation && translationText(meeting, segment);
    return [timestamp + segment.text.trim(), ...(proofread ? [`✎ ${proofread}`] : []), ...(translation ? [translation.text] : [])].join("\n");
  });
}

export function formatMeetingMarkdown(meeting: Meeting, sections: string[], segments: Segment[], opts?: TranscriptOptions): string {
  const title = meeting.title.replace(/\s+/gu, " ").trim();
  return [`# ${title}`, `${meetingDate(meeting)} · ${formatClock(meeting.durationMs)}`, ...sections,
    ...transcriptLines(meeting, completedSegments(segments), opts)].join("\n\n") + "\n";
}

export function exportMeeting(meeting: Meeting, segments: Segment[], format: ExportFormat,
  opts?: TranscriptOptions & { summary?: boolean }): { filename: string; mime: string; content: string } {
  const date = meetingDate(meeting);
  const filename = `${safeTitle(meeting.title)}-${date}.${format}`;
  const summary = opts?.summary !== false ? meeting.summary?.text.trim() : undefined;
  const sections = summary ? [summary] : [];
  if (format === "md") return { filename, mime: "text/markdown;charset=utf-8", content: formatMeetingMarkdown(meeting, sections, segments, opts) };
  const done = completedSegments(segments);
  const proofread = (s: Segment) => opts?.proofread ? proofreadText(s) : undefined;
  const translation = (s: Segment) => opts?.translation ? translationText(meeting, s) : undefined;
  const cue = (s: Segment, escapeMarkup = false): string => cueText(s.text, escapeMarkup)
    + (translation(s) ? `\n${cueText(translation(s)!.text, escapeMarkup)}` : "");
  switch (format) {
    case "txt": return { filename, mime: "text/plain;charset=utf-8", content:
      [meeting.title, `${date} · ${formatClock(meeting.durationMs)}`, ...sections, ...transcriptLines(meeting, done, opts)].join("\n\n") + "\n" };
    case "srt": return { filename, mime: "application/x-subrip;charset=utf-8", content:
      done.map((s, i) => `${i + 1}\n${formatSrtTime(s.startMs)} --> ${formatSrtTime(s.endMs)}\n${cue(s)}`).join("\n\n") + (done.length ? "\n" : "") };
    case "vtt": return { filename, mime: "text/vtt;charset=utf-8", content: "WEBVTT\n\n" +
      done.map(s => `${formatVttTime(s.startMs)} --> ${formatVttTime(s.endMs)}\n${cue(s, true)}`).join("\n\n") + (done.length ? "\n" : "") };
    case "json": {
      // Whitelist domain fields: never serialize an arbitrary object supplied by a caller.
      const { id, title, createdAt, updatedAt, durationMs, status, source, language, nextSeq, keepAudio } = meeting;
      return { filename, mime: "application/json;charset=utf-8", content: JSON.stringify({
        meeting: { id, title, createdAt, updatedAt, durationMs, status, source, language, nextSeq, keepAudio,
          ...(summary && meeting.summary ? { summary: { text: summary, createdAt: meeting.summary.createdAt, segmentCount: meeting.summary.segmentCount } } : {}) },
        segments: done.map(s => ({ startMs: s.startMs, endMs: s.endMs, text: s.text.trim(),
          ...(proofread(s) ? { proofread: proofread(s) } : {}),
          ...(translation(s) ? { translation: translation(s) } : {}) })),
      }, null, 2) + "\n" };
    }
  }
}
