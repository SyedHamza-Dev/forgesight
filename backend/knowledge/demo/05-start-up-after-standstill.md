---
id: DOC-05
title: Start-up after a long standstill
version: 1
audience: all
label: Demonstration document written for ForgeSight. Not from any manufacturer. Not for real maintenance.
---

# Start-up after a long standstill

## What happens
When the train has been parked for a long time, the reservoirs can lose most of their air. At
the next start the compressor must fill them from a low pressure. In the replayed data, pressure
after a standstill was sometimes below 1 bar, and the oil started cold, around 15 to 30 °C.

## What the data looks like
- The compressor runs under load continuously, often for much longer than the usual two minutes.
- The low-pressure switch (LPS) is active until the pressure passes 7 bar.
- Oil temperature rises from a cold start.
- Reservoir pressure rises steadily until about 10 bar; then the normal cycle returns.

## Why detectors may raise an alert
The anomaly detectors learned from February, which had no such start. A long charging
period with an active LPS is outside what they saw, so they may raise an alert. That alert is a
reason to look, not a fault.

## How to tell a normal start-up from a problem
1. Check for a gap in the data or a long stop just before the alert.
2. Check that the pressure rises steadily while the compressor runs under load.
3. After the reservoirs are full, the load share should fall back to its usual values within
   about an hour.
4. If the pressure stops rising, or the compressor keeps running under load after the
   reservoirs should be full, look for a leak (DOC-02) or a valve fault (DOC-04).
