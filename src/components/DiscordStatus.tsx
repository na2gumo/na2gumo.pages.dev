import { useEffect, useState } from "react";
import { GamepadIcon } from "./icons";

const DISCORD_ID = "1397732710600151110";
const LANYARD_API = `https://api.lanyard.rest/v1/users/${DISCORD_ID}`;
const LANYARD_SOCKET = "wss://api.lanyard.rest/socket";

type PresenceStatus = "online" | "idle" | "dnd" | "offline";

interface DiscordUser {
  id?: string;
  username?: string;
  global_name?: string | null;
  display_name?: string | null;
  avatar?: string | null;
  avatar_decoration_data?: {
    asset?: string | null;
  } | null;
}

interface LanyardActivity {
  name?: string;
  type?: number;
  details?: string;
  state?: string;
}

interface LanyardData {
  discord_user?: DiscordUser;
  discord_status?: string;
  activities?: LanyardActivity[];
}

const STATUS_LABELS: Record<PresenceStatus, string> = {
  online: "オンライン",
  idle: "離席中",
  dnd: "取り込み中",
  offline: "オフライン",
};

const ACTIVITY_SUFFIX: Record<number, string> = {
  0: "をプレイ中",
  1: "を配信中",
  2: "を再生中",
  3: "を視聴中",
  5: "で競技中",
};

const GENERIC_ACTIVITY_NAMES =
  /^(spotify|youtube|youtube music|apple music|soundcloud|discord|custom status|カスタムステータス)$/i;

function normalizeStatus(status?: string): PresenceStatus {
  if (
    status === "online" ||
    status === "idle" ||
    status === "dnd" ||
    status === "offline"
  ) {
    return status;
  }
  return "offline";
}

function getActivityText(activity: LanyardActivity): string | null {
  const type = typeof activity.type === "number" ? activity.type : 0;
  const name = activity.name?.trim() ?? "";
  const details = activity.details?.trim() ?? "";
  const state = activity.state?.trim() ?? "";
  const isGeneric = !name || GENERIC_ACTIVITY_NAMES.test(name);
  const subject = isGeneric ? details || state || name : name;

  if (!subject) return null;
  const suffix = ACTIVITY_SUFFIX[type] ?? ACTIVITY_SUFFIX[0];
  return `${subject} ${suffix}`;
}

function extractPresence(payload: unknown): LanyardData | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const hasPresenceFields = (value: unknown): value is LanyardData =>
    Boolean(
      value &&
        typeof value === "object" &&
        ("discord_status" in value || "discord_user" in value),
    );

  if (hasPresenceFields(record)) return record;

  const byId = record[DISCORD_ID];
  if (hasPresenceFields(byId)) return byId;

  for (const value of Object.values(record)) {
    if (hasPresenceFields(value)) return value;
  }
  return null;
}

