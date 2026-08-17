#!/usr/bin/env python3
"""
Latency Metrics & Percentile Calculator Script
Reads latency_logs.csv and computes statistical P50, P70, P90, P99, and P100 percentiles.
Standard library only (no external dependencies required).
"""

import sys
import os
import csv
import math

CSV_FILE = "latency_logs.csv"

def calculate_percentiles(arr):
    if not arr:
        return {"p50": 0, "p70": 0, "p90": 0, "p99": 0, "p100": 0}
    
    sorted_arr = sorted(arr)
    n = len(sorted_arr)

    def get_p(p):
        idx = max(0, min(n - 1, math.ceil((p / 100.0) * n) - 1))
        return round(sorted_arr[idx], 2)

    return {
        "p50": get_p(50),
        "p70": get_p(70),
        "p90": get_p(90),
        "p99": get_p(99),
        "p100": get_p(100)
    }

def main():
    if not os.path.exists(CSV_FILE):
        print(f"Error: Latency log file '{CSV_FILE}' not found.")
        print("Please execute live Voice RAG queries or trigger the benchmark endpoint to record logs.")
        sys.exit(1)

    t1_list, t2_list, t3_list, total_list = [], [], [], []

    with open(CSV_FILE, "r") as f:
        reader = csv.reader(f)
        for row_idx, row in enumerate(reader):
            if not row or len(row) < 4:
                continue
            # Skip header if present
            if any(col.isalpha() for col in row):
                continue
            try:
                t1 = float(row[0])
                t2 = float(row[1])
                t3 = float(row[2])
                total = float(row[3])
                t1_list.append(t1)
                t2_list.append(t2)
                t3_list.append(t3)
                total_list.append(total)
            except ValueError:
                continue

    if not total_list:
        print(f"Error: No valid latency log entries found in '{CSV_FILE}'.")
        sys.exit(1)

    print("=" * 70)
    print("           VOICE RAG PIPELINE EMPIRICAL LATENCY REPORT           ")
    print("=" * 70)
    print(f"Total Measured Query Runs: {len(total_list)}")
    print("-" * 70)

    metrics = {
        "T1 - STT Audio Transcription (ms)": calculate_percentiles(t1_list),
        "T2 - Vector DB Retrieval (ms)": calculate_percentiles(t2_list),
        "T3 - Model Harness & TTFT (ms)": calculate_percentiles(t3_list),
        "TOTAL END-TO-END LATENCY (ms)": calculate_percentiles(total_list),
    }

    print(f"{'Metric':<38} | {'P50':<7} | {'P70':<7} | {'P90':<7} | {'P100':<7}")
    print("-" * 70)
    for name, p in metrics.items():
        print(f"{name:<38} | {p['p50']:<7.1f} | {p['p70']:<7.1f} | {p['p90']:<7.1f} | {p['p100']:<7.1f}")
    print("=" * 70)

    p100_total = metrics["TOTAL END-TO-END LATENCY (ms)"]["p100"]
    p50_total = metrics["TOTAL END-TO-END LATENCY (ms)"]["p50"]

    if p100_total <= 200.0:
        print("VERDICT: PASS - Sub-200ms latency target satisfied across all percentiles.")
    else:
        print(f"VERDICT: P100 total is {p100_total}ms (P50 is {p50_total}ms).")
    print("=" * 70)

if __name__ == "__main__":
    main()
