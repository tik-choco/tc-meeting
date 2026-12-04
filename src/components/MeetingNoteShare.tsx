import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useLocale } from "../hooks/useLocale";
import { buildMeetingNote, prepareMeetingNote, sendMeetingNote } from "../lib/meetingNoteInbox";
import type { MeetingNoteSelection } from "../lib/meetingNoteInbox";
import type { Meeting, Segment } from "../types";

const defaultSelection: MeetingNoteSelection = {
  summary: false,
  decisions: false,
  transcript: false,
  timestamps: true,
  proofread: false,
  translation: false,
};

export function MeetingNoteShare({ meeting, segments }: { meeting: Meeting; segments: Segment[] }) {
  const { t } = useLocale();
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const noteLink = useRef<HTMLAnchorElement>(null);
  const [source, setSource] = useState<ReturnType<typeof prepareMeetingNote> | null>(null);
  const [selection, setSelection] = useState(defaultSelection);
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "failed">("ready");
  const busy = status === "sending";
  const draft = source && buildMeetingNote(source, selection, { decisions: t("noteDecisions"), transcript: t("transcript") });

  useLayoutEffect(() => {
    if (source && !dialog.current?.open) dialog.current?.showModal();
  }, [source]);
  useLayoutEffect(() => {
    if (status === "sent") noteLink.current?.focus();
  }, [status]);

  function open() {
    setSelection(defaultSelection);
    setStatus("ready");
    setSource(prepareMeetingNote(meeting, segments));
  }

  function choose(key: keyof MeetingNoteSelection, checked: boolean) {
    setSelection(previous => ({ ...previous, [key]: checked }));
    setStatus("ready");
  }

  async function send() {
    if (!draft || busy) return;
    setStatus("sending");
    try {
      await sendMeetingNote(draft);
      setStatus("sent");
    } catch {
      setStatus("failed");
    }
  }

  function option(key: keyof MeetingNoteSelection, label: string, disabled = false) {
    return <label class="check-field">
      <input type="checkbox" checked={selection[key]} disabled={disabled}
        onChange={event => choose(key, event.currentTarget.checked)} />
      {label}
    </label>;
  }

  return <>
    <button class="note-share-trigger" ref={trigger} type="button" aria-haspopup="dialog" onClick={open}>{t("sendToNote")}</button>
    <dialog ref={dialog} class="card note-share-dialog" aria-labelledby={headingId}
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => { setSource(null); trigger.current?.focus(); }}>
      {source && <div class="note-share-body">
        <h2 id={headingId}>{t("sendToNote")}</h2>
        {status === "sent" ? <>
          <p role="status" class="notice success">{t("noteSent")}</p>
          <div class="button-row">
            <a href="../tc-note/" class="button" ref={noteLink}>{t("openNote")}</a>
            <button type="button" onClick={() => dialog.current?.close()}>{t("closeNoteShare")}</button>
          </div>
        </> : <>
          <fieldset class="note-share-options" disabled={busy}>
            <legend>{t("noteChooseContent")}</legend>
            {option("summary", t("noteSummary"), !source.summary)}
            {option("decisions", t("noteDecisions"), !source.decisions)}
            {option("transcript", t("transcript"), !source.hasTranscript)}
            <fieldset class="note-transcript-options" disabled={!selection.transcript}>
              <legend>{t("noteTranscriptOptions")}</legend>
              {option("timestamps", t("noteTimestamps"))}
              {option("proofread", t("includeCorrections"))}
              {option("translation", t("includeTranslation"))}
            </fieldset>
          </fieldset>
          {draft ? <label class="field">{t("notePreview")}
            <textarea class="note-share-preview" readOnly rows={8} value={draft.markdown} />
          </label> : <p class="muted small">{t(source.summary || source.decisions || source.hasTranscript ? "notePreviewEmpty" : "noteNoContent")}</p>}
          {status === "failed" && <p class="notice danger" role="alert">{t("noteSendFailed")}</p>}
          <div class="button-row">
            <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{t("cancel")}</button>
            <button type="button" class="primary" disabled={!draft || busy} onClick={() => void send()}>
              {t(busy ? "noteSending" : "noteConfirmSend")}
            </button>
          </div>
        </>}
      </div>}
    </dialog>
  </>;
}
