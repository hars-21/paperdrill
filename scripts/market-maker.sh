#!/usr/bin/env bash

set -euo pipefail

repo_dir="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
environment="${1:-dev}"
action="${2:-status}"

if [[ $# -lt 1 || $# -gt 2 ]]; then
	echo "Usage: scripts/market-maker.sh <dev|prod> <start|stop|restart|build|logs|status>" >&2
	exit 2
fi

case "$environment" in
	dev | prod) ;;
	*)
		echo "Unknown environment: $environment (expected dev or prod)" >&2
		exit 2
		;;
esac

compose=("$repo_dir/scripts/compose.sh" "$environment")

case "$action" in
	start)
		if [[ "$environment" == "dev" ]]; then
			"${compose[@]}" up -d --build market-maker
		else
			"${compose[@]}" up -d market-maker
		fi
		;;
	stop)
		"${compose[@]}" stop market-maker
		;;
	restart)
		"${compose[@]}" restart market-maker
		;;
	build)
		"${compose[@]}" build market-maker
		;;
	logs)
		exec "${compose[@]}" logs -f market-maker
		;;
	status)
		"${compose[@]}" ps market-maker
		;;
	*)
		echo "Unknown action: $action" >&2
		echo "Usage: scripts/market-maker.sh <dev|prod> <start|stop|restart|build|logs|status>" >&2
		exit 2
		;;
esac
