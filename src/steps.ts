// Pedometer: gravity removal + smoothing + adaptive peak detection + walking-rhythm check.
export function createStepDetector(onSteps: (n: number) => void) {
  let gravity = 0, smooth = 0, level = 1.2, prevT = 0, lastPeak = 0, above = false, peak = 0, streak = 0;
  return (x: number, y: number, z: number, t: number) => {
    const mag = Math.hypot(x, y, z);
    if (!prevT) { prevT = t; gravity = mag; return; }
    const dt = Math.min((t - prevT) / 1000, 0.2); prevT = t;
    gravity += (mag - gravity) * (dt / (0.8 + dt));          // slow low-pass = gravity
    smooth += (mag - gravity - smooth) * (dt / (0.04 + dt)); // remove sensor noise
    if (t - lastPeak > 1000) level += (1.2 - level) * dt;    // forget old jolts
    const threshold = Math.min(2, Math.max(0.8, level * 0.4)); // m/s², capped so it can never lock out walking
    if (smooth > threshold) { above = true; peak = Math.max(peak, smooth); return; }
    if (!above || smooth > 0) return;                        // wait for the down-swing
    above = false;
    const height = peak; peak = 0;
    const gap = t - lastPeak;
    if (gap < 260 || height > 25) return;                    // too fast, or a hard knock
    lastPeak = t;
    level = level * 0.8 + Math.min(height, 6) * 0.2;
    if (gap > 2500) { streak = 1; return; }
    streak += 1;
    if (streak === 4) onSteps(4);                            // ignore random shakes
    else if (streak > 4) onSteps(1);
  };
}
