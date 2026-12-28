#!/usr/bin/env python3
"""
CTF Platform Load Test — benchmark/load_test.py
================================================
Simulates up to 100 concurrent virtual users against the CTF platform API
for up to 1 hour (configurable).  No third-party dependencies required beyond
the `requests` package (standard in most Python 3 environments).

Usage
-----
  # Quick smoke-test (10 users, 60 seconds, local backend)
  python3 benchmark/load_test.py -t http://localhost:3000 -d 60 -u 10

  # Full production run (100 users, 1 hour against Vercel)
  python3 benchmark/load_test.py -t https://<your-app>.vercel.app -d 3600 -u 100

  # Use a different credentials file
  python3 benchmark/load_test.py -t <URL> --users-file /path/to/users.json
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import statistics
import sys
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

try:
    import requests
    from requests import Session
except ImportError:
    print("ERROR: 'requests' library not found.  Install it with:  pip3 install requests")
    sys.exit(1)

# ─────────────────────────────────────────────────────────────────────────────
# Constants & defaults
# ─────────────────────────────────────────────────────────────────────────────
DEFAULT_TARGET      = "http://localhost:3000"
DEFAULT_DURATION    = 3600          # seconds — 1 hour
DEFAULT_USERS       = 100
DEFAULT_RAMP_UP     = 30            # seconds to spread user start times
DEFAULT_USERS_FILE  = str(Path(__file__).parent / "users.json")
THINK_TIME_MIN      = 0.5           # seconds between requests (per virtual user)
THINK_TIME_MAX      = 2.5
CONNECT_TIMEOUT     = 10            # seconds
READ_TIMEOUT        = 30            # seconds
REQUEST_TIMEOUT     = (CONNECT_TIMEOUT, READ_TIMEOUT)
DASHBOARD_INTERVAL  = 5             # seconds between console dashboard redraws

# Endpoint weights — must sum to 100
ENDPOINT_WEIGHTS = [
    ("dashboard",        25),
    ("challenges",       20),
    ("challenges_sum",   15),
    ("scoreboard",       15),
    ("announcements",    10),
    ("submissions",       8),
    ("me",                4),
    ("event_status",      2),
    ("tickets_get",       1),
]

# Pre-build a cumulative weight list for O(1) random selection
_WEIGHT_CUM: List[Tuple[str, int]] = []
_cumulative = 0
for _name, _w in ENDPOINT_WEIGHTS:
    _cumulative += _w
    _WEIGHT_CUM.append((_name, _cumulative))
_TOTAL_WEIGHT = _cumulative


# ─────────────────────────────────────────────────────────────────────────────
# Shared metrics store (thread-safe via a lock)
# ─────────────────────────────────────────────────────────────────────────────

class Metrics:
    """Lock-protected collector for per-request statistics."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.latencies:     List[float] = []    # milliseconds
        self.status_codes:  Dict[int, int] = {}
        self.errors:        int = 0
        self.total:         int = 0
        self.per_endpoint:  Dict[str, List[float]] = {}
        self.start_ts:      float = time.monotonic()

    def record(self, endpoint: str, latency_ms: float, status: int) -> None:
        with self._lock:
            self.total += 1
            self.latencies.append(latency_ms)
            self.status_codes[status] = self.status_codes.get(status, 0) + 1
            if status >= 400:
                self.errors += 1
            if endpoint not in self.per_endpoint:
                self.per_endpoint[endpoint] = []
            self.per_endpoint[endpoint].append(latency_ms)

    def record_error(self, endpoint: str) -> None:
        with self._lock:
            self.total += 1
            self.errors += 1
            self.status_codes[0] = self.status_codes.get(0, 0) + 1
            if endpoint not in self.per_endpoint:
                self.per_endpoint[endpoint] = []

    def snapshot(self) -> dict:
        with self._lock:
            lats = list(self.latencies)
            total = self.total
            errors = self.errors
            codes  = dict(self.status_codes)
            elapsed = time.monotonic() - self.start_ts
        rps = total / elapsed if elapsed > 0 else 0.0
        sorted_lats = sorted(lats)
        def pct(p: float) -> float:
            if not sorted_lats:
                return 0.0
            idx = int(math.ceil(p / 100 * len(sorted_lats))) - 1
            return sorted_lats[max(0, idx)]
        return {
            "total": total,
            "errors": errors,
            "error_rate_pct": round(errors / total * 100, 2) if total else 0.0,
            "rps": round(rps, 2),
            "elapsed_s": round(elapsed, 1),
            "p50_ms":  round(pct(50),  1),
            "p90_ms":  round(pct(90),  1),
            "p95_ms":  round(pct(95),  1),
            "p99_ms":  round(pct(99),  1),
            "mean_ms": round(statistics.mean(lats), 1) if lats else 0.0,
            "max_ms":  round(max(lats), 1) if lats else 0.0,
            "status_codes": codes,
        }


