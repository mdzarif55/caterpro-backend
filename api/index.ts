import type { Request, Response } from "express";
import { connectDatabase } from "../dist/config/database.js";
import app from "../dist/server.js";

let initialized = false;

export default async function handler(req: Request, res: Response) {
  if (!initialized) {
    await connectDatabase();
    initialized = true;
  }
  return app(req, res);
}
