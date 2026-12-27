// Block-store access. The network node itself belongs to @tik-choco/mistseed
// (see nodeConfig.ts and ai/network.ts).
import { storage_add } from "@tik-choco/mistlib-web";

/** Fixed storage_add namespace for all tc-meeting shared payloads. */
const SHARED_STORAGE_NAME = "tc-shared";

/**
 * Uploads `bytes` to the mistlib block store and resolves with the CID.
 *
 * Rejects while the page's node has not started. Do not start it here: saving
 * a meeting note must not open network connections, and callers fall back to
 * carrying the text inline.
 */
export async function storageAdd(bytes: Uint8Array): Promise<string> {
  return storage_add(SHARED_STORAGE_NAME, bytes);
}
