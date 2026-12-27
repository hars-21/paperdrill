import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { accountQueryKeys } from "@/lib/query-client";
import { wsManager } from "@/lib/ws";

/**
 * Keeps balances, orders, and trades fresh as the engine emits account events.
 * Queries also fetch on mount as a cold-start fallback.
 */
export function useAccountStream() {
	const { user } = useAuth();
	const queryClient = useQueryClient();
	const userId = user?.id ?? null;

	useEffect(() => {
		if (!userId) return;

		const channel = `account:${userId}`;
		const unsubscribe = wsManager.subscribe(channel, (message) => {
			if (!message || typeof message !== "object") return;
			if ((message as { channel?: unknown }).channel !== channel) return;

			void queryClient.invalidateQueries({
				queryKey: accountQueryKeys.all(userId),
			});
		});

		return unsubscribe;
	}, [queryClient, userId]);
}
