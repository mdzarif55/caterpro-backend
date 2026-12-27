import { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import { Collections } from "../config/database.js";
import { env } from "../config/env.js";
import { AccountStatus, AuthUser, UserRole } from "../types/index.js";
import { AppError } from "../utils/errors.js";

// Load ESM-only `jose` dynamically so it works in CommonJS serverless runtimes (Vercel)
type JoseModule = typeof import("jose");
let josePromise: Promise<JoseModule> | null = null;
let jwksResolver: ReturnType<JoseModule["createRemoteJWKSet"]> | null = null;

async function getJose(): Promise<JoseModule> {
  if (!josePromise) {
    // Use Function wrapper to prevent tsc from transpiling dynamic import() into require()
    const dynamicImport = new Function("specifier", "return import(specifier)");
    josePromise = dynamicImport("jose") as Promise<JoseModule>;
  }
  return josePromise;
}

async function getJwks() {
  if (!jwksResolver) {
    const { createRemoteJWKSet } = await getJose();
    jwksResolver = createRemoteJWKSet(new URL(env.BETTER_AUTH_JWKS_URL), {
      timeoutDuration: 8000,
    });
  }
  return jwksResolver;
}

async function resolveUserFromToken(token: string): Promise<AuthUser> {
  let payload: Record<string, unknown>;
  try {
    const { jwtVerify } = await getJose();
    const jwks = await getJwks();
    const result = await jwtVerify(token, jwks, {
      issuer: env.BETTER_AUTH_ISSUER,
      audience: env.BETTER_AUTH_AUDIENCE,
    });
    payload = result.payload as Record<string, unknown>;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "JWT verification failed";
    console.error("Auth JWT verify error:", errMsg, {
      jwksUrl: env.BETTER_AUTH_JWKS_URL,
      expectedIssuer: env.BETTER_AUTH_ISSUER,
      expectedAudience: env.BETTER_AUTH_AUDIENCE,
    });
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

  // BetterAuth MongoDB adapter stores user documents with string `id` or ObjectId `_id`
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
