export type PathPoint = [x: number, y: number];

/** A line through the points with every corner rounded, like a metro map. */
export function metroPath(points: PathPoint[], radius = 26) {
  const toward = ([x, y]: PathPoint, [toX, toY]: PathPoint) => {
    const length = Math.hypot(toX - x, toY - y);
    const step = Math.min(radius, length / 2) / (length || 1);
    return `${Math.round(x + (toX - x) * step)} ${Math.round(y + (toY - y) * step)}`;
  };
  const corners = points.slice(1, -1).map((corner, i) => `L${toward(corner, points[i])}Q${corner.join(' ')} ${toward(corner, points[i + 2])}`);
  return `M${points[0].join(' ')}${corners.join('')}L${points[points.length - 1].join(' ')}`;
}
