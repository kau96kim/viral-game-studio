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
      'src/games/pixel-beat-10/board.ts',
      'src/games/neon-merge/rules.ts'
    ]);

    const load = (rel) => import(pathToFileURL(path.join(tempDir, rel.replace(/\.ts$/, '.mjs'))).href);

    const { VariableBpmClock } = await load('src/core/beatClock.ts');
    const { buildChallengeUrl, decodeChallengePayload, encodeChallengePayload } = await load(
      'src/core/challenge.ts'
    );
    const {
      BEATS_PER_STAGE,
      computePulseHeroRank,
      getBassMidiAtStep,
      getEnemyEventsForBeat,
      getLeadNoteAtStep,
      getStageSpec
    } = await load('src/games/pulse-hero/patterns.ts');
    const {
      applyClear,
      BOARD_COLS,
      BOARD_ROWS,
      computePixelBeatRank,
      createEmptyGrid,
      evaluateRectSelection,
      findValidMoves,
      generateBalancedBoard,
      getPixelWaveTheme,
      getWaveDifficultySpec,
      isRectDeadlocked
    } = await load('src/games/pixel-beat-10/board.ts');
    const {
      computeMergeOutcome,
      computeNeonMergeRank,
      DANGER_LIMIT_SEC,
      ORB_TIERS,
      pickNextSpawnTier,
      updateDangerTimer
    } = await load('src/games/neon-merge/rules.ts');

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

    // 3. Pulse Hero 25-stage Single-Key Diatonic Harmony, Camelot V -> i & Progressive Difficulty
    const seenMelodies = new Set();
    const seenGenres = new Set();
    const seenBgs = new Set();
    const seenGrooves = new Set();
    const stageHitCounts = [];
    let stage0HasSyncopation = false;
    let prevBpm = 0;

    for (let s = 0; s <= 24; s++) {
      const spec = getStageSpec(s);
      assert(spec.bpm >= 124 && spec.bpm <= 192, `Unexpected BPM ${spec.bpm} at stage ${s}`);
      assert(spec.bpm >= prevBpm, `BPM must never drop backwards at stage ${s}`);
      prevBpm = spec.bpm;
      assert.strictEqual(spec.bassNotes.length, 16);
      assert.strictEqual(spec.bassMask16.length, 16);
      assert.strictEqual(spec.jamMelody.length, 16);
      assert.strictEqual(spec.arpNotes.length, 16);
      assert.strictEqual(spec.chordRoots.length, 4);
      assert.strictEqual(spec.chordDegrees.length, 4);
      assert.strictEqual(spec.chordIsMajor.length, 4);
      assert.strictEqual(spec.leadNotes64.length, 64, `Stage ${s} must define 64-step lead slice`);
      assert.strictEqual(spec.leadNotes128.length, 128, `Stage ${s} must define 128-step arrangement`);
      assert(
        [
          'samurai_tech',
          'euro_apple',
          'maup_brass',
          'boris_pluck',
          'fred_anthem',
          'acid_psy'
        ].includes(spec.leadVoice),
        `Invalid leadVoice ${spec.leadVoice} at stage ${s}`
      );

      // Strict 7-Note Natural Minor Diatonic Invariant
      const scaleSet = new Set(spec.scalePitchClasses);
      assert.strictEqual(scaleSet.size, 7, `Stage ${s} must have exact 7-note diatonic scale`);

      const activeLeadCount = spec.leadNotes128.filter((val) => val > 0).length;
      assert(
        activeLeadCount >= 46,
        `Stage ${s} must have continuous composed melody (>= 46 notes), got ${activeLeadCount}`
      );
      for (let i = 0; i < 128; i++) {
        const midi = spec.leadNotes128[i];
        if (midi > 0) {
          assert(
            scaleSet.has(midi % 12),
            `Stage ${s} step ${i} lead pitch ${midi} (pc=${midi % 12}) left diatonic scale!`
          );
        }
      }

      for (let bar = 0; bar < 4; bar++) {
        const root = spec.chordRoots[bar];
        const intervals = spec.chordIsMajor[bar] ? [0, 4, 7, 12] : [0, 3, 7, 12];
        for (const iv of intervals) {
          assert(
            scaleSet.has((root + iv) % 12),
            `Stage ${s} bar ${bar} chord tone ${root + iv} left diatonic scale!`
          );
        }
      }

      for (const bm of spec.bassNotes) {
        assert(scaleSet.has(bm % 12), `Stage ${s} bassNote ${bm} left diatonic scale!`);
      }
      for (const am of spec.arpNotes) {
        assert(scaleSet.has(am % 12), `Stage ${s} arpNote ${am} left diatonic scale!`);
      }

      if (s < 24) {
        const nextSpec = getStageSpec(s + 1);
        const cadenceDelta = (nextSpec.scalePitchClasses[0] - spec.scalePitchClasses[0] + 12) % 12;
        assert.strictEqual(
          cadenceDelta,
          5,
          `Camelot V -> i cadence failed between stage ${s} and ${s + 1}: delta=${cadenceDelta}`
        );
      }

      if (s <= 7) {
        seenGrooves.add(spec.drumGroove);
      }
      if (s >= 4 && s <= 18) {
        seenMelodies.add(spec.jamMelody.join(','));
        seenGenres.add(spec.subgenreLabel);
        seenBgs.add(spec.bgStyle);
      }

      let stageHits = 0;
      let buildHits = 0;
      const bar0Sig = [];
      const bar1Sig = [];
      const bar2Sig = [];
      for (let b = 0; b < BEATS_PER_STAGE; b++) {
        if (b < 31) {
          const barChord = spec.chordRoots[Math.floor(b / 8)];
          for (let st = 0; st < 4; st++) {
            const bassMidi = getBassMidiAtStep(spec, b, st);
            assert(
              bassMidi >= 28 && bassMidi <= 51,
              `Stage ${s} b=${b} st=${st} bass ${bassMidi} out of sub-bass bounds 28..51`
            );
            assert(
              scaleSet.has(bassMidi % 12),
              `Stage ${s} b=${b} st=${st} bass ${bassMidi} left diatonic scale`
            );
            const rootDiff = (bassMidi - barChord + 120) % 12;
            assert(
              rootDiff === 0 || rootDiff === 7,
              `Stage ${s} b=${b} st=${st} bass ${bassMidi} != root/5th of bar chord ${barChord}`
            );
          }
        }

        const evs = getEnemyEventsForBeat(s, b);
        if (b === 31) {
          assert.strictEqual(evs.length, 0, `Stage ${s} beat 31 must be empty Pre-Drop Vacuum`);
          assert.strictEqual(
            getLeadNoteAtStep(spec, b, 0),
            null,
            `Stage ${s} beat 31 lead must be silent vacuum`
          );
        }
        if (b >= 28 && b <= 30) {
          buildHits += evs.length;
        }
        if (b === 0 && s >= 1) {
          assert(evs.length >= 1 && evs[0].kind === 'drop', `Stage ${s} beat 0 must spawn Beat-1 Club Drop`);
        }
        if (s === 0 && evs.some((e) => e.offsetInBeat === 0.25 || e.offsetInBeat === 0.5 || e.offsetInBeat === 0.75)) {
          stage0HasSyncopation = true;
        }
        for (const ev of evs) {
          assert(Number.isFinite(ev.jamMidi) && ev.jamMidi >= 48, `Invalid jamMidi ${ev.jamMidi}`);
          assert(Number.isFinite(ev.chordRoot) && ev.chordRoot >= 30, `Invalid chordRoot ${ev.chordRoot}`);
          const stepIndex = Math.round(ev.offsetInBeat * 4);
          const lockedLead = getLeadNoteAtStep(spec, b, stepIndex);
          assert(
            lockedLead !== null && lockedLead.midi >= 48,
            `Stage ${s} beat ${b} step ${stepIndex} spawned note on a melodic rest!`
          );
        }
        const sig = evs.map((e) => `${e.offsetInBeat}:${e.kind}:${e.lane}`).join('|');
        if (b < 8) bar0Sig.push(sig);
        else if (b < 16) bar1Sig.push(sig);
        else if (b < 24) bar2Sig.push(sig);
        stageHits += evs.length;
      }
      assert(buildHits >= 3, `Stage ${s} Beats 28..30 build needs >= 3 targets, got ${buildHits}`);
      stageHitCounts.push(stageHits);
      assert(stageHits >= 20, `Stage ${s} has too few hits: ${stageHits}`);
      assert.notStrictEqual(bar0Sig.join(';'), bar1Sig.join(';'), `Stage ${s} Bar 0 and Bar 1 must differ`);
      assert.notStrictEqual(bar0Sig.join(';'), bar2Sig.join(';'), `Stage ${s} Bar 0 and Drop must differ`);
      assert.notStrictEqual(bar1Sig.join(';'), bar2Sig.join(';'), `Stage ${s} Bar 1 and Drop must differ`);
    }
    assert.strictEqual(stage0HasSyncopation, true, 'Stage 0 must include syncopated subdivisions');
    assert(
      stageHitCounts[0] < stageHitCounts[3] &&
        stageHitCounts[3] < stageHitCounts[6] &&
        stageHitCounts[6] < stageHitCounts[10],
      `Hit density must escalate across tiers: got S0=${stageHitCounts[0]}, S3=${stageHitCounts[3]}, S6=${stageHitCounts[6]}, S10=${stageHitCounts[10]}`
    );
    assert(
      getStageSpec(10).leadBeats < getStageSpec(0).leadBeats,
      'Note scroll leadBeats must tighten from Stage 0 to Stage 10'
    );
    assert(seenGrooves.size >= 5, `Stages 0..7 must span 5 distinct drum grooves (got ${seenGrooves.size})`);
    assert(getStageSpec(17).bpm > getStageSpec(5).bpm, 'BPM must keep escalating past Stage 5 through 18');
    assert(seenMelodies.size >= 10, `Stages 4..18 must feature diverse melodies (got ${seenMelodies.size})`);
    assert(seenGenres.size >= 5, `Stages 4..18 must span multiple subgenres (got ${seenGenres.size})`);
    assert(seenBgs.size >= 5, `Stages 4..18 must span diverse backdrops (got ${seenBgs.size})`);
    assert.strictEqual(computePulseHeroRank(165000, 12, 95), 'S+ DROP GOD');
    assert.strictEqual(computePulseHeroRank(15000, 2, 10), 'B');

    // 4. Pixel Beat 10: Wave monotonic BPM + escalating board difficulty + solver + bomb blast
    for (let w = 0; w < 12; w++) {
      assert(
        getPixelWaveTheme(w + 1).bpm > getPixelWaveTheme(w).bpm,
        `Pixel Beat 10 BPM must strictly increase on wave ${w + 1} (never slow down)`
      );
    }
    assert(
      getWaveDifficultySpec(4).clearRemainingThreshold <
        getWaveDifficultySpec(0).clearRemainingThreshold,
      'Higher waves must require clearing deeper into the board'
    );
    assert.strictEqual(getWaveDifficultySpec(0).seededPairs, 4);
    assert.strictEqual(getWaveDifficultySpec(4).seededPairs, 0);

    const rng = makeSeededRng(20261221);
    for (let w = 0; w < 50; w++) {
      const waveIdx = w % 9;
      const diff = getWaveDifficultySpec(waveIdx);
      const grid = generateBalancedBoard(rng, waveIdx);
      assert.strictEqual(grid.length, BOARD_ROWS);
      assert.strictEqual(grid[0].length, BOARD_COLS);
      const moves = findValidMoves(grid);
      assert(
        moves.rectMoves.length >= diff.minInitialRectMoves,
        `Board ${w} (wave ${waveIdx}) expected >= ${diff.minInitialRectMoves} rect moves, got ${moves.rectMoves.length}`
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
    assert.strictEqual(isRectDeadlocked(deadGrid), true);

    // Exact regression board from user screenshot: rectMoves === 0 even though tapPairs > 0
    const screenshotRows = [
      [5, 0, 0, 0, 0, 0, 0],
      [8, 0, 0, 0, 0, 9, 3],
      [1, 0, 0, 0, 5, 0, 0],
      [8, 6, 5, 3, 6, 0, 0],
      [3, 0, 0, 0, 0, 0, 0],
      [0, 0, 6, 0, 0, 0, 6],
      [6, 0, 6, 0, 0, 0, 5],
      [5, 0, 3, 4, 7, 6, 8]
    ];
    const screenshotGrid = createEmptyGrid();
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        screenshotGrid[r][c] = { value: screenshotRows[r][c], isBomb: r === 3 && c === 3 };
      }
    }
    const screenshotMoves = findValidMoves(screenshotGrid);
    assert.strictEqual(screenshotMoves.rectMoves.length, 0);
    assert.strictEqual(isRectDeadlocked(screenshotGrid), true);
    assert(screenshotMoves.tapPairs.length > 0, 'Tap pairs exist across corners while rectMoves === 0');

    assert.strictEqual(getPixelWaveTheme(2).bpm, 134);
    assert.strictEqual(computePixelBeatRank(46000, 5), '10-GOD');

    // 5. NEON SLING MERGE: Orb tiers, merge chain scaling, danger grace timer & rank tests
    assert.strictEqual(ORB_TIERS.length, 10);
    for (let i = 1; i < ORB_TIERS.length; i++) {
      assert(ORB_TIERS[i].radius > ORB_TIERS[i - 1].radius, 'Orb radius must increase monotonically');
      assert(ORB_TIERS[i].mass > ORB_TIERS[i - 1].mass, 'Orb mass must increase monotonically');
      assert(ORB_TIERS[i].points > ORB_TIERS[i - 1].points, 'Orb points must increase monotonically');
    }

    for (let s = 0; s < 40; s++) {
      const spawned = pickNextSpawnTier(6, makeSeededRng(s + 10));
      assert(spawned >= 1 && spawned <= 4, `Unexpected spawned orb tier ${spawned}`);
    }

    const baseMerge = computeMergeOutcome(2, 1, false);
    const chainMerge = computeMergeOutcome(2, 3, true);
    assert.strictEqual(baseMerge.nextTier, 3);
    assert.strictEqual(chainMerge.nextTier, 3);
    assert(chainMerge.points > baseMerge.points, 'Chain + Overdrive must yield higher merge score');
    assert(chainMerge.overdriveGain <= 32, 'Overdrive charge gain must remain bounded');

    const d1 = updateDangerTimer(0, 1.4, true);
    assert.strictEqual(d1.triggered, false);
    const d2 = updateDangerTimer(d1.timerSec, 1.3, true);
    assert.strictEqual(d2.triggered, true);
    assert(d2.timerSec <= DANGER_LIMIT_SEC + 1e-6);
    const dRecover = updateDangerTimer(d1.timerSec, 1.0, false);
    assert.strictEqual(dRecover.timerSec, 0);

    assert.strictEqual(computeNeonMergeRank(48000, 10, 6), 'S+ SUPERNOVA');
    assert.strictEqual(computeNeonMergeRank(9500, 6, 3), 'A');
    assert.strictEqual(computeNeonMergeRank(500, 2, 1), 'C');

    console.log('ALL STUDIO VERIFICATION CHECKS PASSED');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
