import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function transpileToTempDir(tempDir, files) {
  for (const relPath of files) {
    const absSrc = path.join(ROOT, relPath);
    const source = fs.readFileSync(absSrc, 'utf8');
    // Rewrite extensionless relative imports (e.g. './beatClock') -> './beatClock.mjs'
    const rewritten = source.replace(
      /(from\s+['"])(\.[^'"]+?)(['"])/g,
      (full, prefix, imp, suffix) => {
        if (imp.endsWith('.ts') || imp.endsWith('.mjs') || imp.endsWith('.js')) {
          return `${prefix}${imp.replace(/\.ts$/, '.mjs')}${suffix}`;
        }
        return `${prefix}${imp}.mjs${suffix}`;
      }
    );

    const out = ts.transpileModule(rewritten, {
      compilerOptions: {
        module: ts.ModuleKind.ES2020,
        target: ts.ScriptTarget.ES2020
      }
    });

    const destPath = path.join(tempDir, relPath.replace(/\.ts$/, '.mjs'));
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, out.outputText, 'utf8');
  }
}

function makeSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

async function runTests() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vgs-verify-'));
  try {
    transpileToTempDir(tempDir, [
      'src/core/beatClock.ts',
      'src/core/challenge.ts',
      'src/games/pulse-hero/patterns.ts',
      'src/games/pixel-beat-10/board.ts'
    ]);

    const load = (rel) => import(pathToFileURL(path.join(tempDir, rel.replace(/\.ts$/, '.mjs'))).href);

    const { VariableBpmClock } = await load('src/core/beatClock.ts');
    const { buildChallengeUrl, decodeChallengePayload, encodeChallengePayload } = await load(
      'src/core/challenge.ts'
    );
    const { BEATS_PER_STAGE, computePulseHeroRank, getEnemyEventsForBeat, getStageSpec } = await load(
      'src/games/pulse-hero/patterns.ts'
    );
    const {
      applyClear,
      BOARD_COLS,
      BOARD_ROWS,
      computePixelBeatRank,
      createEmptyGrid,
      evaluateRectSelection,
      findValidMoves,
      generateBalancedBoard,
      getPixelWaveTheme
    } = await load('src/games/pixel-beat-10/board.ts');

    // 1. VariableBpmClock continuity test across 4 BPM drops (124 -> 132 -> 140 -> 148 -> 156)
    const clock = new VariableBpmClock(124, 1.0);
    const stages = [132, 140, 148, 156];
    let prevTime = clock.getTimeForBeat(0);
    assert.strictEqual(prevTime, 1.0);

    for (let i = 0; i < stages.length; i++) {
      const boundaryBeat = (i + 1) * 32;
      const boundaryTimeBefore = clock.getTimeForBeat(boundaryBeat);
      assert(boundaryTimeBefore > prevTime, 'Time must strictly advance');
      clock.setBpmAtBeat(stages[i], boundaryBeat);
      const beatAfter = clock.getBeat(boundaryTimeBefore);
      assert(
        Math.abs(beatAfter - boundaryBeat) < 1e-9,
        `Beat jump detected at boundary ${boundaryBeat}: got ${beatAfter}`
      );
      const roundTripTime = clock.getTimeForBeat(boundaryBeat + 4);
      assert(Math.abs(clock.getBeat(roundTripTime) - (boundaryBeat + 4)) < 1e-9);
      prevTime = boundaryTimeBefore;
    }

    // Verify signed beat delta ms
    const exactBeatTime = clock.getTimeForBeat(130);
    assert(Math.abs(clock.getNearestBeatDeltaMs(exactBeatTime, 1)) < 1e-6);
    assert(Math.abs(clock.getNearestBeatDeltaMs(exactBeatTime - 0.04, 1) - -40) < 1e-4);

    // 2. Challenge URL encode/decode + tamper checksum verification
    const payload = {
      g: 'pixel-beat-10',
      s: 28450,
      c: 19,
      r: 'BRAIN FAIRY',
      n: '유저테스트'
    };
    const token = encodeChallengePayload(payload);
    const url = buildChallengeUrl('https://example.com/pixel-beat-10/', payload);
    const decoded = decodeChallengePayload(url);
    assert.deepStrictEqual(decoded, payload);

    // Tamper checksum -> must reject (null)
    const tampered = `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`;
    assert.strictEqual(decodeChallengePayload(tampered), null);
    assert.strictEqual(decodeChallengePayload('?c=invalid.token.1234'), null);

    // 3. Pulse Hero stage progression & musical pattern integrity (zero orphan off-beats)
    for (let s = 0; s <= 7; s++) {
      const spec = getStageSpec(s);
      assert(spec.bpm >= 126 && spec.bpm <= 172, `Unexpected BPM ${spec.bpm}`);
      assert.strictEqual(spec.bassNotes.length, 16);
      assert.strictEqual(spec.jamMelody.length, 16);
      assert.strictEqual(spec.arpNotes.length, 16);
      assert.strictEqual(spec.chordRoots.length, 4);
      let stageHits = 0;
      for (let b = 0; b < BEATS_PER_STAGE; b++) {
        const evs = getEnemyEventsForBeat(s, b);
        if (s === 0) {
          assert(
            evs.every((e) => e.offsetInBeat === 0),
            `Stage 0 beat ${b} must use downbeats only`
          );
        }
        const hasOffBeat = evs.some((e) => e.offsetInBeat === 0.5);
        if (hasOffBeat) {
          assert(
            evs.some((e) => e.offsetInBeat === 0),
            `Stage ${s} beat ${b} has orphan 0.5 off-beat without downbeat anchor`
          );
        }
        for (const ev of evs) {
          assert(Number.isFinite(ev.jamMidi) && ev.jamMidi >= 48, `Invalid jamMidi ${ev.jamMidi}`);
          assert(Number.isFinite(ev.chordRoot) && ev.chordRoot >= 30, `Invalid chordRoot ${ev.chordRoot}`);
        }
        stageHits += evs.length;
      }
      assert(stageHits >= 12, `Stage ${s} has too few hits: ${stageHits}`);
    }
    assert.strictEqual(computePulseHeroRank(95000, 5, 65), 'S+ RAVE GOD');
    assert.strictEqual(computePulseHeroRank(12000, 2, 10), 'B');

    // 4. Pixel Beat 10: 50 balanced boards + rect/tap solver + bomb 3x3 blast + deadlock check
    const rng = makeSeededRng(20261221);
    for (let w = 0; w < 50; w++) {
      const grid = generateBalancedBoard(rng);
      assert.strictEqual(grid.length, BOARD_ROWS);
      assert.strictEqual(grid[0].length, BOARD_COLS);
      const moves = findValidMoves(grid);
      assert(
        moves.rectMoves.length >= 8,
        `Board ${w} expected >= 8 rect moves, got ${moves.rectMoves.length}`
      );
      const sampleRect = moves.rectMoves[0];
      const check = evaluateRectSelection(grid, sampleRect.r1, sampleRect.c1, sampleRect.r2, sampleRect.c2);
      assert.strictEqual(check.valid, true);
      assert.strictEqual(check.sum, 10);
    }

    // Bomb spawn on 3+ tile clear & 3x3 blast check
    const testGrid = createEmptyGrid();
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        testGrid[r][c] = { value: 5, isBomb: false };
      }
    }
    testGrid[0][0].value = 2;
    testGrid[0][1].value = 3;
    testGrid[0][2].value = 5;
    const clear1 = applyClear(
      testGrid,
      [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
        { row: 0, col: 2 }
      ],
      makeSeededRng(1)
    );
    assert.strictEqual(clear1.clearedCells.length, 3);
    assert(clear1.spawnedBombPos !== null, '3-tile clear must spawn a Pixel Bomb');

    // Triggering that bomb should clear > 2 tiles (3x3 area)
    const bombPos = clear1.spawnedBombPos;
    const partnerPos = { row: 3, col: 3 };
    testGrid[bombPos.row][bombPos.col].value = 4;
    testGrid[partnerPos.row][partnerPos.col].value = 6;
    const clear2 = applyClear(testGrid, [bombPos, partnerPos], makeSeededRng(2));
    assert.strictEqual(clear2.bombTriggered, true);
    assert(clear2.clearedCells.length >= 4, 'Bomb clear must blast adjacent tiles');

    // Deadlock detection on all-9 grid
    const deadGrid = createEmptyGrid();
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        deadGrid[r][c] = { value: 9, isBomb: false };
      }
    }
    assert.strictEqual(findValidMoves(deadGrid).totalCount, 0);
    assert.strictEqual(getPixelWaveTheme(2).bpm, 134);
    assert.strictEqual(computePixelBeatRank(46000, 5), '10-GOD');

    console.log('ALL STUDIO VERIFICATION CHECKS PASSED');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
