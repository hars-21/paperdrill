import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import {
	getOpenOrders,
	createOrder,
	getOrderById,
	cancelOrder,
	getOrders,
} from "../controllers/order";
import { orderLimiter } from "../middleware/rateLimit";

export const orderRouter = Router();

orderRouter.get("/", asyncHandler(getOrders));
orderRouter.get("/open", asyncHandler(getOpenOrders));
orderRouter.get("/:orderId", asyncHandler(getOrderById));
orderRouter.post("/", orderLimiter, asyncHandler(createOrder));
orderRouter.delete("/:orderId", orderLimiter, asyncHandler(cancelOrder));
