import type { Request, Response } from "express";
import { issueAccountTicket } from "../utils/websocket";

export async function createWebSocketTicket(req: Request, res: Response) {
	const userId = req.user!.id;
	const ticket = await issueAccountTicket(userId);
	res.status(201).json(ticket);
}
