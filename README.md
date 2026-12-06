# Rubik's Cube solver — rubiks-cube-solver-01-run-20261206

[![make.fun bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/huttey/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/huttey/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A short-solution solver for scrambled 3x3x3 cubes, built for the make.fun bounty
[Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).
It reads each instance's `cube.txt` facelet string and writes a `solution.txt` move string,
as short as it can find in the half-turn metric.

## How it works

The core is Kociemba's two-phase algorithm (`twophase.mjs` on the cubie model in `cube.mjs`,
derived from cubejs — MIT, see `NOTICE`), with the search strengthened so a fixed node budget
finds shorter solutions than a plain first-solution search:

- **Ordered phase 1.** At each phase-1 node, candidate moves are tried in order of the child
  state's pruning distance (best first), and iterative deepening starts at the root's pruning
  distance instead of zero. Promising phase-2 entries are reached early.
- **Six views per cube.** The cube is searched under three whole-cube rotations (which move
  which axis is the phase-1 subgroup axis), each also as its inverse cube (same optimal length,
  different search tree). Solutions are mapped back to the original cube's faces.
- **Shrinking bound.** Every view after the first only has to beat the best length found so
  far, which prunes its search hard. The best solution is replay-verified before it is written,
  with a plain first-solution search as a safety fallback.

Budgets are node counts (1,000,000 per view), never the clock, so the program is deterministic:
two executions on the same set answer byte for byte alike. Node 22, standard library only,
no dependencies; pruning and move tables are generated in code at startup.

## Run it

```
mkdir -p out && MAKEFUN_INPUT_DIR=<input dir> MAKEFUN_OUTPUT_DIR=out node main.ts
```

New to make.fun? Join with this referral: https://make.fun/r/rsq9xkyh