# ─────────────────────────────────────────────────────────────────────────────
# Virtual user logic
# ─────────────────────────────────────────────────────────────────────────────

def _pick_endpoint() -> str:
    r = random.randint(1, _TOTAL_WEIGHT)
    for name, cum in _WEIGHT_CUM:
        if r <= cum:
            return name
    return _WEIGHT_CUM[-1][0]


def _fake_ip(user_idx: int) -> str:
    """
    Generate a deterministic private-range IP per virtual user so each VU
    falls into its own rate-limit bucket on the backend (which trusts the
    X-Forwarded-For header via `app.set('trust proxy', 1)`).
    Uses 10.0.x.y space — 10.0.0.1 through 10.0.3.232 for 100 users.
    """
    third  = (user_idx - 1) // 254
    fourth = ((user_idx - 1) % 254) + 1
    return f"10.0.{third}.{fourth}"


def _do_request(session: Session, method: str, url: str, **kwargs) -> Tuple[int, float]:
    """Execute one HTTP request; return (status_code, latency_ms)."""
    t0 = time.monotonic()
    try:
        resp = session.request(method, url, timeout=REQUEST_TIMEOUT, **kwargs)
        latency = (time.monotonic() - t0) * 1000
        return resp.status_code, latency
    except Exception:
        latency = (time.monotonic() - t0) * 1000
        return 0, latency


