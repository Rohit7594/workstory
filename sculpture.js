// Two currents wrap a trefoil. The skin, inner ribbon and loose particles
// share the same moving cross-sections, so they stay together as the knot flexes.
(() => {
  const canvas = document.querySelector('#knot');
  const context = canvas.getContext('2d', { alpha: false });
  const toggle = document.querySelector('#motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const { sin, cos, PI, random } = Math;
  const tau = 2 * PI;
  // Reduce the sample count with the render area on small screens.
  const detail = canvas.clientWidth < 480 ? .75 : 1;
  const size = 2 * Math.round(canvas.width * detail / 2);
  canvas.width = canvas.height = size;
  const density = new Float32Array(size * size);
  const half = size / 2;
  const surface = new Float32Array(half * half);
  const rows = new Float32Array(half * size);
  const frame = context.createImageData(size, size);
  const pixels = new Uint32Array(frame.data.buffer);
  const ink = new Uint32Array(4096);

  // Keep overlapping strands blue even at the densest crossings.
  for (let i = 0; i < ink.length; i++) {
    const shade = (rate, floor) => Math.round(floor + (255 - floor) * Math.exp(-rate * i / 256));
    ink[i] = 0xff000000 | shade(.29, 195) << 16 | shade(1.65, 54) << 8 | shade(3.4, 27);
  }

  // Closed strands have a continuous profile around each current.
  function current(count, samples, travel, roll, inner) {
    count = Math.round(count * detail);
    samples = Math.round(samples * detail);
    const fibres = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const phase = tau * i / count;
      fibres[i*3] = cos(phase);
      fibres[i*3+1] = sin(phase);
      fibres[i*3+2] = (.16 + 1.24 * cos(phase * 3) ** 10) * (1 + .31*cos(phase * 24));
    }
    return { fibres, samples, travel, roll, inner };
  }

  const skin = current(120, 1960, .046, .34, false);
  const core = current(52, 1500, -.073, -.56, true);

  // Sweep an ellipse around the knot. The extra half-turn in 'phase'
  // closes each fibre smoothly across the three half-twists of the loop.
  const section = {};
  let cx, sx, cz, sz;
  const centerX = size * .535, centerY = size * .513;
  const unit = size * .142;
  function crossSection(t, time, layer) {
    const wave = sin(3*t - .64*time);
    const swell = sin(2*t + .48*time);
    const bend = 1.5*t + .38*sin(2*t - .54*time) + .19*swell;
    const radius = 1.49 + .55*cos(3*t) + .1*wave;
    const height = .93*sin(3*t) + .115*swell;
    const twist = layer.inner ? bend + .7 + .63*cos(3*t + .73*time) : bend;
    const width = layer.inner ? .53 + .11*swell : .89 + .095*wave;
    const depth = layer.inner ? .2 : .37 + .06*swell;
    const phase = 1.5*t + layer.roll*time + .22*wave;
    const ca = cos(phase), sa = sin(phase);
    const taper = .76 + .23*cos(3*t);
    const a = width*cos(twist)*taper, b = depth*sin(twist)*taper;
    const c = width*sin(twist), d = -depth*cos(twist);

    section.radius = radius + (layer.inner ? .15*cos(t*4 + .96*time)*taper : 0);
    section.height = height + (layer.inner ? .23*sin(t*4 + .96*time) : 0);
    section.ra = a*ca + b*sa;
    section.rb = b*ca - a*sa;
    section.za = c*ca + d*sa;
    section.zb = d*ca - c*sa;
    section.light = (layer.inner ? .49 : .88) * (1 + .27*cos(4*t - 2*layer.roll*time));

    // Rotate the radial and vertical axes once for all points in this section.
    const x = cos(2*t), y = sin(2*t);
    section.rx = x*cz - y*cx*sz;
    section.ry = x*sz + y*cx*cz;
    section.rz = y*sx;
    section.hx = sx*sz;
    section.hy = -sx*cz;
  }

  function drawLayer(layer, time) {
    const { fibres, samples, travel } = layer;
    for (let i = 0; i < samples; i++) {
      crossSection(tau * i / samples + travel*time, time, layer);
      const { radius, height, ra, rb, za, zb, light, rx, ry, rz, hx, hy } = section;
      for (let j = 0; j < fibres.length; j += 3) {
        const a = fibres[j], b = fibres[j+1];
        const r = radius + a*ra + b*rb;
        const h = height + a*za + b*zb;
        const z = r*rz + h*cx;
        const scale = unit * (1 + z*.074);
        const u = (centerX + scale * (r*rx + h*hx)) * .5 - .25;
        const v = (centerY + scale * (r*ry + h*hy)) * .5 - .25;
        if (u < 1 || v < 1 || u >= half-2 || v >= half-2) continue;

        // Bilinear splatting preserves fine lines between pixel centres.
        const col = u | 0, row = v | 0;
        const index = row*half + col;
        const dx = u-col, dy = v-row;
        const weight = light * fibres[j+2] * (1 + z*1.18 + z*z*.4);
        surface[index] += weight * (1-dx) * (1-dy);
        surface[index+1] += weight * dx * (1-dy);
        surface[index+half] += weight * (1-dx) * dy;
        surface[index+half+1] += weight * dx * dy;
      }
    }
  }

  // Reconstruct the ribbon surface at full resolution with a separable
  // binomial kernel. Even and odd pixels reuse the same three neighbours.
  function smoothSurface() {
    for (let i = 1; i < surface.length - 1; i++) {
      const left = surface[i-1], mid = surface[i], right = surface[i+1];
      rows[i*2] = (5*left + 10*mid + right) / 16;
      rows[i*2+1] = (left + 10*mid + 5*right) / 16;
    }
    for (let y = 1; y < half-1; y++) {
      let j = 2*y*size;
      const end = (y+1)*size;
      for (let i = y*size; i < end; i++, j++) {
        const top = rows[i-size], mid = rows[i], bottom = rows[i+size];
        density[j] = (5*top + 10*mid + bottom) / 64;
        density[j+size] = (top + 10*mid + 5*bottom) / 64;
      }
    }
  }

  // Loose grains move along the same curves at individual speeds, periodically
  // lifting off the surface and settling back into the weave.
  const grains = Array.from({ length: 5600 * detail**2 }, (_, i) => ({
    layer: i % 4 ? skin : core,
    start: random()*tau,
    phase: random()*tau,
    speed: .6 + 1.95*random(),
    lift: .09 + .9*random()**1.7,
    radius: .91 * (.86 + 1.54*random()**5)
  }));

  function drawGrains(time) {
    const cursorX = (pointerX + .5) * size;
    const cursorY = (pointerY + .5) * size;
    for (const grain of grains) {
      const { start, phase, speed, lift, layer } = grain;
      const t = start + time*layer.travel*speed;
      crossSection(t, time, layer);
      const orbit = phase + time*.25*speed;
      const drift = lift * (.56 + .44*sin(time*.85 + phase));
      const a = cos(phase), b = sin(phase);
      const r = section.radius + a*section.ra + b*section.rb + drift*cos(orbit);
      const h = section.height + a*section.za + b*section.zb + drift*sin(orbit);
      const z = r*section.rz + h*cx;
      const scale = unit * (1 + z*.074);
      let u = centerX + scale * (r*section.rx + h*section.hx);
      let v = centerY + scale * (r*section.ry + h*section.hy);
      // Curl loose particles gently around the pointer, fading out at the edge.
      const dx = u - cursorX, dy = v - cursorY;
      const influence = Math.max(0, 1 - (dx*dx + dy*dy) / (.18*size)**2);
      const curl = hover * influence**2;
      u += (.3*dx - .7*dy)*curl;
      v += (.3*dy + .7*dx)*curl;
      const radius = grain.radius * (1 + .18*z);
      const weight = .8 + .34*z;
      for (let row = Math.ceil(v-radius); row <= v+radius; row++) {
        for (let col = Math.ceil(u-radius); col <= u+radius; col++) {
          if (col < 0 || col >= size || row < 0 || row >= size) continue;
          const falloff = 1 - ((u-col)**2 + (v-row)**2) / (radius*radius);
          if (falloff > 0) density[row*size+col] += weight * falloff;
        }
      }
    }
  }

  function draw(time) {
    const tilt = .19 + .17*sin(time*.34) - pointerY*.42;
    const angle = .79 + .16*sin(time*.29) + pointerX*.42;
    cx = cos(tilt);
    sx = sin(tilt);
    cz = cos(angle);
    sz = sin(angle);
    surface.fill(0);
    density.fill(0, 0, 2*size);
    density.fill(0, -2*size);
    drawLayer(skin, time);
    drawLayer(core, time);
    smoothSurface();
    drawGrains(time);
    for (let i = 0; i < pixels.length; i++) {
      pixels[i] = ink[Math.min(4095, density[i] * 256 | 0)];
    }
    context.putImageData(frame, 0, 0);
  }

  let paused = reduced.matches;
  let visible = false;
  let elapsed = 0, lastFrame = 0, request;
  let pointerX = 0, pointerY = 0, targetX = 0, targetY = 0;
  let hover = 0, targetHover = 0;
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    targetHover = 1;
    targetX = event.offsetX / canvas.clientWidth - .5;
    targetY = event.offsetY / canvas.clientHeight - .5;
  });
  canvas.addEventListener('pointerleave', () => { targetX = targetY = targetHover = 0; });

  function animate(time) {
    request = requestAnimationFrame(animate);
    const delta = Math.min(64, time - lastFrame);
    if (delta < 14) return;
    lastFrame = time;
    elapsed += delta / 1000;
    const ease = 1 - Math.exp(-delta / 280);
    pointerX += (targetX - pointerX) * ease;
    pointerY += (targetY - pointerY) * ease;
    hover += (targetHover - hover) * ease;
    draw(elapsed);
  }

  function updateMotion() {
    cancelAnimationFrame(request);
    if (visible && !paused && !document.hidden) {
      lastFrame = performance.now();
      request = requestAnimationFrame(animate);
    }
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
  draw(0);
})();
