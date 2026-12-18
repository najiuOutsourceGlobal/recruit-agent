import "server-only";
import { AccessToken, AgentDispatchClient } from "livekit-server-sdk";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is not set (see .env.example)`);
  return v;
};

export const gatewayUrl = () => env("GATEWAY_URL");
export const adminHeaders = () => ({ authorization: `Bearer ${env("GATEWAY_ADMIN_KEY")}`, "content-type": "application/json" });

export const livekitWsUrl = () => env("LIVEKIT_URL");
const livekitHttpUrl = () => livekitWsUrl().replace(/^ws/, "http");

export async function participantToken(roomName: string, identity: string, name: string) {
  const at = new AccessToken(env("LIVEKIT_API_KEY"), env("LIVEKIT_API_SECRET"), { identity, name, ttl: "1h" });
  at.addGrant({ room: roomName, roomJoin: true, canPublish: true, canSubscribe: true });
  return at.toJwt();
}

export async function dispatchAgent(roomName: string, metadata: Record<string, string>) {
  const client = new AgentDispatchClient(livekitHttpUrl(), env("LIVEKIT_API_KEY"), env("LIVEKIT_API_SECRET"));
  return client.createDispatch(roomName, "recruit-agent", { metadata: JSON.stringify(metadata) });
}
