import { Router } from "express";
import { orderRouter } from "./order";
import { userRouter } from "./user";
import { marketRouter } from "./market";
import { balanceRouter } from "./balance";

export const appRouter = Router();

appRouter.use(userRouter);
appRouter.use("/balances", balanceRouter);
appRouter.use("/orders", orderRouter);
appRouter.use("/markets", marketRouter);
