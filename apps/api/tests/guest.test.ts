import { expect, test } from "bun:test";
import { createGuestCookie, readGuestCookie } from "../src/lib/guest";

const secret = "paperdrill-guest-cookie-tests-only-0123456789";
const userId = "11111111-2222-4333-8444-555555555555";

test("guest cookie round-trips the user id", () => {
	const cookie = createGuestCookie(userId, secret);

	expect(readGuestCookie(`other=1; pd_guest=${cookie}; foo=bar`, secret)).toBe(userId);
});

test("tampered or unsigned cookies are rejected", () => {
	const cookie = createGuestCookie(userId, secret);

	expect(readGuestCookie(`pd_guest=${cookie.slice(0, -1)}X`, secret)).toBeNull();
	expect(readGuestCookie(`pd_guest=${userId}`, secret)).toBeNull();
	expect(readGuestCookie(`pd_guest=${cookie}`, "a-different-secret-of-sufficient-length")).toBeNull();
	expect(readGuestCookie(undefined, secret)).toBeNull();
});
