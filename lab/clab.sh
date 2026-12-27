#!/bin/sh
# Runs containerlab from its container, for a machine where it is not installed, macOS among them. The nodes run in the
# Docker engine of the host, next to the dev stack.
#   lab/clab.sh deploy -t nokia.clab.yml
#   lab/clab.sh destroy -t nokia.clab.yml --cleanup
cd "$(dirname "$0")" || exit 1
exec docker run --rm --privileged --network host --pid host \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /var/run/netns:/var/run/netns \
  -v /var/lib/docker/containers:/var/lib/docker/containers \
  -v "$PWD:$PWD" -w "$PWD" \
  ${SRLINUX_IMAGE:+-e SRLINUX_IMAGE="$SRLINUX_IMAGE"} \
  "${CLAB_IMAGE:-ghcr.io/srl-labs/clab:latest}" /usr/bin/containerlab "$@"
