import { Router } from "express";
import { getTradeHistory, getUserData } from "../controllers/user";
import { asyncHandler } from "../utils/asyncHandler";

export const userRouter = Router();

userRouter.get("/users/me", asyncHandler(getUserData));
userRouter.get("/trades", asyncHandler(getTradeHistory));
