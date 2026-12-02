# JARVIS hologram endpoint — Lightning AI

A [LitServe](https://github.com/Lightning-AI/litserve) endpoint that turns a
text prompt into a GLB mesh: **SDXL base → rembg → TripoSR**.
`jarvis-3d` (the container in this repo) calls it; on any failure it falls
back to a primitive keyword mesh, so the rest of JARVIS keeps working while
this is being set up.

Sized for a **16 GB T4** (Lightning free‑credit GPU), tuned for detail
over speed: SDXL base renders a 1024px reference (30 steps, real guidance)
that's downsampled to TripoSR's 512px input, and TripoSR meshes at
marching‑cubes resolution 384 (stepping down to 320/256 on GPU OOM). SDXL is
swapped to CPU while TripoSR runs. Single‑image reconstruction, so the far side of an object
is smoothed — but no multi‑view / nvdiffrast dependency stack to fight.
Knobs: `SDXL_STEPS`, `SDXL_GUIDANCE`, `SDXL_SIZE`, `TRIPOSR_RESOLUTION`.
For the old fast path set `SDXL_MODEL=stabilityai/sdxl-turbo` (steps,
guidance and size then default to 4 / 0 / 512) and `TRIPOSR_RESOLUTION=256`.

---

## 1. One‑time setup in a Lightning Studio

Create a Studio, attach a **T4** GPU (free‑credit tier). Get `server.py` and
`requirements.txt` into it (drag‑and‑drop, or `git clone` your repo). Then in
the Studio terminal, from the folder holding those two files:

```bash
# TripoSR is not on PyPI
git clone https://github.com/VAST-AI-Research/TripoSR

# drop TripoSR's torch pins (they'd downgrade the base image's torch) and
# loosen its hard pins, then install
sed -i '/^torch/d; /^torchvision/d; s/==.*//' TripoSR/requirements.txt
pip install -r TripoSR/requirements.txt
pip install -r requirements.txt        # this endpoint's pins win

# models download once — send them to the Studio's persistent disk
export HF_HOME=/teamspace/studios/this_studio/hf-cache

python server.py                       # first run downloads ~10 GB
```

Then in a **second terminal tab**:
```bash
curl -sX POST localhost:8000/predict -H 'content-type: application/json' \
  -d '{"prompt":"a sports car"}' -o out.glb && ls -la out.glb
```
`out.glb` should be a few hundred KB to a few MB.

### If `torchmcubes` fails to build

It compiles a CUDA extension inside pip's build isolation where torch isn't
visible. Install it on its own:

```bash
sudo apt-get update && sudo apt-get install -y build-essential ninja-build
pip install --no-build-isolation "git+https://github.com/tatsy/torchmcubes.git"
```

---

## 2. Make it reachable — pick one

**A. Deploy (scales to zero, cheapest):**
```bash
pip install lightning-sdk
lightning deploy server.py --name jarvis-hologram --machine T4 \
    --min-replicas 0 --max-replicas 1 --idle-timeout 300
```
Mount the same persistent volume you used for `HF_HOME`. The output gives an
**endpoint URL** (ends in `/predict`) and an **auth token**.

**B. If deploy is blocked on the free plan:** stop `server.py`, in the
Studio's **Ports** panel add port **8000** → **Public**, restart
`python server.py`, keep the Studio running. Your URL is the public one it
shows **+ `/predict`**; no token (leave `LIGHTNING_API_KEY` blank).
*Downside: the Studio's T4 bills continuously while it's on — stop it when
you're not generating.*

### Timing on a T4
Cold start (model load) ≈ 60–120 s. Warm generation ≈ 45–90 s (SDXL base 30
steps at 1024px + TripoSR at res 384). Timeouts: endpoint 480 s, `jarvis-3d`
540 s, core 600 s.

---

## 3. Wire it into JARVIS

Put the values into the repo‑root `.env`:

```
LIGHTNING_ENDPOINT_URL=<the URL ending in /predict>
LIGHTNING_API_KEY=<the token, or blank for option B>
```

then:
```bash
docker compose up -d jarvis-3d
```

`jarvis-3d` sends `Authorization: Bearer <LIGHTNING_API_KEY>` (omitted if
blank) and `{"prompt": "..."}`, expects raw GLB bytes, and tags the result
`X-Hologram-Source: lightning` (or `primitive-fallback`).

---

## Free‑tier reality

- The free plan's monthly credits cover **T4** (not L4/A10G). This endpoint
  is sized for the T4.
- At ~20 s warm + a 300 s keep‑warm tail per burst, the monthly free credits
  are roughly **a few dozen sessions/month** — fine for personal use, not a
  shared service. Watch the credit balance in the Lightning UI.
- No SLA on the free tier — the deployment/Studio can be evicted. That's what
  the primitive fallback in `jarvis-3d` is for.
- The same `server.py` runs unchanged on **Modal** (T4 there is credit‑covered
  too) if Lightning doesn't work out.
