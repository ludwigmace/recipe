#!/usr/bin/env bash
set -euo pipefail

environment="${1:-}"
commit="${2:-}"

case "$environment" in
  stage)
    port=3001
    service=reciperepo-stage.service
    ;;
  prod)
    port=3002
    service=reciperepo-prod.service
    ;;
  *)
    echo "Usage: bash scripts/deploy.sh <stage|prod> <commit-sha>" >&2
    exit 2
    ;;
esac

if [[ ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Expected a full 40-character lowercase Git commit SHA." >&2
  exit 2
fi

workspace="${GITHUB_WORKSPACE:-$(git rev-parse --show-toplevel)}"
git -C "$workspace" cat-file -e "${commit}^{commit}"

deploy_root="/opt/reciperepo/$environment"
releases="$deploy_root/releases"
release="$releases/$commit"
current="$deploy_root/current"

mkdir -p "$releases"
exec 9>"$deploy_root/deploy.lock"
if ! flock -n 9; then
  echo "Another $environment deployment is already running." >&2
  exit 1
fi

if [[ ! -d "$release" ]]; then
  temporary_release="$releases/.${commit}.tmp.$$"
  cleanup() {
    rm -rf "$temporary_release"
  }
  trap cleanup EXIT

  mkdir "$temporary_release"
  git -C "$workspace" archive --format=tar "$commit" | tar -xf - -C "$temporary_release"
  (
    cd "$temporary_release"
    npm ci
    npm run build
  )
  chmod -R g+rX "$temporary_release"
  mv "$temporary_release" "$release"
  trap - EXIT
fi

previous_release=""
if [[ -L "$current" ]]; then
  previous_release="$(readlink "$current")"
fi

switch_release() {
  local target="$1"
  local temporary_link="$deploy_root/.current.$$"
  ln -s "$target" "$temporary_link"
  mv -Tf "$temporary_link" "$current"
}

restore_previous_release() {
  if [[ -n "$previous_release" ]]; then
    switch_release "$previous_release"
    /usr/bin/sudo -n /usr/bin/systemctl restart "$service" || true
  else
    rm -f "$current"
  fi
}

switch_release "$release"
if ! /usr/bin/sudo -n /usr/bin/systemctl restart "$service"; then
  restore_previous_release
  echo "Could not restart $service; restored the previous release." >&2
  exit 1
fi

for attempt in {1..15}; do
  if curl --fail --silent --show-error --max-time 5 "http://127.0.0.1:$port/" >/dev/null; then
    echo "Deployed $commit to $environment."
    exit 0
  fi
  sleep 2
done

restore_previous_release
echo "Health check failed for $environment; restored the previous release." >&2
exit 1
