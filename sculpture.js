// A trefoil with a twisting elliptical cross-section, rendered as a cloud of points.
(() => {
  const canvas = document.querySelector('#knot');
  const context = canvas.getContext('2d', { alpha: false });
  const toggle = document.querySelector('#motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const { sin, cos, PI, random } = Math;
  const size = canvas.width;
  const strands = 132;
  const samples = 1480;
  const points = new Float32Array(strands * samples * 4);
  const density = new Float32Array(size * size);
  const frame = context.createImageData(size, size);
  const pixels = new Uint32Array(frame.data.buffer);
  const ink = new Uint32Array(4096);

  // Convert overlapping points into progressively deeper shades of blue.
  for (let i = 0; i < ink.length; i++) {
    const shade = rate => Math.round(255 * Math.exp(-rate * i / 256));
    ink[i] = 0xff000000 | shade(.087) << 16 | shade(1.55) << 8 | shade(2.9);
  }

  let offset = 0;
  for (let i = 0; i < samples; i++) {
    const t = 2 * PI * i / samples;
    const twist = 1.5 * t;
    for (let j = 0; j < strands; j++) {
      const phase = 2 * PI * j / strands + twist;
      const a = .9 * cos(phase);
      const b = .28 * sin(phase);
      const radius = 1.34 + .67 * cos(3 * t) + a * cos(twist) + b * sin(twist);
      const spread = .002 + .73 * random() ** 18;
      const noise = () => spread * (random() + random() + random() - 1.5);
      const z = .91 * sin(3 * t) + a * sin(twist) - b * cos(twist) + noise();
      points[offset++] = radius * cos(2 * t) + noise();
      points[offset++] = radius * sin(2 * t) + noise();
      points[offset++] = z;
      points[offset++] = 1.65 * Math.exp(z) * (.45 + .5 * cos(5 * phase + twist) ** 2) * (.5 + random());
    }
  }

  function draw(tilt, angle) {
    density.fill(0);
    const cx = cos(tilt), sx = sin(tilt);
    const cz = cos(angle), sz = sin(angle);
    for (let i = 0; i < points.length; i += 4) {
      const x = points[i];
      const y = points[i+1] * cx - points[i+2] * sx;
      const z = points[i+1] * sx + points[i+2] * cx;
      const scale = size * .148 * (1 + z * .074);
      const u = size * .538 + scale * (x * cz - y * sz);
      const v = size * .514 + scale * (x * sz + y * cz);
      if (u < 0 || v < 0 || u >= size - 1 || v >= size - 1) continue;

      // Distribute each sample across four pixels for smooth subpixel motion.
      const col = u | 0, row = v | 0;
      const index = row * size + col;
      const dx = u - col, dy = v - row;
      const weight = points[i+3];
      density[index] += weight * (1-dx) * (1-dy);
      density[index+1] += weight * dx * (1-dy);
      density[index+size] += weight * (1-dx) * dy;
      density[index+size+1] += weight * dx * dy;
    }
    for (let i = 0; i < pixels.length; i++) {
      pixels[i] = ink[Math.min(4095, density[i] * 256 | 0)];
    }
    context.putImageData(frame, 0, 0);
  }

  let paused = reduced.matches;
  let visible = false;
  let elapsed = 0, lastFrame = 0, request;
  let x = 0, y = 0, targetX = 0, targetY = 0;
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    targetX = event.offsetX / canvas.clientWidth - .5;
    targetY = event.offsetY / canvas.clientHeight - .5;
  });
  canvas.addEventListener('pointerleave', () => { targetX = targetY = 0; });

  function animate(time) {
    request = requestAnimationFrame(animate);
    if (time - lastFrame < 1000 / 25) return;
    elapsed += Math.min(80, time - lastFrame) / 1000;
    lastFrame = time;
    x += (targetX - x) * .09;
    y += (targetY - y) * .09;
    draw(.14 + .16 * sin(elapsed * .43) - y * .55, .7 + .21 * sin(elapsed * .32) + x * .55);
  }

  function updateMotion() {
    cancelAnimationFrame(request);
    if (visible && !paused && !document.hidden) request = requestAnimationFrame(animate);
    toggle.classList.toggle('paused', paused);
    toggle.title = paused ? 'Play animation' : 'Pause animation';
    toggle.setAttribute('aria-label', toggle.title);
  }

  toggle.addEventListener('click', () => { paused = !paused; updateMotion(); });
  reduced.addEventListener('change', () => { paused = reduced.matches; updateMotion(); });
  document.addEventListener('visibilitychange', updateMotion);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateMotion();
  }).observe(canvas);
  draw(.14, .7);
})();

