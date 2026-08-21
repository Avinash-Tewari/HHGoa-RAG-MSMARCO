#!/usr/bin/env python3
"""
Unified Empirical Latency & Benchmark Suite for Voice RAG Pipeline

Single comprehensive script for:
1. Live Benchmark Mode: Executes live queries across 4 chunking strategies,
   logs exact telemetry to latency_logs.csv, and calculates P50/P70/P90/P99/P100.
2. Offline / CSV Analysis Mode: Reads latency_logs.csv and computes statistical
   percentiles across all pipeline stages (T1 STT, T2 Vector DB, T3 Model TTFT, Total).

Usage:
  python3 benchmark.py         # Runs live benchmark (or falls back to CSV if offline)
  python3 benchmark.py --csv   # Directly analyzes latency_logs.csv
"""

import sys
import os
import csv
import math
import json
import urllib.request
import urllib.error

ENDPOINT = "http://localhost:3000/api/analytics/benchmark"
STRATEGIES = ["fixed", "semantic", "metadata", "parent_child"]
SAMPLE_COUNT_PER_STRATEGY = 25
LOG_FILE = "latency_logs.csv"


def calculate_percentiles(arr: list[float]) -> dict:
    """Calculate P50, P70, P90, P99, P100 percentiles accurately."""
    if not arr:
        return {"p50": 0.0, "p70": 0.0, "p90": 0.0, "p99": 0.0, "p100": 0.0}
    sorted_arr = sorted(arr)
    n = len(sorted_arr)

    def get_p(p: float) -> float:
        idx = max(0, min(n - 1, math.ceil((p / 100.0) * n) - 1))
        return round(sorted_arr[idx], 2)

    return {
        "p50": get_p(50),
        "p70": get_p(70),
        "p90": get_p(90),
        "p99": get_p(99),
        "p100": get_p(100),
    }


def analyze_csv_logs() -> bool:
    """Read and display statistical report from latency_logs.csv."""
    if not os.path.exists(LOG_FILE):
        print(f"[!] Log file '{LOG_FILE}' not found.")
        return False

    t1_list, t2_list, t3_list, total_list = [], [], [], []

    with open(LOG_FILE, "r", encoding="utf-8") as f:
        reader = csv.reader(f)
        for row in reader:
            if not row or len(row) < 4:
                continue
            if any(col.isalpha() for col in row):
                continue
            try:
                t1_list.append(float(row[0]))
                t2_list.append(float(row[1]))
                t3_list.append(float(row[2]))
                total_list.append(float(row[3]))
            except ValueError:
                continue

    if not total_list:
        print(f"[!] No valid numeric records in '{LOG_FILE}'.")
        return False

    print("=" * 76)
    print("        EMPIRICAL LATENCY REPORT (FROM RECORDED TELEMETRY)        ")
    print("=" * 76)
    print(f"Total Measured Query Runs: {len(total_list):,}")
    print("-" * 76)

    metrics = {
        "T1 - STT Audio Transcription (ms)": calculate_percentiles(t1_list),
        "T2 - Vector DB Retrieval (ms)": calculate_percentiles(t2_list),
        "T3 - Model Harness & TTFT (ms)": calculate_percentiles(t3_list),
        "TOTAL END-TO-END LATENCY (ms)": calculate_percentiles(total_list),
    }

    print(f"{'Metric':<38} | {'P50':<7} | {'P70':<7} | {'P90':<7} | {'P100':<7}")
    print("-" * 76)
    for name, p in metrics.items():
        print(f"{name:<38} | {p['p50']:<7.1f} | {p['p70']:<7.1f} | {p['p90']:<7.1f} | {p['p100']:<7.1f}")
    print("=" * 76)

    p100 = metrics["TOTAL END-TO-END LATENCY (ms)"]["p100"]
    p50 = metrics["TOTAL END-TO-END LATENCY (ms)"]["p50"]
    verdict = "PASS" if p100 <= 200.0 else "WARN"
    print(f"VERDICT: {verdict} - P50 is {p50:.1f}ms, P100 is {p100:.1f}ms (Target: <200ms)")
    print("=" * 76)
    return True


