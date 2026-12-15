import { Router } from "express";
import { getTradeHistory, getUserData } from "../controllers/user";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../utils/asyncHandler";

export const userRouter = Router();

userRouter.get("/users/me", requireAuth, asyncHandler(getUserData));
userRouter.get("/trades", requireAuth, asyncHandler(getTradeHistory));
