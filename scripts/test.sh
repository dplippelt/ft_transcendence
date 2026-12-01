#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

COMPOSE_PROJECT="ft_transcendence-test"

COMPOSE=(
	docker compose
	-p "$COMPOSE_PROJECT"
	--env-file .env.test
	-f docker-compose.yml
	-f docker-compose.test.yml
)


generate_secret()
{
	python3 -c 'import secrets; print(secrets.token_hex(32))'
}


generate_fernet_key()
{
	python3 -c '
import base64
import secrets
print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())
'
}


prepare_test_environment()
{
	# Ignore exported development configuration.
	unset POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD
	unset CONTAINER_FE FE_PORT VOLUME_FE_HOST VOLUME_FE_CONTAINER
	unset GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_REDIRECT_URI

	if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
		: "${SECRET_KEY:?Missing CI_SECRET_KEY}"
		: "${TWO_FACTOR_ENCRYPTION_KEY:?Missing CI_TWO_FACTOR_ENCRYPTION_KEY}"
		: "${TWO_FACTOR_RECOVERY_HMAC_KEY:?Missing CI_TWO_FACTOR_RECOVERY_HMAC_KEY}"
	else
		SECRET_KEY="${SECRET_KEY:-$(generate_secret)}"
		TWO_FACTOR_ENCRYPTION_KEY="${TWO_FACTOR_ENCRYPTION_KEY:-$(generate_fernet_key)}"
		TWO_FACTOR_RECOVERY_HMAC_KEY="${TWO_FACTOR_RECOVERY_HMAC_KEY:-$(generate_secret)}"
	fi

	export SECRET_KEY
	export TWO_FACTOR_ENCRYPTION_KEY
	export TWO_FACTOR_RECOVERY_HMAC_KEY
}


cleanup()
{
	local status=$?

	trap - EXIT

	if ! "${COMPOSE[@]}" down --volumes --remove-orphans; then
		echo "Failed to clean up the test environment." >&2
		if (( status == 0 )); then
			status=1
		fi
	fi

	exit "$status"
}


run_pytest()
{
	local path="$1"
	shift

	"${COMPOSE[@]}" run --rm --build backend \
		python -m pytest "$path" \
		-v \
		--maxfail=1 \
		--disable-warnings \
		"$@"
}


group="${1:-all}"
shift || true

case "$group" in
	all)
		test_path="tests"
		;;

	auth|security|lobby|friends|websocket|combat)
		test_path="tests/$group"
		;;

	two-factor)
		test_path="tests/two_factor"
		;;

	lobby)
		shift
		run_pytest tests/lobby "$@"
		;;
    
    friends)
		shift
		run_pytest tests/friends "$@"
		;;

    presence)
		shift
		run_pytest tests/presence "$@"
		;;
    websocket)
        shift
        run_pytest tests/websocket "$@"
        ;;

	combat)
		shift
		run_pytest tests/game/combat "$@"
		;;

	*)
		echo "Unknown test group: $1"
		echo
		echo "Usage:"
		echo "  $0 all"
		echo "  $0 auth"
		echo "  $0 security"
		echo "  $0 two-factor"
		echo "  $0 lobby"
        echo "  $0 friends"
        echo "  $0 presence"
        echo "  $0 websocket"
        echo "  $0 combat"
		echo "Unknown test group: $group" >&2
		echo "Usage: $0 {all|auth|security|two-factor|lobby|friends|websocket|combat}" >&2
		exit 1
		;;
esac

prepare_test_environment
trap cleanup EXIT

run_pytest "$test_path" "$@"
