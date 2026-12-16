import { hasAsciiControlCharacters } from "@tdrive/core";

import { InvalidRequest } from "./errors";

export const SESSION_COOKIE = "__Host-adrive-session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const DEVICE_CODE_TTL_SECONDS = 10 * 60;
export const DEVICE_POLL_INTERVAL_SECONDS = 5;

const BEARER_SCHEME = /^Bearer\s+(\S+)/i;

export const bearerToken = (authorization: string | null | undefined) => {
  if (authorization == null) return "";

  return BEARER_SCHEME.exec(authorization.trim())?.[1] ?? "";
};

export const normalizeApiKeyName = (value: string) => {
  const name = value.normalize("NFKC").trim().replace(/\s+/g, " ");

  if (!name || name.length > 80 || hasAsciiControlCharacters(name)) {
    throw new InvalidRequest({
      status: 400,
      message: "Credential name is invalid",
    });
  }

  return name;
};

export const normalizeUserCode = (value: string) => {
  const code = value.toUpperCase().replace(/[^A-Z0-9]/g, "");

  if (!/^[A-Z0-9]{8}$/.test(code)) {
    throw new InvalidRequest({
      status: 400,
      message: "Device approval code is invalid",
    });
  }

  return `${code.slice(0, 4)}-${code.slice(4)}`;
};

export const validateExpiration = (value: string | null, now = new Date()) => {
  if (value === null || value.trim() === "") return null;
  const date = new Date(value);

  if (!Number.isFinite(date.getTime()) || date.getTime() <= now.getTime()) {
    throw new InvalidRequest({
      status: 400,
      message: "Expiration must be a future ISO-8601 timestamp",
    });
  }

  return date.toISOString();
};

export const shouldCountDownload = (rangeHeader: string | null) => {
  if (rangeHeader === null) return true;

  return /^bytes=0-(?:\d*)$/i.test(rangeHeader.trim());
};

export const shouldRecordFileDownload = (
  rangeHeader: string | null,
  verifiedThumbnailSource: boolean
) => !verifiedThumbnailSource && shouldCountDownload(rangeHeader);

export const LAST_USED_TOUCH_INTERVAL_MS = 5 * 60 * 1_000;

export const shouldTouchLastUsed = (
  lastUsedAt: string | null | undefined,
  now: Date
) => {
  if (!lastUsedAt) return true;
  const then = Date.parse(lastUsedAt);

  return (
    !Number.isFinite(then) ||
    now.getTime() - then >= LAST_USED_TOUCH_INTERVAL_MS
  );
};

export const allowsCredentialOrigin = (
  method: string,
  origin: string | null,
  dashboardOrigin: string
) => ["GET", "HEAD"].includes(method) || origin === dashboardOrigin;

export const PASSKEY_TTL_SECONDS = 120;
export const PASSKEY_LIMIT = 8;
export const PASSKEY_ALGORITHMS = [-7, -257];
export const PASSKEY_USER_VERIFICATION = "required";

export const passkeyRelyingParty = (origin: string) => {
  const url = new URL(origin);
  const hostname = url.hostname;

  if (
    url.username ||
    url.password ||
    url.origin !== origin ||
    !(
      (url.protocol === "https:" &&
        /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/i.test(hostname) &&
        !/^\d+(?:\.\d+){3}$/.test(hostname)) ||
      (url.protocol === "http:" && hostname === "localhost")
    )
  ) {
    throw new InvalidRequest({
      status: 400,
      message: "Passkeys require HTTPS or localhost. Use the passcode.",
    });
  }

  return { origin, id: hostname };
};

export const passkeyCookieName = (id: string) => {
  if (!/^[0-9a-f]{32}$/.test(id)) {
    throw new InvalidRequest({
      status: 400,
      message: "Passkey attempt is invalid",
    });
  }

  return `__Host-adrive-wa-${id}`;
};
