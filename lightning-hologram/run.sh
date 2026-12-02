#!/usr/bin/env bash
# Start the hologram endpoint in a Lightning Studio (option 2 — manual
# start/stop, since the free plan can't deploy). Run this from the folder
# holding server.py, then expose port 8000 as Public in the Studio's
# Ports panel. Ctrl+C to stop; then Stop the Studio in the Lightning UI
# so the T4 stops billing.

set -e

export TRIPOSR_RESOLUTION="${TRIPOSR_RESOLUTION:-384}"
export PYTORCH_CUDA_ALLOC_CONF="${PYTORCH_CUDA_ALLOC_CONF:-expandable_segments:True}"
export HF_HOME="${HF_HOME:-/teamspace/studios/this_studio/hf-cache}"

cd "$(dirname "$0")"

echo "TRIPOSR_RESOLUTION=$TRIPOSR_RESOLUTION  HF_HOME=$HF_HOME"
exec python server.py
