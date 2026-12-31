// The recognizer sees only ink. No prompt, expected answers, grid lines or
// colour scheme are used in finding lines or decoding the model's output.
export function writingLines(drawing) {
  const strokes = drawing.strokes.map((stroke) => {
    let top = Infinity,
      bottom = -Infinity,
      left = Infinity,
      right = -Infinity;
    const points = stroke.map(({ x, y }) => {
      x *= drawing.width;
      y *= drawing.height;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
      return { x, y };
    });
    return {
      points,
      top,
      bottom,
      left,
      right,
      height: bottom - top,
      center: (top + bottom) / 2,
    };
  });
  if (!strokes.length) return [];
  // Group body strokes first, then attach shorter marks (dots, crossbars,
  // kana voicing marks) to the closest line, even when added much later.
  const ordered = [...strokes].sort((a, b) => b.height - a.height);
  const typical = ordered[Math.floor(ordered.length * 0.22)].height;
  if (!typical && !ordered[0].height) return [];
  const lines = [];
  const add = (line, s) => {
    line.top = Math.min(line.top, s.top);
    line.bottom = Math.max(line.bottom, s.bottom);
    line.strokes.push(s);
  };
  for (const stroke of ordered) {
    const closest = lines.reduce((best, line) => {
      const distance = Math.abs(stroke.center - (line.top + line.bottom) / 2);
      return !best || distance < best.distance ? { line, distance } : best;
    }, null);
    const height =
      closest && Math.max(typical, closest.line.bottom - closest.line.top);
    if (
      closest &&
      closest.distance <= height * (stroke.height < height * 0.45 ? 1.0 : 0.6)
    )
      add(closest.line, stroke);
    else
      lines.push({ top: stroke.top, bottom: stroke.bottom, strokes: [stroke] });
  }
  return lines
    .sort((a, b) => a.top - b.top)
    .map((line) => {
      const left = Math.min(...line.strokes.map((s) => s.left));
      const right = Math.max(...line.strokes.map((s) => s.right));
      return {
        ...line,
        left,
        width: right - left,
        height: line.bottom - line.top,
      };
    });
}

// Render pressure-independent antialiased strokes in the model's normalized
// 3 x 48 x width input. This also works in workers without OffscreenCanvas.
export function rasterizeLine(line, variant) {
  const height = 48;
  // The fallback view straightens right-leaning pen strokes. Leave room
  // on both sides for the shear, including the first and last letters.
  const [body, aspect, radius, shear] = [
    [34, 1, 1.48, 0],
    [39, 0.92, 1.08, 0],
    [36, 0.86, 1.3, 0.14],
    [39, 0.87, 1.13, 0.31],
  ][variant];
  const scale = Math.min(body / line.height, 1140 / line.width);
  const sx = scale * aspect;
  const drawn = Math.ceil((line.width * sx + 12 + shear * body) / 8) * 8;
  const width = Math.max(variant ? 160 : 320, drawn);
  const size = height * width;
  const data = new Float32Array(size * 3);
  for (let y = 0; y < height; y++) data.fill(1, y * width, y * width + drawn);
  for (const stroke of line.strokes) {
    let ax, ay;
    for (const point of stroke.points) {
      const x =
        (point.x - line.left) * sx + 6 + shear * (point.y - line.top) * scale;
      const y =
        (point.y - line.top) * scale + (height - line.height * scale) / 2;
      ax ??= x;
      ay ??= y;
      const dx = x - ax,
        dy = y - ay,
        norm = dx * dx + dy * dy;
      const x0 = Math.floor(Math.min(x, ax) - 2),
        x1 = Math.ceil(Math.max(x, ax) + 2);
      const y0 = Math.floor(Math.min(y, ay) - 2),
        y1 = Math.ceil(Math.max(y, ay) + 2);
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const u = i - ax,
            v = j - ay;
          const t = norm
            ? Math.min(1, Math.max(0, (u * dx + v * dy) / norm))
            : 0;
          const distance = Math.sqrt((u - dx * t) ** 2 + (v - dy * t) ** 2);
          const k = j * width + i;
          data[k] = Math.min(data[k], Math.max(-1, 2 * (distance - radius)));
        }
      ax = x;
      ay = y;
    }
  }
  data.copyWithin(size, 0, size);
  data.copyWithin(size * 2, 0, size);
  return { data, width };
}

// CTC blank = 0. Keep significant spaces in the dictionary and collapse
// repeated frames, without collapsing real double letters separated by blanks.
export function decodeLine(data, dictionary, scores = false) {
  const n = dictionary.length;
  let prev = 0,
    text = "";
  const probabilities = [];
  for (let offset = 0; offset < data.length; offset += n) {
    let best = 0;
    for (let i = 1; i < n; i++)
      if (data[offset + i] > data[offset + best]) best = i;
    if (best !== 0) {
      const confidence = data[offset + best];
      if (best !== prev) {
        text += dictionary[best];
        probabilities.push(confidence);
      } else {
        const last = probabilities.length - 1;
        probabilities[last] = Math.max(confidence, probabilities[last]);
      }
    }
    prev = best;
  }
  return {
    text: text.trim(),
    ...(scores && probabilities.length === text.length
      ? {
          confidence: probabilities.slice(
            text.length - text.trimStart().length,
            text.trimEnd().length,
          ),
        }
      : {}),
    mean:
      probabilities.reduce((a, b) => a + b, 0) / (probabilities.length || 1),
    min: Math.min(...probabilities, 1),
  };
}

// On a difficult line, retry shorter groups at their own scale. Use only
// gaps which no stroke crosses. Keep short words with their neighbours.
export function englishRuns(line, depth = 0) {
  if (depth === 2 || line.width < line.height * 6) return [line];
  const strokes = [...line.strokes].sort((a, b) => a.left - b.left);
  let right = line.left,
    best = 0,
    cut = 0;
  for (const [i, s] of strokes.entries()) {
    const gap = s.left - right;
    const span = Math.min(right - line.left, line.left + line.width - s.left);
    if (gap > line.height * 0.32 && span > line.height * 2.4) {
      const score = gap * Math.sqrt(span);
      if (score > best) {
        best = score;
        cut = i;
      }
    }
    right = Math.max(right, s.right);
  }
  if (!cut) return [line];
  const runs = [strokes.slice(0, cut), strokes.slice(cut)].map((part) => {
    const left = part[0].left;
    const top = Math.min(...part.map((s) => s.top));
    const bottom = Math.max(...part.map((s) => s.bottom));
    const width = Math.max(...part.map((s) => s.right)) - left;
    return { left, top, bottom, width, height: bottom - top, strokes: part };
  });
  if (runs.some((r) => r.height < line.height * 0.3)) return [line];
  return runs.flatMap((r) => englishRuns(r, depth + 1));
}