export default function DiscordStatus() {
  const [data, setData] = useState<LanyardData | null>(null);
  const [avatarSrc, setAvatarSrc] = useState<string | null>(null);
  const [decorationSrc, setDecorationSrc] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let heartbeatTimer: number | undefined;
    let reconnectTimer: number | undefined;
    let attempt = 0;
    const controller = new AbortController();

    const applyPresence = (next: LanyardData | null | undefined) => {
      if (disposed || !next || typeof next !== "object") return;
      setData(next);
      setIsLoading(false);

      const user = next.discord_user;
      if (user?.avatar) {
        const extension = user.avatar.startsWith("a_") ? "gif" : "png";
        setAvatarSrc(
          `https://cdn.discordapp.com/avatars/${user.id ?? DISCORD_ID}/${user.avatar}.${extension}?size=128`,
        );
      } else if (user) {
        setAvatarSrc(`https://api.lanyard.rest/${DISCORD_ID}.png`);
      }

      const decorationAsset = user?.avatar_decoration_data?.asset;
      setDecorationSrc(
        decorationAsset
          ? `https://cdn.discordapp.com/avatar-decoration-presets/${decorationAsset}.png?passthrough=true&size=128`
          : null,
      );
    };

    fetch(LANYARD_API, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (!disposed && body?.success && body.data) {
          applyPresence(body.data as LanyardData);
        }
      })
      .catch(() => {
        // The WebSocket subscription below still has a chance to deliver state.
      })
      .finally(() => {
        if (!disposed) setIsLoading(false);
      });

    const clearHeartbeat = () => {
      if (heartbeatTimer !== undefined) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = undefined;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== undefined) return;
      const delay =
        Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)) +
        Math.floor(Math.random() * 400);
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed) return;

      let activeSocket: WebSocket;
      try {
        activeSocket = new WebSocket(LANYARD_SOCKET);
      } catch {
        scheduleReconnect();
        return;
      }
      socket = activeSocket;

      activeSocket.onmessage = (event) => {
        if (disposed) return;
        let message: { op?: number; t?: string; d?: unknown };
        try {
          message = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (message.op === 1) {
          attempt = 0;
          const hello = message.d as
            | { heartbeat_interval?: number }
            | undefined;
          const interval = Number(hello?.heartbeat_interval) || 30000;
          clearHeartbeat();

          if (activeSocket.readyState === WebSocket.OPEN) {
            activeSocket.send(
              JSON.stringify({
                op: 2,
                d: { subscribe_to_id: DISCORD_ID },
              }),
            );
          }

          heartbeatTimer = window.setInterval(
            () => {
              if (activeSocket.readyState === WebSocket.OPEN) {
                activeSocket.send(JSON.stringify({ op: 3, d: null }));
              }
            },
            Math.max(interval, 5000),
          );
          return;
        }

        if (
          message.op === 0 &&
          (message.t === "INIT_STATE" || message.t === "PRESENCE_UPDATE")
        ) {
          const presence = extractPresence(message.d);
          if (presence) applyPresence(presence);
        }
      };

      activeSocket.onclose = () => {
        clearHeartbeat();
        if (socket === activeSocket) socket = null;
        scheduleReconnect();
      };

      activeSocket.onerror = () => {
        try {
          activeSocket.close();
        } catch {
          // Closing a failed socket is best-effort.
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      controller.abort();
      if (reconnectTimer !== undefined) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }
      clearHeartbeat();
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        try {
          socket.close();
        } catch {
          // Ignore close failures while unmounting.
        }
        socket = null;
      }
    };
  }, []);

  const status = normalizeStatus(data?.discord_status);
  const discordUser = data?.discord_user;
  const displayName =
    discordUser?.global_name?.trim() ||
    discordUser?.display_name?.trim() ||
    discordUser?.username?.trim();
  const username = discordUser?.username?.trim();
  const serviceName = displayName
    ? username && username !== displayName
      ? `${displayName} (${username})`
      : displayName
    : "Discord";
  const statusLabel = STATUS_LABELS[status];
  const activities = Array.isArray(data?.activities) ? data.activities : [];

  let activityText: string | null = null;
  for (const activity of activities) {
    if (!activity || activity.type === 4) continue;
    activityText = getActivityText(activity);
    if (activityText) break;
  }

  return (
    <section
      className="section section--discord"
      aria-labelledby="discord-label"
    >
      <h2 className="section-label" id="discord-label">
        DISCORD STATUS
      </h2>
      <div className="discord-card" data-status={status} aria-busy={isLoading}>
        {isLoading ? (
          <>
            <div className="discord-avatar" aria-hidden="true">
              <span className="skeleton discord-avatar__skeleton" />
            </div>
            <div
              className="discord-info discord-info--skeleton"
              aria-hidden="true"
            >
              <span className="skeleton skeleton--line skeleton--name" />
              <span className="skeleton skeleton--line skeleton--status" />
            </div>
          </>
        ) : (
          <>
            <div className="discord-avatar">
              {avatarSrc && (
                <img
                  className="discord-avatar__photo"
                  src={avatarSrc}
                  alt=""
                  width={64}
                  height={64}
                  draggable={false}
                  onError={() => setAvatarSrc(null)}
                />
              )}
              {decorationSrc && (
                <img
                  className="discord-avatar__decoration"
                  src={decorationSrc}
                  alt=""
                  width={80}
                  height={80}
                  draggable={false}
                  onError={() => setDecorationSrc(null)}
                />
              )}
              <span className="presence-ring" aria-hidden="true">
                <span className="presence-core" />
              </span>
            </div>
            <div className="discord-info">
              <span className="discord-service">{serviceName}</span>
              <div className="discord-status-row">
                <span className="discord-status">{statusLabel}</span>
              </div>
              {activityText && (
                <div className="discord-activity">
                  <GamepadIcon className="discord-activity__icon" />
                  <span className="discord-activity__text">{activityText}</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
