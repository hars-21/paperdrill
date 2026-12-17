import type { NextFunction, Request, RequestHandler, Response } from "express";

export function asyncHandler(
	handler: (req: Request, res: Response, next: NextFunction) => void | Promise<void>,
): RequestHandler {
	return function wrappedHandler(req, res, next) {
		void Promise.resolve(handler(req, res, next)).catch(next);
	};
}
