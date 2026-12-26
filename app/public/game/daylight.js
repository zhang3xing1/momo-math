// Use local light as a tint only. A late session still needs readable landmarks.
export function daylight(hour) {
  if (hour < 6 || hour >= 19) {
    return { night: true, sky: '#394879', sun: 0xbacfff, fill: 0xdedfff, lamp: 0xffc055 };
  }
  if (hour < 9) return { sky: '#ffc69c', sun: 0xffe1c6, fill: 0xfff5e9, lamp: 0xffdd85 };
  if (hour >= 16) return { sky: '#ed9167', sun: 0xffdab4, fill: 0xfff9f2, lamp: 0xffce66 };
  return { sky: '#9bdbf0', sun: 0xffffff, fill: 0xffffff, lamp: 0xffe5af };
}
