import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import matterMod from 'matter-js';
import ts from 'typescript';

const Matter = matterMod.default ?? matterMod;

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
      'src/games/neon-merge/rules.ts',
      'src/games/neon-merge/colliderFactory.ts',
      'src/games/neon-merge/remixes.ts'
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
    const { CAT_HOUSE_REMIXES, OIIA_FORMANTS } = await load('src/games/neon-merge/remixes.ts');
    const { createOrbMatterBody } = await load('src/games/neon-merge/colliderFactory.ts');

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

    // 5. NEON SLING MERGE: Orb tiers, squishy shapes, merge chain scaling, danger grace timer & rank tests
    assert.strictEqual(ORB_TIERS.length, 10);
    const seenShapes = new Set();
    for (let i = 0; i < ORB_TIERS.length; i++) {
      const spec = ORB_TIERS[i];
      seenShapes.add(spec.shape);
      assert(spec.shapeLabelKo.length > 0 && spec.shapeLabelEn.length > 0, `Missing shape label at tier ${spec.tier}`);
      assert(spec.secretHintKo.length > 0 && spec.secretHintEn.length > 0, `Missing secret hint at tier ${spec.tier}`);
      assert(spec.bioKo.length > 0 && spec.bioEn.length > 0, `Missing bio at tier ${spec.tier}`);
      if (i > 0) {
        assert(spec.radius > ORB_TIERS[i - 1].radius, 'Orb radius must increase monotonically');
        assert(spec.mass > ORB_TIERS[i - 1].mass, 'Orb mass must increase monotonically');
        assert(spec.points > ORB_TIERS[i - 1].points, 'Orb points must increase monotonically');
      }
    }
    assert(seenShapes.size >= 6, `Expected at least 6 distinct squishy orb shapes, got ${seenShapes.size}`);

    // OIIA Cat-House Remixes invariants (4 tracks, 64 steps, valid O/I/A formants & diatonic pitches)
    assert.strictEqual(CAT_HOUSE_REMIXES.length, 4);
    assert.deepStrictEqual(
      CAT_HOUSE_REMIXES.map((r) => r.bpm),
      [126, 130, 136, 142]
    );
    for (const vowel of ['O', 'I', 'A']) {
      const f = OIIA_FORMANTS[vowel];
      assert(f && f.f1 > 200 && f.f2 > f.f1 && f.f3 > f.f2, `Invalid vowel formant ${vowel}`);
    }
    for (const remix of CAT_HOUSE_REMIXES) {
      assert.strictEqual(remix.kickMask16.length, 16);
      assert.strictEqual(remix.clapMask16.length, 16);
      assert.strictEqual(remix.hatClosedMask16.length, 16);
      assert.strictEqual(remix.hatOpenMask16.length, 16);
      assert.strictEqual(remix.snareUkMask16.length, 16);
      assert.strictEqual(remix.bassMidi64.length, 64);
      assert.strictEqual(remix.chordMidis4.length, 4);
      assert.strictEqual(remix.oiiaPattern64.length, 64);
      const scaleSet = new Set(remix.scalePitchClasses);
      assert.strictEqual(scaleSet.size, 7, `Remix ${remix.id} must use 7-note diatonic scale`);
      for (const m of remix.bassMidi64) {
        if (m > 0) {
          assert(scaleSet.has(m % 12), `Remix ${remix.id} bass MIDI ${m} left scale`);
        }
      }
      let activeChops = 0;
      for (const step of remix.oiiaPattern64) {
        if (step) {
          activeChops += 1;
          assert(['O', 'I', 'A'].includes(step.vowel), `Invalid vowel ${step.vowel}`);
          assert(scaleSet.has(step.midi % 12), `Remix ${remix.id} OIIA MIDI ${step.midi} left scale`);
        }
      }
      assert(activeChops >= 40, `Remix ${remix.id} must have rich OIIA chop phrase (${activeChops})`);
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

    // Headless Matter.js 360-frame multi-shape physics drop & exact SAT zero-overlap audit
    const engine = Matter.Engine.create({
      gravity: { x: 0, y: 1.05 },
      positionIterations: 10,
      velocityIterations: 8
    });
    const WALL_LEFT = 20;
    const WALL_RIGHT = 400;
    const FLOOR_Y = 658;
    const wallThick = 60;
    const wallOpts = { isStatic: true, friction: 0.06, restitution: 0.25, slop: 0.005 };
    Matter.Composite.add(engine.world, [
      Matter.Bodies.rectangle(WALL_LEFT - wallThick * 0.5, 340, wallThick, 820, wallOpts),
      Matter.Bodies.rectangle(WALL_RIGHT + wallThick * 0.5, 340, wallThick, 820, wallOpts),
      Matter.Bodies.rectangle(210, FLOOR_Y + wallThick * 0.5, 560, wallThick, wallOpts)
    ]);

    const matterAdapter = { bodies: Matter.Bodies, body: Matter.Body };
    const testSpawns = [
      [10, 135, 535],
      [9, 295, 545],
      [8, 215, 395],
      [7, 98, 380],
      [6, 318, 390],
      [5, 195, 275],
      [4, 295, 275],
      [3, 105, 265],
      [2, 165, 195],
      [1, 245, 195],
      [4, 125, 160],
      [3, 305, 165],
      [2, 205, 130],
      [1, 270, 120]
    ];
    const spawnedBodies = testSpawns.map(([tier, sx, sy], idx) => {
      const b = createOrbMatterBody(matterAdapter, ORB_TIERS[tier - 1], sx, sy);
      Matter.Body.setAngle(b, ((idx * 37) % 360) * (Math.PI / 180));
      Matter.Composite.add(engine.world, b);
      return b;
    });

    for (let frame = 0; frame < 360; frame++) {
      Matter.Engine.update(engine, 1000 / 60);
    }

    const computeSatPenetration = (vertsA, vertsB) => {
      let minOverlap = Infinity;
      const checkAxes = (poly) => {
        for (let i = 0; i < poly.length; i++) {
          const p1 = poly[i];
          const p2 = poly[(i + 1) % poly.length];
          const ex = p2.x - p1.x;
          const ey = p2.y - p1.y;
          const len = Math.hypot(ex, ey);
          if (len < 1e-8) continue;
          const nx = -ey / len;
          const ny = ex / len;

          let minA = Infinity;
          let maxA = -Infinity;
          for (const v of vertsA) {
            const proj = v.x * nx + v.y * ny;
            if (proj < minA) minA = proj;
            if (proj > maxA) maxA = proj;
          }
          let minB = Infinity;
          let maxB = -Infinity;
          for (const v of vertsB) {
            const proj = v.x * nx + v.y * ny;
            if (proj < minB) minB = proj;
            if (proj > maxB) maxB = proj;
          }
          const ov = Math.min(maxA, maxB) - Math.max(minA, minB);
          if (ov <= 0) return false;
          if (ov < minOverlap) minOverlap = ov;
        }
        return true;
      };
      if (!checkAxes(vertsA) || !checkAxes(vertsB)) return 0;
      return minOverlap;
    };

    let worstWallPen = 0;
    let worstSatPen = 0;
    const bodySubParts = spawnedBodies.map((b) => (b.parts.length > 1 ? b.parts.slice(1) : [b]));

    for (let i = 0; i < bodySubParts.length; i++) {
      for (const part of bodySubParts[i]) {
        for (const v of part.vertices) {
          worstWallPen = Math.max(
            worstWallPen,
            WALL_LEFT - v.x,
            v.x - WALL_RIGHT,
            v.y - FLOOR_Y
          );
        }
      }
      for (let j = i + 1; j < bodySubParts.length; j++) {
        for (const pA of bodySubParts[i]) {
          for (const pB of bodySubParts[j]) {
            const pen = computeSatPenetration(pA.vertices, pB.vertices);
            if (pen > worstSatPen) worstSatPen = pen;
          }
        }
      }
    }
    assert(
      worstWallPen <= 1.2,
      `Wall penetration exceeded tolerance across 14 stacked custom shapes: ${worstWallPen.toFixed(3)}px`
    );
    assert(
      worstSatPen <= 1.2,
      `SAT collider overlap exceeded tolerance across 14 stacked custom shapes: ${worstSatPen.toFixed(3)}px`
    );
    console.log(
      `MATTER SAT AUDIT OK: 14 multi-shape bodies, worstWallPen=${worstWallPen.toFixed(3)}px, worstSatPen=${worstSatPen.toFixed(3)}px`
    );

    console.log('ALL STUDIO VERIFICATION CHECKS PASSED');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
