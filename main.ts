// Rubik's Cube solver for rubiks-cube-solver-01-run-20261206.
//
// Kociemba's two-phase algorithm (twophase.mjs, cubejs-derived, MIT — see NOTICE), strengthened three
// ways over a plain first-solution search:
//   1. Phase 1 tries moves in order of the child's pruning distance and iterative deepening starts at
//      the root's pruning distance, so a fixed node budget reaches better phase-2 entries.
//   2. Each cube is searched from six views: three whole-cube rotations, each also as its inverse cube.
//      A rotation moves which axis is the phase-1 subgroup axis, and the inverse cube has the same
//      optimal length with a different search tree, so the six views find different solutions.
//   3. Every view after the first only has to beat the best length found so far (maxLength shrinks),
//      which prunes its search hard.
// Budgets are node counts, never the clock, so two executions answer byte for byte alike.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, FACES, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Search nodes per view. Six views per cube, ten cubes: sized so the whole set finishes well inside
// the 60 s wall on a slow sandbox CPU while still beating the first-solution baseline by ~2 moves.
const NODES_PER_VIEW = 1_000_000;

// ---------------------------------------------------------------- whole-cube rotations
//
// A rotation is an axis permutation plus a sign per axis, determinant +1 (permutation parity times
// the product of the signs). All 24 are generated in a fixed order; views use numbers 0, 8 and 16,
// which point three different original faces up.

const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const PERM_PARITY = [1, -1, -1, 1, 1, -1];

function allRotations() {
  const out = [];
  for (let p = 0; p < 6; p++) {
    for (let s = 0; s < 8; s++) {
      const sign = [0, 1, 2].map((i) => ((s >> i) & 1 ? -1 : 1));
      if (PERM_PARITY[p] * sign[0] * sign[1] * sign[2] !== 1) continue;
      out.push({ perm: PERMS[p], sign });
    }
  }
  return out;
}

const rotVec = (v, rot) => {
  const w = [0, 0, 0];
  for (let i = 0; i < 3; i++) w[rot.perm[i]] = rot.sign[i] * v[i];
  return w;
};

// Facelet geometry: for face f (U, R, F, D, L, B = 0..5), row r, column c, with a = r - 1, b = c - 1,
// the sticker sits at position pos with outward normal n (x right, y up, z towards F).
const FACE_GEOM = [
  (a, b) => [[b, 1, a], [0, 1, 0]], // U
  (a, b) => [[1, -a, -b], [1, 0, 0]], // R
  (a, b) => [[b, -a, 1], [0, 0, 1]], // F
  (a, b) => [[b, -1, -a], [0, -1, 0]], // D
  (a, b) => [[-1, -a, b], [-1, 0, 0]], // L
  (a, b) => [[-b, -a, -1], [0, 0, -1]], // B
];
const FACE_NORMAL = FACE_GEOM.map((g) => g(0, 0)[1]);

const FACELETS = [];
const INDEX_OF = new Map();
for (let face = 0; face < 6; face++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const [pos, normal] = FACE_GEOM[face](r - 1, c - 1);
      FACELETS.push({ pos, normal });
      INDEX_OF.set(pos.join(',') + '|' + normal.join(','), face * 9 + r * 3 + c);
    }
  }
}

/**
 * The cube seen after rotating the whole cube by `rot`, as a facelet string with colours relabelled
 * so each centre again matches its face letter, plus `orig`: orig[f] is the original face whose
 * normal rotated to face f's normal, so a solution move of face f is a move of orig[f] on the
 * original cube, same power (a rotation preserves clockwise).
 */
function rotatedView(facelets, rot) {
  const orig = new Array(6);
  const relabel = new Array(6);
  for (let o = 0; o < 6; o++) {
    const n = rotVec(FACE_NORMAL[o], rot);
    const f = FACE_NORMAL.findIndex((fn) => fn[0] === n[0] && fn[1] === n[1] && fn[2] === n[2]);
    orig[f] = o;
    relabel[o] = f;
  }
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const pos = rotVec(FACELETS[i].pos, rot);
    const normal = rotVec(FACELETS[i].normal, rot);
    const dest = INDEX_OF.get(pos.join(',') + '|' + normal.join(','));
    out[dest] = FACES[relabel[FACES.indexOf(facelets[i])]];
  }
  return { facelets: out.join(''), orig };
}

/** The inverse cube: solving it and reversing/inverting the moves solves the original. */
function inverseCube(c) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = c.eo[i];
  }
  return inv;
}

// ---------------------------------------------------------------- solving one cube

function solveCube(facelets) {
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error('cube.txt names no cube');
  const rotations = allRotations();
  let best = null;

  const consider = (moves) => {
    if (moves !== null && (best === null || moves.length < best.length)) best = moves;
  };
  const maxLength = () => (best === null ? 22 : best.length - 1);

  for (const index of [0, 8, 16]) {
    if (best !== null && best.length === 0) break;
    const view = rotatedView(facelets, rotations[index]);
    const viewCube = Cube.fromFacelets(view.facelets);
    const mapFace = (m) => view.orig[(m / 3) | 0] * 3 + (m % 3);

    // The rotated cube itself.
    const direct = solve(viewCube, { maxLength: maxLength(), nodes: NODES_PER_VIEW });
    if (direct.moves !== null) consider(direct.moves.map(mapFace));

    // Its inverse: reverse the move order and invert each power (0 <-> 2, half turns stay),
    // then map faces back through the rotation.
    if (best === null || best.length > 0) {
      const inverse = solve(inverseCube(viewCube), { maxLength: maxLength(), nodes: NODES_PER_VIEW });
      if (inverse.moves !== null) {
        const powers = [2, 1, 0];
        consider(inverse.moves.slice().reverse().map((m) => mapFace(((m / 3) | 0) * 3 + powers[m % 3])));
      }
    }
  }

  // Safety net: no view answered, or the best answer does not replay to solved — fall back to a
  // plain first-solution search on the cube as given.
  if (best === null || !cube.clone().apply(best).isSolved()) {
    const fallback = solve(cube, { maxLength: 22, first: true });
    best = fallback.moves ?? [];
  }
  return best;
}

initTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const moves = solveCube(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
