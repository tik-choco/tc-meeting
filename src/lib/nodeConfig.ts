// Configures the page's one shared mist node. Import this before anything that
// resolves the node or its id: configureNode() throws once either is in use.
//
// Kept apart from ai/network.ts so tests that replace the network module do not
// have to replace the configuration too.
import { configureNode } from "@tik-choco/mistseed/node";

/** sessionStorage key: every tab is its own peer and keeps its id across reloads. */
export const NODE_ID_STORAGE_KEY = "tc-meeting:node-id";

configureNode({ app: "tc-meeting", nodeIdKey: NODE_ID_STORAGE_KEY });
