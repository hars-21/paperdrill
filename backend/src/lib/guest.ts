import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { CookieOptions } from "express";
import { config } from "../config";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(userId: string, secret: string) {
	return createHmac("sha256", secret).update(userId).digest("base64url");
}

export function createGuestCookie(userId: string = randomUUID(), secret: string = config.guest.secret) {
	return `${userId}.${sign(userId, secret)}`;
}

export function readGuestCookie(
	cookieHeader: string | undefined,
	secret = config.guest.secret,
): string | null {
	if (!cookieHeader) return null;

	for (const part of cookieHeader.split(";")) {
		const [name, ...rest] = part.trim().split("=");
		if (name !== config.guest.cookieName) continue;

		const value = rest.join("=");
		const dot = value.lastIndexOf(".");
		if (dot < 0) return null;

		const userId = value.slice(0, dot);
		if (!UUID_PATTERN.test(userId)) return null;

		const expected = Buffer.from(sign(userId, secret));
		const actual = Buffer.from(value.slice(dot + 1));
		if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
		return userId;
	}

	return null;
}

export function guestCookieOptions(): CookieOptions {
	return { ...config.cookie, maxAge: config.guest.maxAgeMs };
}
