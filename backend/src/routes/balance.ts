import { Router } from "express";
import { getBalance, getBalanceHistory } from "../controllers/balance";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../utils/asyncHandler";

export const balanceRouter = Router();

balanceRouter.get("/", requireAuth, asyncHandler(getBalance));
balanceRouter.get("/history", requireAuth, asyncHandler(getBalanceHistory));