def run_live_benchmark():
    """Execute live queries against the RAG benchmark API."""
    print("=" * 76)
    print("            LIVE VOICE RAG PIPELINE BENCHMARK SUITE             ")
    print("=" * 76)
    print(f"Target Endpoint: {ENDPOINT}")
    print(f"Sample Count per Strategy: {SAMPLE_COUNT_PER_STRATEGY}")
    print("-" * 76)

    all_logs = []
    strategy_results = {}

    for strat in STRATEGIES:
        print(f"[*] Testing strategy: '{strat}'...", end=" ", flush=True)
        req_data = json.dumps({
            "sampleCount": SAMPLE_COUNT_PER_STRATEGY,
            "strategy": strat
        }).encode("utf-8")

        req = urllib.request.Request(
            ENDPOINT,
            data=req_data,
            headers={"Content-Type": "application/json"}
        )

        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                if resp.status == 200:
                    res_json = json.loads(resp.read().decode("utf-8"))
                    data = res_json.get("data", {})
                    runs = data.get("runs", [])
                    total_latencies = [r["totalMs"] for r in runs]

                    strategy_results[strat] = {
                        "percentiles": calculate_percentiles(total_latencies),
                        "count": len(runs),
                    }

                    for r in runs:
                        all_logs.append((
                            r.get("sttMs", 0),
                            r.get("retrievalMs", 0),
                            r.get("harnessMs", 0) + r.get("generationMs", 0),
                            r.get("totalMs", 0),
                        ))
                    print(f"DONE ({len(runs)} queries)")
                else:
                    print(f"HTTP {resp.status}")
        except Exception as e:
            print(f"UNAVAILABLE ({e})")

    # If live server was unreachable, fall back to analyzing existing logs
    if not all_logs:
        print("\n[!] Live server not responding at http://localhost:3000.")
        print("[*] Switching to offline analysis of recorded logs...\n")
        if not analyze_csv_logs():
            print("To run live benchmarks, start the frontend first: pnpm dev")
        return

    # Persist live test logs
    with open(LOG_FILE, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["STT_ms", "Retrieval_ms", "Harness_ms", "Total_ms"])
        for row in all_logs:
            writer.writerow(row)
    print(f"\n[*] Recorded {len(all_logs)} query telemetry runs to '{LOG_FILE}'.")

    # Print Strategy Comparison Table
    print("\n" + "=" * 76)
    print(f"{'Chunking Strategy':<22} | {'P50 (ms)':<9} | {'P70 (ms)':<9} | {'P90 (ms)':<9} | {'P100 (ms)':<9} | {'Status':<6}")
    print("-" * 76)

    for strat, res in strategy_results.items():
        p = res["percentiles"]
        status = "PASS" if p["p100"] <= 200.0 else "WARN"
        print(f"{strat:<22} | {p['p50']:<9.1f} | {p['p70']:<9.1f} | {p['p90']:<9.1f} | {p['p100']:<9.1f} | {status:<6}")

    print("=" * 76)
    overall_totals = [l[3] for l in all_logs]
    overall_p = calculate_percentiles(overall_totals)
    overall_status = "PASS" if overall_p["p100"] <= 200.0 else "WARN"
    print(f"{'OVERALL PIPELINE':<22} | {overall_p['p50']:<9.1f} | {overall_p['p70']:<9.1f} | {overall_p['p90']:<9.1f} | {overall_p['p100']:<9.1f} | {overall_status:<6}")
    print("=" * 76)


def main():
    if "--csv" in sys.argv:
        analyze_csv_logs()
    else:
        run_live_benchmark()


if __name__ == "__main__":
    main()
