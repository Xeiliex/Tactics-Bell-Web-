// Build a closed OpenSCAD solid under the same sampled slope used in the game.
export function ridgeTile(row, col, x, y, isRidge, heightAt) {
  const resolution = 6;
  const stride = resolution + 1;
  const points = [];
  const faces = [];
  for (let r = 0; r <= resolution; r++) {
    for (let c = 0; c <= resolution; c++) {
      const dr = r / resolution - 0.5;
      const dc = c / resolution - 0.5;
      points.push([50 * dc, -50 * dr, 5 + 50 * heightAt(row + dr, col + dc, isRidge)]);
      if (r < resolution && c < resolution) {
        const i = r * stride + c;
        faces.push([i, i + 1, i + stride], [i + 1, i + stride + 1, i + stride]);
      }
    }
  }
  const boundary = [];
  for (let i = 0; i < resolution; i++) boundary.push(i);
  for (let i = 0; i < resolution; i++) boundary.push(i * stride + resolution);
  for (let i = resolution; i > 0; i--) boundary.push(resolution * stride + i);
  for (let i = resolution; i > 0; i--) boundary.push(i * stride);
  const bottom = points.length;
  for (const index of boundary) points.push([points[index][0], points[index][1], 0]);
  boundary.forEach((index, i) => {
    const next = (i + 1) % boundary.length;
    faces.push([index, bottom + i, bottom + next, boundary[next]]);
  });
  faces.push(boundary.map((_, i) => bottom + i).reverse());
  return `color("SlateGray") translate([${x},${y},0]) polyhedron(points=${JSON.stringify(points)}, faces=${JSON.stringify(faces)});`;
}
