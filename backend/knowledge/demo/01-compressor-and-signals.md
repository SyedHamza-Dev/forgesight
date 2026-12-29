---
id: DOC-01
title: The air compressor and its signals
version: 1
audience: all
label: Demonstration document written for ForgeSight. Not from any manufacturer. Not for real maintenance.
---

# The air compressor and its signals

## What the compressor does
The compressor makes the compressed air that a metro train needs for its brakes, doors and
suspension. A motor drives the compressor, the air passes a separator filter and two drying
towers, and it is stored in reservoirs. The machine in ForgeSight is the one recorded in the
public MetroPT-3 dataset; the platform replays that history and is not connected to a train.

## Operating cycle
The compressor does not run all the time. A normal cycle seen in the replayed data:
1. Reservoir pressure falls slowly while the train uses air.
2. At about 8.2 bar the compressor starts under load.
3. It runs under load for about two minutes, until the pressure is about 10 bar.
4. It runs offloaded (motor turning, no air delivered) for a few minutes, then stops.

In February a typical hour had about 6% of its time under load, and almost every hour stayed
below 13.5%.

## Pressure sensors
- **TP2**: pressure on the compressor itself. Near 0 bar when it is not delivering air.
- **TP3**: pressure at the pneumatic panel.
- **H1**: pressure after the cyclonic separator filter.
- **DV pressure**: pressure drop when the towers discharge the air dryers; zero under load.
- **Reservoirs**: pressure of the stored air, close to TP3. Usually between 8 and 10 bar.

## Motor current and oil temperature
- **Motor current** is measured on one phase of the three-phase motor. In the data it is under
  1 A when off, near 3.8 A when offloaded, and about 4.5 to 7 A under load. Start-up peaks of
  about 9 A last only seconds.
- **Oil temperature** follows each cycle. See DOC-03.

## Digital signals
Each is either active or inactive.
- **COMP**: air intake valve. Active when there is no air intake (off or offloaded).
- **DV electric**: outlet valve. Active when the compressor runs under load.
- **Towers**: which drying tower is in use (inactive: tower one, active: tower two).
- **MPG**: starts the compressor under load when pressure falls below 8.2 bar.
- **LPS**: low-pressure switch, active when pressure drops below 7 bar. See DOC-04.
- **Pressure switch**: detects discharge in the drying towers.
- **Oil level**: documented as active when oil is low, but active in almost every reading, so
  its meaning is not confirmed. Do not treat it as a low-oil alarm.
- **Caudal impulses**: pulses counting the air flowing to the reservoirs.
