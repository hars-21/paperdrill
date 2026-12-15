import { Router } from "express";
import { getPortfolio, getPortfolioHistory } from "../controllers/portfolio";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../utils/asyncHandler";

export const portfolioRouter = Router();

portfolioRouter.get("/", requireAuth, asyncHandler(getPortfolio));
portfolioRouter.get("/history", requireAuth, asyncHandler(getPortfolioHistory));
