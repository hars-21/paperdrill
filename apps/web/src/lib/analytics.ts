const disabledAnalytics = {
	capture: () => undefined,
	identify: () => undefined,
	reset: () => undefined,
};

const analyticsEnabled = false;

export function useAnalytics() {
	return disabledAnalytics;
}

export { analyticsEnabled };
