type Point = { clientX: number; clientY: number };

// A short tap, diagonal scroll or drag starting in the content is not navigation.
export function edgeGesture(start: Point, end: Point, width: number) {
  const dx = end.clientX - start.clientX;
  if (Math.abs(dx) < 72 || Math.abs(dx) < 2 * Math.abs(end.clientY - start.clientY)) return 0;
  if (start.clientX <= 24 && dx > 0) return -1;
  if (start.clientX >= width - 24 && dx < 0) return 1;
  return 0;
}
