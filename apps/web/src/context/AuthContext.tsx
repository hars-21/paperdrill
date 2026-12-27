import { createContext, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";

type UserData = {
	id: string;
	name?: string | null;
	email?: string | null;
};

type AuthContextValue = {
	user: UserData | null;
	loading: boolean;
	authenticated: boolean;
	verified: boolean;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
	const [user, setUser] = useState<UserData | null>(null);
	const [loading, setLoading] = useState(true);
	const [verified, setVerified] = useState(false);

	useEffect(() => {
		let active = true;

		api
			.getMe()
			.then((data) => {
				if (active) {
					setUser(data);
					setVerified(!!data.id);
				}
			})
			.catch(() => {
				if (active) setUser(null);
			})
			.finally(() => {
				if (active) setLoading(false);
			});

		return () => {
			active = false;
		};
	}, []);

	return (
		<AuthContext.Provider
			value={{
				user,
				loading,
				authenticated: Boolean(user),
				verified,
			}}
		>
			{children}
		</AuthContext.Provider>
	);
};

export function useAuth() {
	const ctx = useContext(AuthContext);
	if (!ctx) throw new Error("useAuth must be used within AuthProvider");
	return ctx;
}
