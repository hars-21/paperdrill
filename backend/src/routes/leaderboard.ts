import { Router } from "express";
import { getLeaderboard, getMyLeaderboardEntry } from "../controllers/leaderboard";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../utils/asyncHandler";

export const leaderboardRouter = Router();

leaderboardRouter.get("/", asyncHandler(getLeaderboard));
leaderboardRouter.get("/me", requireAuth, asyncHandler(getMyLeaderboardEntry));
