import { render } from "preact";
import { App } from './app';
import { writeAppManifest } from './lib/appManifest';
import { MEETING_NOTE_TOPIC } from './lib/meetingNoteInbox';
import "./index.css";

writeAppManifest({ app: 'tc-meeting', publishes: [MEETING_NOTE_TOPIC], consumes: [], reads: [] });
render(<App />, document.getElementById("app")!);
