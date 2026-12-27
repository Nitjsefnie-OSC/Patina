import { PROTOCOL_VERSION } from "@patina/protocol";
import manifest from "../package.json" with { type: "json" };

export const versions = { patina: manifest.version, protocol: PROTOCOL_VERSION };
