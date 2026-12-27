// The configuration must run before currentNodeId() below, so it comes first.
import { NODE_ID_STORAGE_KEY } from "../nodeConfig";
import { createRoomConsumers, type RoomConsumers } from "@tik-choco/mistai";
import { createSharedMistaiNode } from "@tik-choco/mistseed/mistai";
import { currentNodeId } from "@tik-choco/mistseed/node";

// All room consumers share the page's single node, which starts on first use.
export const rooms: RoomConsumers = createRoomConsumers(id => createSharedMistaiNode(id), {
  nodeId: currentNodeId(),
  nodeIdStorageKey: NODE_ID_STORAGE_KEY,
  retry: true,
});
