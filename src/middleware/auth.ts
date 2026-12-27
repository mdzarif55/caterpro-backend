import crypto from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import { Collections } from "../config/database.js";
import { env } from "../config/env.js";
import { AccountStatus, AuthUser, UserRole } from "../types/index.js";
import { AppError } from "../utils/errors.js";

interface JwkKey {
  kid?: string;
  kty: string;
  crv?: string;
  alg?: string;
  x?: string;
  [key: string]: unknown;
}

interface JwksCache {
  keys: JwkKey[];
  fetchedAt: number;
}

let jwksCache: JwksCache | null = null;
const JWKS_TTL_MS = 5 * 60 * 1000; // 5 minutes

async function fetchJwks(forceRefresh = false): Promise<JwkKey[]> {
  if (!forceRefresh && jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(env.BETTER_AUTH_JWKS_URL, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`JWKS fetch failed (${res.status})`);
    }
    const data = (await res.json()) as { keys?: JwkKey[] };
    if (!Array.isArray(data.keys) || data.keys.length === 0) {
      throw new Error("JWKS response contained no keys");
    }
    jwksCache = { keys: data.keys, fetchedAt: Date.now() };
    return data.keys;
  } finally {
    clearTimeout(timeout);
  }
}

function decodeBase64UrlJson<T>(segment: string): T {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T;
}

function verifyAudienceClaim(audClaim: unknown, expected: string): boolean {
  if (!expected) return true;
  if (typeof audClaim === "string") return audClaim.replace(/\/+$/, "") === expected;
  if (Array.isArray(audClaim)) {
    return audClaim.some(
      (a) => typeof a === "string" && a.replace(/\/+$/, "") === expected
    );
  }
  return false;
}

/**
 * Cryptographically verifies BetterAuth EdDSA/Ed25519 JWTs using Node's native `node:crypto`
 * and remote JWKS — zero ESM/CJS bundling issues on Vercel serverless runtimes.
 */
async function verifyBetterAuthJwt(token: string): Promise<Record<string, unknown>> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed JWT structure");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);

  if (header.alg !== "EdDSA") {
    throw new Error(`Unsupported JWT algorithm: ${String(header.alg)}`);
  }

  // Locate matching public key (re-fetch JWKS once if kid rotated)
  let keys = await fetchJwks(false);
  let jwk = header.kid ? keys.find((k) => k.kid === header.kid) : keys[0];
  if (!jwk && header.kid) {
    keys = await fetchJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error("Signing key not found in JWKS");
  }

  const publicKey = crypto.createPublicKey({
    key: jwk as crypto.JsonWebKey,
    format: "jwk",
  });

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
  const signature = Buffer.from(signatureB64, "base64url");

  const validSignature = crypto.verify(null, signingInput, publicKey, signature);
  if (!validSignature) {
    throw new Error("Invalid JWT signature");
  }

  // Validate time claims
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp < nowSec) {
    throw new Error("JWT expired");
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSec + 30) {
    throw new Error("JWT not yet valid");
  }

  // Validate issuer & audience
  const expectedIssuer = env.BETTER_AUTH_ISSUER.replace(/\/+$/, "");
  const tokenIssuer =
    typeof payload.iss === "string" ? payload.iss.replace(/\/+$/, "") : "";
  if (expectedIssuer && tokenIssuer !== expectedIssuer) {
    throw new Error(`Issuer mismatch (got ${tokenIssuer})`);
  }

  const expectedAudience = env.BETTER_AUTH_AUDIENCE.replace(/\/+$/, "");
  if (expectedAudience && !verifyAudienceClaim(payload.aud, expectedAudience)) {
    throw new Error("Audience mismatch");
  }

  return payload;
}

async function resolveUserFromToken(token: string): Promise<AuthUser> {
  let payload: Record<string, unknown>;
  try {
    payload = await verifyBetterAuthJwt(token);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "JWT verification failed";
    console.error("Auth JWT verify error:", errMsg);
    throw new AppError(
      `Invalid or expired authentication token (${errMsg})`,
      401,
      "INVALID_TOKEN"
    );
  }

  const userId = typeof payload.sub === "string" ? payload.sub : "";
  if (!userId) {
    throw new AppError("Authentication token missing subject claim", 401, "INVALID_TOKEN");
  }

  // BetterAuth MongoDB adapter stores user documents with ObjectId `_id` (or string `id`)
  const queries: Record<string, unknown>[] = [{ id: userId }];
  if (ObjectId.isValid(userId)) {
    queries.push({ _id: new ObjectId(userId) });
  }

  const userDoc = await Collections.users().findOne({ $or: queries });
  if (!userDoc) {
    throw new AppError("Authenticated user account not found", 401, "USER_NOT_FOUND");
  }

  const accountStatus: AccountStatus =
    userDoc.accountStatus === "inactive" || userDoc.accountStatus === "suspended"
      ? userDoc.accountStatus
      : "active";

  if (accountStatus !== "active") {
    throw new AppError(
      "Your account is currently deactivated. Please contact support.",
      403,
      "ACCOUNT_INACTIVE"
    );
  }

  // Authoritative role comes from MongoDB, never from client claims
  const rawRole = String(userDoc.role || "customer").toLowerCase();
  const role: UserRole =
    rawRole === "admin" || rawRole === "manager" ? rawRole : "customer";

  return {
    id: userDoc.id ? String(userDoc.id) : String(userDoc._id),
    name: String(userDoc.name || ""),
    email: String(userDoc.email || ""),
    role,
    image: userDoc.image ? String(userDoc.image) : undefined,
    phone: userDoc.phone ? String(userDoc.phone) : undefined,
    address: userDoc.address ? String(userDoc.address) : undefined,
    accountStatus,
    businessName: userDoc.businessName ? String(userDoc.businessName) : undefined,
    businessDescription: userDoc.businessDescription
      ? String(userDoc.businessDescription)
      : undefined,
    businessLogo: userDoc.businessLogo ? String(userDoc.businessLogo) : undefined,
    businessAddress: userDoc.businessAddress ? String(userDoc.businessAddress) : undefined,
  };
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }
    req.user = await resolveUserFromToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (token) {
      req.user = await resolveUserFromToken(token);
    }
  } catch {
    // Ignore invalid tokens for optional auth endpoints
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          "You do not have permission to perform this action",
          403,
          "FORBIDDEN"
        )
      );
      return;
    }
    next();
  };
}