def virtual_user(
    user_idx: int,
    creds: dict,
    base_url: str,
    end_time: float,
    metrics: Metrics,
    ramp_delay: float,
    stop_event: threading.Event,
) -> None:
    """
    One virtual user thread.
    1. Sleep for ramp_delay seconds (staggered start).
    2. Login to get a bearer token.
    3. In a loop until end_time: pick an endpoint, send request, record result.
    """
    email    = creds["email"]
    code     = creds["code"]
    event_id = creds.get("event_id", "")

    if ramp_delay > 0:
        time.sleep(ramp_delay)

    if stop_event.is_set() or time.monotonic() >= end_time:
        return

    # Each VU gets a unique spoofed IP so it has its own rate-limit bucket.
    spoofed_ip = _fake_ip(user_idx)

    session = Session()
    session.headers.update({
        "Content-Type":     "application/json",
        "Accept":           "application/json",
        "User-Agent":       f"CTFBench/1.0 (user-{user_idx:03d})",
        "X-Forwarded-For":  spoofed_ip,
        "X-Real-IP":        spoofed_ip,
    })

    # ── Step 1: Login ─────────────────────────────────────────────────────────
    token      = None
    challenge_ids: List[str] = []
    max_login_retries = 5

    for attempt in range(max_login_retries):
        if stop_event.is_set():
            return
        try:
            login_resp = session.post(
                f"{base_url}/api/auth/login",
                json={"email": email, "code": code, "event_id": event_id},
                timeout=REQUEST_TIMEOUT,
            )
            lat = 0  # approximate
            metrics.record("login", 0, login_resp.status_code)

            if login_resp.status_code == 200:
                token = login_resp.json().get("token")
                break

            elif login_resp.status_code == 409:
                # Session conflict — force-login
                force_resp = session.post(
                    f"{base_url}/api/auth/login/force",
                    json={"email": email, "code": code, "event_id": event_id},
                    timeout=REQUEST_TIMEOUT,
                )
                metrics.record("login_force", 0, force_resp.status_code)
                if force_resp.status_code == 200:
                    token = force_resp.json().get("token")
                    break

            elif login_resp.status_code == 429:
                time.sleep(random.uniform(5, 15))
            else:
                time.sleep(random.uniform(1, 3))
        except Exception:
            time.sleep(1)

    if not token:
        return

    # ── Step 2: Attach token ──────────────────────────────────────────────────
    session.headers["Authorization"] = f"Bearer {token}"

    # ── Step 3: Fetch challenge list ──────────────────────────────────────────
    try:
        chall_resp = session.get(f"{base_url}/api/challenges", timeout=REQUEST_TIMEOUT)
        if chall_resp.status_code == 200:
            data = chall_resp.json()
            challenges = data if isinstance(data, list) else data.get("challenges", [])
            challenge_ids = [c["id"] for c in challenges if isinstance(c, dict) and "id" in c]
    except Exception:
        pass

    # ── Step 4: Main load loop ────────────────────────────────────────────────
    while not stop_event.is_set() and time.monotonic() < end_time:
        endpoint = _pick_endpoint()

        try:
            if endpoint == "dashboard":
                status, lat = _do_request(session, "GET", f"{base_url}/api/dashboard")

            elif endpoint == "challenges":
                status, lat = _do_request(session, "GET", f"{base_url}/api/challenges")
                if status == 200:
                    try:
                        data = session.get(f"{base_url}/api/challenges", timeout=REQUEST_TIMEOUT).json()
                        challenges = data if isinstance(data, list) else data.get("challenges", [])
                        challenge_ids = [c["id"] for c in challenges if isinstance(c, dict) and "id" in c]
                    except Exception:
                        pass

            elif endpoint == "challenges_sum":
                status, lat = _do_request(session, "GET", f"{base_url}/api/challenges?summary=true")

            elif endpoint == "scoreboard":
                status, lat = _do_request(session, "GET", f"{base_url}/api/scoreboard/{event_id}")

            elif endpoint == "announcements":
                status, lat = _do_request(session, "GET", f"{base_url}/api/announcements/{event_id}")

            elif endpoint == "submissions":
                if challenge_ids:
                    cid = random.choice(challenge_ids)
                    fake_flag = f"BENCH_WRONG_{random.randint(10000,99999)}"
                    status, lat = _do_request(
                        session, "POST", f"{base_url}/api/submissions",
                        json={"challenge_id": cid, "value": fake_flag}
                    )
                else:
                    endpoint = "dashboard"
                    status, lat = _do_request(session, "GET", f"{base_url}/api/dashboard")

            elif endpoint == "me":
                status, lat = _do_request(session, "GET", f"{base_url}/api/me")

            elif endpoint == "event_status":
                status, lat = _do_request(session, "GET", f"{base_url}/api/event-status")

            elif endpoint == "tickets_get":
                status, lat = _do_request(session, "GET", f"{base_url}/api/support/tickets")

            else:
                continue

            metrics.record(endpoint, lat, status)

        except Exception:
            metrics.record_error(endpoint)

        time.sleep(random.uniform(THINK_TIME_MIN, THINK_TIME_MAX))


# ─────────────────────────────────────────────────────────────────────────────
# Real-time console dashboard
# ─────────────────────────────────────────────────────────────────────────────

def _bar(value: float, max_val: float, width: int = 50, char: str = "█") -> str:
    if max_val == 0:
        return "░" * width
    filled = int(round(value / max_val * width))
    return char * filled + "░" * (width - filled)


