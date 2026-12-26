import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { pool } from "../config/database.js";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: "fan" | "admin";
  };
}

interface TokenPayload {
  sub: string;
  email: string;
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authentication required",
    });
  }

  const token = authHeader.slice(7);
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    return res.status(500).json({
      message: "Authentication is not configured",
    });
  }

  try {
    const decoded = jwt.verify(token, secret);

    if (typeof decoded === "string" || !decoded.sub || !decoded.email) {
      return res.status(401).json({
        message: "Invalid token",
      });
    }

    const payload = decoded as TokenPayload;

    // Always retrieve the user's current role from PostgreSQL.
    const result = await pool.query(
      `SELECT id, email, role
       FROM users
       WHERE id = $1 AND email = $2`,
      [payload.sub, payload.email],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "User account not found",
      });
    }

    const user = result.rows[0];

    if (!["fan", "admin"].includes(user.role)) {
      return res.status(403).json({
        message: "Invalid user role",
      });
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    console.error("[AUTH] Authentication error:", error);

    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({
      message: "Admin access required",
    });
  }

  next();
}
