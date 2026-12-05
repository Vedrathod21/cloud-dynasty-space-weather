import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  evaluateCombinationalGates,
  evaluateTmrVoter,
  FSM_STATE_BITS,
} from '../server/logicDesignEngine.js';

test('Team 13 formal verification: exhaustive 32-vector Boolean truth table and FSM determinism', () => {
  let activeCount = 0;
  for (let mask = 0; mask < 32; mask++) {
    const rGe1 = Boolean(mask & 1);
    const sGe1 = Boolean(mask & 2);
    const gGe2 = Boolean(mask & 4);
    const bzSouth = Boolean(mask & 8);
    const telemetryObserved = Boolean(mask & 16);

    const out = evaluateCombinationalGates({ rGe1, sGe1, gGe2, bzSouth, telemetryObserved });

    assert.equal(out.telemetryHoldGate, !telemetryObserved);
    assert.equal(out.hfRadioFadeGate, rGe1 && telemetryObserved);
    assert.equal(out.polarRadiationGate, sGe1 && telemetryObserved);
    assert.equal(out.gicGridWatchGate, (gGe2 || bzSouth) && telemetryObserved);
    assert.equal(out.spacecraftSafeguardGate, rGe1 && sGe1 && bzSouth && telemetryObserved);
    assert.equal(out.rtlStateBits, FSM_STATE_BITS[out.nextFsmState]);

    if (!telemetryObserved) {
      assert.equal(out.nextFsmState, 'S4_TELEMETRY_HOLD');
    } else if (out.spacecraftSafeguardGate) {
      assert.equal(out.nextFsmState, 'S3_SEVERE_SAFEGUARD');
    } else if (out.gicGridWatchGate) {
      assert.equal(out.nextFsmState, 'S2_STORM_ACTIVE');
    } else if (out.hfRadioFadeGate || out.polarRadiationGate) {
      assert.equal(out.nextFsmState, 'S1_SOLAR_ELEVATED');
    } else {
      assert.equal(out.nextFsmState, 'S0_NOMINAL_WATCH');
    }
    if (out.gicGridWatchGate) activeCount += 1;
  }
  assert.equal(activeCount, 12);

  // Verify explicit severeFlag escalates to S3_SEVERE_SAFEGUARD when telemetry is observed
  const sev = evaluateCombinationalGates({
    rGe1: false,
    sGe1: false,
    gGe2: false,
    bzSouth: false,
    telemetryObserved: true,
    severeFlag: true,
  });
  assert.equal(sev.spacecraftSafeguardGate, true);
  assert.equal(sev.nextFsmState, 'S3_SEVERE_SAFEGUARD');
});

test('Team 13 formal verification: exhaustive 8-vector TMR majority voter & RTL file presence', () => {
  for (let mask = 0; mask < 8; mask++) {
    const a = (mask & 1 ? 1 : 0) as 0 | 1;
    const b = (mask & 2 ? 1 : 0) as 0 | 1;
    const c = (mask & 4 ? 1 : 0) as 0 | 1;
    const res = evaluateTmrVoter(a, b, c);
    const sum = a + b + c;
    assert.equal(res.votedOutput, sum >= 2 ? 1 : 0);
    assert.equal(res.seuFaultDetected, sum === 1 || sum === 2);
  }
  assert.equal(evaluateTmrVoter(1, 0, 1).faultedChannel, 'Channel B');
  assert.equal(evaluateTmrVoter(0, 1, 1).faultedChannel, 'Channel A');
  assert.equal(evaluateTmrVoter(1, 1, 0).faultedChannel, 'Channel C');
  assert.equal(evaluateTmrVoter(1, 1, 1).faultedChannel, 'None');

  const rtl = fs.readFileSync('hardware/space_weather_alert_fsm.v', 'utf8');
  assert.ok(rtl.includes('module tmr_majority_voter'));
  assert.ok(rtl.includes('module space_weather_alert_fsm'));
});
