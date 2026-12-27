import { Router } from "express";
import { getBalance } from "../controllers/balance";
import { asyncHandler } from "../utils/asyncHandler";

export const balanceRouter = Router();

balanceRouter.get("/", asyncHandler(getBalance));
