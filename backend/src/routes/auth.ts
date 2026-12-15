import { Router } from "express";
import { createWebSocketTicket } from "../controllers/auth";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";

export const authRouter = Router();

authRouter.post("/ws-ticket", requireAuth, asyncHandler(createWebSocketTicket));
