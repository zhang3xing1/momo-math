// Sparse, related gestures with quiet stretches in between. Sample only while
// standing still. Times are relative to arrival, independent of frame rate.
const rest = { girl: 0, pet: 0 };
const cues = [
  [2000, 0, 'dip'], [2250, 0, 'sniff'], [2625, 0, 'dip'], [2750, 0, 'sniff'],
  [3125, 0, 'dip'], [3375, 0, 0],
  [3625, 'glance', 'alert'], [4500, 'glance', 0], [4875, 0, 0],
  [10250, 'reach', 0], [10500, 'tug', 0], [10875, 'reach', 0], [11125, 0, 0],
  [17500, 'glance', 0], [17875, 'glance', 'alert'], [18625, 0, 'alert'], [19000, 0, 0],
].map(([start, girl, pet]) => ({ start, pose: girl || pet ? { girl, pet } : rest }));

export function idlePose(elapsedMs) {
  const beat = elapsedMs % 26000;
  return cues.findLast(cue => beat >= cue.start)?.pose ?? rest;
}