def dashboard_thread(metrics: Metrics, total_duration: float, stop_event: threading.Event) -> None:
    start_mono = time.monotonic()

    while not stop_event.is_set():
        time.sleep(DASHBOARD_INTERVAL)
        if stop_event.is_set():
            break

        snap    = metrics.snapshot()
        elapsed = time.monotonic() - start_mono
        remain  = max(0.0, total_duration - elapsed)
        progress = elapsed / total_duration if total_duration else 1.0

        elapsed_str = f"{int(elapsed//3600):02d}:{int((elapsed%3600)//60):02d}:{int(elapsed%60):02d}"
        remain_str  = f"{int(remain//3600):02d}:{int((remain%3600)//60):02d}:{int(remain%60):02d}"

        print("\033[2J\033[H", end="")
        print("╔══════════════════════════════════════════════════════════════════╗")
        print("║            🚀  CTF PLATFORM — LOAD TEST DASHBOARD               ║")
        print("╠══════════════════════════════════════════════════════════════════╣")
        print(f"║  Elapsed : {elapsed_str}   │   Remaining : {remain_str}                  ║")
        bar = _bar(progress, 1.0, width=50)
        print(f"║  [{bar}] {progress*100:5.1f}% ║")
        print("╠══════════════════════════════════════════════════════════════════╣")
        print(f"║  Total Requests  : {snap['total']:>10,}                                ║")
        print(f"║  Requests/sec    : {snap['rps']:>10.2f}                                ║")
        err_color = "\033[91m" if snap['error_rate_pct'] > 5 else "\033[92m"
        print(f"║  Error Rate      : {err_color}{snap['error_rate_pct']:>10.2f}%\033[0m                               ║")
        print("╠══════════════════════════════════════════════════════════════════╣")
        print(f"║  Latency (ms)    │  p50: {snap['p50_ms']:>7.1f}  │  p90: {snap['p90_ms']:>7.1f}              ║")
        print(f"║                  │  p95: {snap['p95_ms']:>7.1f}  │  p99: {snap['p99_ms']:>7.1f}              ║")
        print(f"║                  │  avg: {snap['mean_ms']:>7.1f}  │  max: {snap['max_ms']:>7.1f}              ║")
        print("╠══════════════════════════════════════════════════════════════════╣")
        print("║  HTTP Status Codes                                               ║")
        for code, count in sorted(snap["status_codes"].items()):
            label = "NET ERR" if code == 0 else ("OK     " if code < 400 else "ERROR  ")
            print(f"║    [{code:>3}] {label} : {count:>7,}                                      ║")
        print("╠══════════════════════════════════════════════════════════════════╣")
        print("║  Press Ctrl+C to stop early and generate the report.             ║")
        print("╚══════════════════════════════════════════════════════════════════╝")


# ─────────────────────────────────────────────────────────────────────────────
# Report generation
# ─────────────────────────────────────────────────────────────────────────────

def generate_report(metrics: Metrics, args: argparse.Namespace, out_dir: Path) -> None:
    snap = metrics.snapshot()

    results = {
        "meta": {
            "target":        args.target,
            "duration_s":    args.duration,
            "virtual_users": args.users,
            "generated_at":  datetime.now(timezone.utc).isoformat(),
        },
        "summary": snap,
        "per_endpoint": {},
    }

    with metrics._lock:
        ep_copy = {k: list(v) for k, v in metrics.per_endpoint.items()}

    for ep, lats in ep_copy.items():
        if not lats:
            results["per_endpoint"][ep] = {"requests": 0}
            continue
        slats = sorted(lats)
        results["per_endpoint"][ep] = {
            "requests": len(lats),
            "p50_ms":   round(slats[int(math.ceil(0.50 * len(slats))) - 1], 1),
            "p95_ms":   round(slats[int(math.ceil(0.95 * len(slats))) - 1], 1),
            "mean_ms":  round(statistics.mean(lats), 1),
            "max_ms":   round(max(lats), 1),
        }

    json_path = out_dir / "benchmark_results.json"
    with open(json_path, "w") as f:
        json.dump(results, f, indent=2)
    print(f"\n✅ JSON results : {json_path}")

    # ── HTML report ───────────────────────────────────────────────────────────
    ep_rows = ""
    for ep, ep_data in sorted(results["per_endpoint"].items(), key=lambda x: -x[1].get("requests", 0)):
        p95   = ep_data.get("p95_ms", 0)
        color = "#22c55e" if p95 < 300 else ("#f59e0b" if p95 < 1000 else "#ef4444")
        ep_rows += f"""
        <tr>
          <td><code>{ep}</code></td>
          <td>{ep_data.get('requests', 0):,}</td>
          <td>{ep_data.get('mean_ms', 0):.1f}</td>
          <td>{ep_data.get('p50_ms', 0):.1f}</td>
          <td style="color:{color}; font-weight:600;">{ep_data.get('p95_ms', 0):.1f}</td>
          <td>{ep_data.get('max_ms', 0):.1f}</td>
        </tr>"""

    status_rows = ""
    for code, count in sorted(snap["status_codes"].items()):
        pct   = count / snap['total'] * 100 if snap['total'] else 0
        color = "#22c55e" if code == 200 else ("#f59e0b" if 0 < code < 400 else "#ef4444")
        status_rows += f"""
        <tr>
          <td style="color:{color}; font-weight:600;">{code}</td>
          <td>{count:,}</td>
          <td>{pct:.2f}%</td>
        </tr>"""

    # Histogram
    with metrics._lock:
        lats = sorted(metrics.latencies)

    bar_html = ""
    if lats:
        max_lat = max(lats)
        bucket_size = max_lat / 10 if max_lat > 0 else 1
        buckets = [0] * 10
        for lat in lats:
            idx = min(int(lat / bucket_size), 9)
            buckets[idx] += 1
        max_bucket = max(buckets) or 1
        for i, b in enumerate(buckets):
            h = max(2, int(b / max_bucket * 100))
            lo = int(i * bucket_size)
            hi = int((i + 1) * bucket_size)
            bar_html += f'<div class="bar" style="height:{h}px;" title="{lo}-{hi}ms ({b} reqs)"></div>'
    else:
        bar_html = "<p>No data</p>"

    p95_color  = "#22c55e" if snap['p95_ms'] < 500 else ("#f59e0b" if snap['p95_ms'] < 1500 else "#ef4444")
    err_color2 = "#ef4444" if snap['error_rate_pct'] > 5 else "#22c55e"

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CTF Platform — Load Test Report</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap');
    *, *::before, *::after {{ box-sizing: border-box; margin: 0; padding: 0; }}
    :root {{
      --bg:      #0a0a0f; --surface: #12121a; --border: #1e1e2e;
      --accent:  #7c3aed; --accent2: #06b6d4;
      --green:   #22c55e; --red: #ef4444; --amber: #f59e0b;
      --text:    #e2e8f0; --muted: #64748b;
    }}
    body {{ font-family: 'Inter', sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; padding: 2rem; }}
    h1 {{ font-size: 2rem; font-weight: 700; background: linear-gradient(135deg, var(--accent), var(--accent2)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; margin-bottom: 0.25rem; }}
    .subtitle {{ color: var(--muted); font-size: 0.9rem; margin-bottom: 2rem; }}
    .meta {{ display: flex; gap: 1rem; flex-wrap: wrap; margin-bottom: 2rem; }}
    .chip {{ background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 0.5rem 1rem; font-size: 0.85rem; }}
    .chip span {{ color: var(--accent2); font-weight: 600; }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 1rem; margin-bottom: 2rem; }}
    .card {{ background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 1.25rem; }}
    .card .label {{ font-size: 0.75rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.5rem; }}
    .card .value {{ font-size: 1.8rem; font-weight: 700; font-family: 'JetBrains Mono', monospace; }}
    .card .unit  {{ font-size: 0.8rem; color: var(--muted); }}
    section {{ margin-bottom: 2.5rem; }}
    h2 {{ font-size: 1.1rem; font-weight: 600; margin-bottom: 1rem; color: var(--accent2); border-bottom: 1px solid var(--border); padding-bottom: 0.5rem; }}
    table {{ width: 100%; border-collapse: collapse; background: var(--surface); border-radius: 12px; overflow: hidden; }}
    th {{ background: #1a1a2e; color: var(--muted); font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; padding: 0.75rem 1rem; text-align: left; }}
    td {{ padding: 0.75rem 1rem; border-top: 1px solid var(--border); font-size: 0.9rem; font-family: 'JetBrains Mono', monospace; }}
    tr:hover td {{ background: rgba(255,255,255,0.02); }}
    .histogram {{ display: flex; align-items: flex-end; gap: 4px; height: 120px; padding: 1rem; background: var(--surface); border-radius: 12px; border: 1px solid var(--border); }}
    .bar {{ flex: 1; background: linear-gradient(180deg, var(--accent), var(--accent2)); border-radius: 3px 3px 0 0; min-height: 2px; cursor: default; }}
    .bar:hover {{ opacity: 0.7; }}
    footer {{ margin-top: 3rem; color: var(--muted); font-size: 0.8rem; text-align: center; }}
    code {{ background: #1a1a2e; padding: 0.1rem 0.4rem; border-radius: 4px; font-family: 'JetBrains Mono', monospace; }}
  </style>
</head>
<body>
  <h1>🚀 Load Test Report</h1>
  <p class="subtitle">Generated: {results['meta']['generated_at']}</p>

  <div class="meta">
    <div class="chip">Target: <span>{args.target}</span></div>
    <div class="chip">Duration: <span>{args.duration}s ({args.duration//60}m)</span></div>
    <div class="chip">Virtual Users: <span>{args.users}</span></div>
    <div class="chip">Elapsed: <span>{snap['elapsed_s']:.0f}s</span></div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="label">Total Requests</div>
      <div class="value">{snap['total']:,}</div>
    </div>
    <div class="card">
      <div class="label">Throughput</div>
      <div class="value">{snap['rps']:.1f}</div>
      <div class="unit">req / sec</div>
    </div>
    <div class="card">
      <div class="label">Error Rate</div>
      <div class="value" style="color:{err_color2};">{snap['error_rate_pct']:.2f}%</div>
    </div>
    <div class="card">
      <div class="label">p50 Latency</div>
      <div class="value">{snap['p50_ms']:.0f}</div>
      <div class="unit">ms</div>
    </div>
    <div class="card">
      <div class="label">p95 Latency</div>
      <div class="value" style="color:{p95_color};">{snap['p95_ms']:.0f}</div>
      <div class="unit">ms</div>
    </div>
    <div class="card">
      <div class="label">p99 Latency</div>
      <div class="value">{snap['p99_ms']:.0f}</div>
      <div class="unit">ms</div>
    </div>
    <div class="card">
      <div class="label">Max Latency</div>
      <div class="value">{snap['max_ms']:.0f}</div>
      <div class="unit">ms</div>
    </div>
  </div>

  <section>
    <h2>Latency Distribution (Histogram)</h2>
    <div class="histogram">{bar_html}</div>
    <p style="color:var(--muted); font-size:0.78rem; margin-top:0.4rem;">Each bar = 1/10th of observed latency range. Hover for bucket range &amp; count.</p>
  </section>

  <section>
    <h2>Per-Endpoint Breakdown</h2>
    <table>
      <thead><tr><th>Endpoint</th><th>Requests</th><th>Mean (ms)</th><th>p50 (ms)</th><th>p95 (ms)</th><th>Max (ms)</th></tr></thead>
      <tbody>{ep_rows}</tbody>
    </table>
  </section>

  <section>
    <h2>HTTP Status Codes</h2>
    <table>
      <thead><tr><th>Code</th><th>Count</th><th>% of Total</th></tr></thead>
      <tbody>{status_rows}</tbody>
    </table>
  </section>

  <footer>CTF Platform Load Tester &middot; {args.users} virtual users &middot; {args.duration}s duration</footer>
</body>
</html>"""

    html_path = out_dir / "benchmark_report.html"
    with open(html_path, "w") as f:
        f.write(html)
    print(f"✅ HTML report  : {html_path}")


# ─────────────────────────────────────────────────────────────────────────────
# Entrypoint
# ─────────────────────────────────────────────────────────────────────────────

def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="CTF Platform Load Tester — 100-user, 1-hour benchmark")
    p.add_argument("-t", "--target",   default=DEFAULT_TARGET,
                   help=f"Base URL to test (default: {DEFAULT_TARGET})")
    p.add_argument("-d", "--duration", type=int, default=DEFAULT_DURATION,
                   help=f"Test duration in seconds (default: {DEFAULT_DURATION})")
    p.add_argument("-u", "--users",    type=int, default=DEFAULT_USERS,
                   help=f"Concurrent virtual users (default: {DEFAULT_USERS})")
    p.add_argument("--ramp-up",        type=int, default=DEFAULT_RAMP_UP, dest="ramp_up",
                   help=f"Ramp-up time in seconds (default: {DEFAULT_RAMP_UP})")
    p.add_argument("--users-file",     default=DEFAULT_USERS_FILE, dest="users_file",
                   help=f"Path to users.json (default: {DEFAULT_USERS_FILE})")
    return p.parse_args()


def main() -> None:
    args   = parse_args()
    out_dir = Path(__file__).parent

    users_path = Path(args.users_file)
    if not users_path.exists():
        print(f"ERROR: users file not found at {users_path}")
        print("  Run:  cd backend && npm run seed:benchmark")
        sys.exit(1)

    with open(users_path) as f:
        raw = json.load(f)

    all_users  = raw["users"]
    event_id   = raw.get("event_id", "")
    event_name = raw.get("event_name", "unknown")

    if args.users > len(all_users):
        print(f"WARNING: Requested {args.users} users but only {len(all_users)} available. Using all.")
        args.users = len(all_users)

    selected = all_users[: args.users]
    for u in selected:
        u["event_id"] = event_id

    print("╔══════════════════════════════════════════════════════╗")
    print("║         CTF Platform — Load Test Starting...         ║")
    print("╠══════════════════════════════════════════════════════╣")
    print(f"║  Target    : {args.target:<40}║")
    print(f"║  Event     : {event_name:<40}║")
    print(f"║  Duration  : {str(args.duration)+'s ('+str(args.duration//60)+'m)':<40}║")
    print(f"║  Users     : {args.users:<40}║")
    print(f"║  Ramp-up   : {str(args.ramp_up)+'s':<40}║")
    print("╚══════════════════════════════════════════════════════╝\n")

    # Connectivity check
    print(f"  Checking connectivity to {args.target} ...", end="", flush=True)
    try:
        r = requests.get(f"{args.target}/api/auth/events", timeout=(5, 10))
        print(f"  HTTP {r.status_code}\n")
    except Exception as exc:
        print(f"  FAILED ({exc})\n  Continuing anyway — errors will be captured.\n")

    metrics    = Metrics()
    stop_event = threading.Event()
    end_time   = time.monotonic() + args.duration

    # Dashboard thread
    dash_t = threading.Thread(
        target=dashboard_thread,
        args=(metrics, args.duration, stop_event),
        daemon=True,
    )
    dash_t.start()

    print(f"  Launching {args.users} virtual users (ramp-up: {args.ramp_up}s)...\n")

    try:
        with ThreadPoolExecutor(max_workers=args.users) as executor:
            futures = []
            for idx, creds in enumerate(selected):
                delay = (idx / max(args.users - 1, 1)) * args.ramp_up if args.ramp_up > 0 else 0
                fut = executor.submit(
                    virtual_user,
                    idx + 1, creds, args.target,
                    end_time, metrics, delay, stop_event,
                )
                futures.append(fut)

            timeout = args.duration + args.ramp_up + 10
            for fut in as_completed(futures, timeout=timeout):
                try:
                    fut.result()
                except Exception:
                    pass

    except KeyboardInterrupt:
        print("\n\n  Interrupted — generating report...")
    finally:
        stop_event.set()

    # Final summary
    snap = metrics.snapshot()
    print("\n\n" + "=" * 60)
    print("  TEST COMPLETE")
    print("=" * 60)
    print(f"  Total Requests : {snap['total']:,}")
    print(f"  Throughput     : {snap['rps']:.2f} req/s")
    print(f"  Error Rate     : {snap['error_rate_pct']:.2f}%")
    print(f"  p50 latency    : {snap['p50_ms']:.1f} ms")
    print(f"  p95 latency    : {snap['p95_ms']:.1f} ms")
    print(f"  p99 latency    : {snap['p99_ms']:.1f} ms")
    print(f"  Max latency    : {snap['max_ms']:.1f} ms\n")

    generate_report(metrics, args, out_dir)
    print("\n  Done!\n")


if __name__ == "__main__":
    main()
