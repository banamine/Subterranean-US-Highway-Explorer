// Data files are fetched at startup. Serve the folder over http(s); file:// blocks fetch().
import { CurtainVideoPlayer } from './video-player.js';

async function loadJSON(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error('Could not load ' + path + ' (' + r.status + ')');
  return r.json();
}

    // =========================================================================
    // 1. PROJECTION & GEOMETRY HELPERS
    // =========================================================================
    function project(lon, lat) {
      return [
        +( (lon + 125) * 17.26 ).toFixed(1),
        +( (49 - lat) * 21.9 ).toFixed(1)
      ];
    }

    // B2: leader line from the hub dot to an offset label (only when the offset is non-default)
    function hubLeader(h) {
      if (h.labelDx === 0 && h.labelDy === -9) return '';
      return `<line class="hub-leader" x1="${h.x}" y1="${h.y}" x2="${h.x + h.labelDx}" y2="${h.y + h.labelDy + 2}" stroke="#cbd5e1" stroke-opacity="0.6" stroke-width="0.8" />`;
    }

    // Catmull-Rom spline to SVG cubic Bezier path
    function catmullRomPath(points, tension = 0.5) {
      if (points.length < 2) return '';
      let d = `M ${points[0][0]} ${points[0][1]}`;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i === 0 ? i : i - 1];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
        const cp1x = +(p1[0] + (p2[0] - p0[0]) / 6 * tension).toFixed(1);
        const cp1y = +(p1[1] + (p2[1] - p0[1]) / 6 * tension).toFixed(1);
        const cp2x = +(p2[0] - (p3[0] - p1[0]) / 6 * tension).toFixed(1);
        const cp2y = +(p2[1] - (p3[1] - p1[1]) / 6 * tension).toFixed(1);
        d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2[0]} ${p2[1]}`;
      }
      return d;
    }

    function linearPath(points) {
      return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');
    }

    // =========================================================================
    // 2. DATA: US OUTLINE, GREAT LAKES, STATE LINES, CORRIDORS, HUBS, STRATA
    // =========================================================================
    const US_COAST_LONLAT = [
      [-124.7,48.3],[-123.5,48.4],[-122.7,48.0],[-124.6,46.2],[-124.5,42.8],
      [-124.2,40.4],[-122.5,37.8],[-121.8,36.2],[-120.6,34.5],[-118.4,33.8],
      [-117.1,32.5],[-114.7,32.7],[-111.0,31.3],[-108.2,31.3],[-106.5,31.8],
      [-104.5,29.5],[-102.0,29.8],[-99.2,27.0],[-97.1,25.9],[-97.4,27.8],
      [-95.0,29.3],[-93.8,29.7],[-91.3,29.2],[-89.2,29.0],[-89.0,30.2],
      [-86.5,30.4],[-84.0,30.0],[-82.7,28.8],[-81.8,26.0],[-80.1,25.2],
      [-80.0,27.0],[-80.6,28.5],[-81.4,30.7],[-79.9,32.8],[-77.9,34.0],
      [-75.5,35.2],[-76.0,36.9],[-75.1,38.8],[-74.0,40.5],[-72.0,41.0],
      [-70.0,41.7],[-70.8,42.6],[-69.0,44.0],[-67.0,44.8],[-67.8,47.2],
      [-69.2,47.4],[-71.5,45.0],[-74.8,45.0],[-76.3,44.1],[-79.0,43.2],
      [-82.4,42.9],[-82.8,45.8],[-84.7,46.5],[-88.0,47.4],[-90.2,46.9],
      [-92.1,46.8],[-95.1,49.0],[-104.0,49.0],[-117.0,49.0],[-124.7,48.3]
    ];

    const US_OUTLINE_GEO = catmullRomPath(US_COAST_LONLAT.map(([lo, la]) => project(lo, la)), 0.35) + ' Z';
    const US_OUTLINE_SCHEM = linearPath(US_COAST_LONLAT.map(([lo, la]) => project(lo, la))) + ' Z';

    const GREAT_LAKES_PATHS = [
      [[-92.1,46.8],[-89.5,47.6],[-86.5,47.5],[-84.5,46.5],[-86.8,46.4],[-90.2,46.9]], // Superior
      [[-87.8,45.0],[-86.2,45.8],[-85.9,44.0],[-86.4,42.1],[-87.6,41.9],[-87.9,43.4]], // Michigan
      [[-84.5,46.1],[-82.4,45.6],[-81.8,44.2],[-82.4,43.0],[-83.9,43.6],[-83.5,44.9]], // Huron
      [[-83.4,41.7],[-81.6,41.5],[-78.9,42.9],[-79.9,42.6],[-82.8,42.0]],             // Erie
      [[-79.8,43.3],[-76.2,43.9],[-76.2,43.3],[-78.9,43.3]]                           // Ontario
    ].map(poly => linearPath(poly.map(([lo, la]) => project(lo, la))) + ' Z');

    // Faint state divider lines
    const STATE_GRID_PATHS = [
      [[-120,42],[-111,42],[-104,41],[-95,40.5],[-91,40.5]],
      [[-114,37],[-103,37],[-94.6,37],[-89.2,36.5],[-75.5,36.5]],
      [[-114,33],[-103,32],[-94,33],[-85,35],[-76,35]],
      [[-104,49],[-104,41],[-102,41],[-102,37],[-103,32]],
      [[-96,49],[-96,43],[-94.6,37],[-94,33]],
      [[-87.5,42],[-87.5,35],[-85,35],[-85,31]],
      [[-80.5,42],[-80.5,39.7],[-75,39.7]]
    ].map(line => linearPath(line.map(([lo, la]) => project(lo, la))));

        const CORRIDORS_DATA = (await loadJSON('data/corridors.json')).map(c => {
      const projected = c.pts.map(([lo, la]) => project(lo, la));
      return {
        id: c.id,
        geoD: catmullRomPath(projected, 0.7),
        schemD: linearPath(projected)
      };
    });

    // B4: illustrative per-hub capacity (not sourced). Unlisted hubs get the default.
    const HUB_CAPACITY = {
      LAX: '420–480k/day', NYC: '440–500k/day', CHI: '380–420k/day', ATL: '360–400k/day',
      DFW: '370–410k/day', MIA: '280–320k/day', HOU: '300–340k/day', DEN: '300–340k/day'
    };
    // B2: [dx, dy] label offsets from the dot for the crowded northeast cluster
    const HUB_LABEL_OFFSET = { NYC: [16, -2], PHL: [16, 14], DCA: [-20, 4], BOS: [14, -14] };

        const HUBS = (await loadJSON('data/hubs.json')).map(h => {
      const [x, y] = project(h.lon, h.lat);
      const off = HUB_LABEL_OFFSET[h.code] || [0, -9];
      return { ...h, x, y, labelDx: off[0], labelDy: off[1], capacity: HUB_CAPACITY[h.code] || '280–340k/day' };
    });

    const LAYERS = [
      { index: 0, code: 'L0', title: 'Surface Interstate', subtitle: '1x width (≈120–136 ft ROW, 8 lanes)', depthFt: 0, color: '#10b981', glow: 'glow-emerald', bg: 'layer-0-bg' },
      { index: 1, code: 'L1', title: 'Utility & Access Gallery', subtitle: '16 ft dia · fiber/vent/egress', depthFt: -50, color: '#94a3b8', glow: '', bg: 'layer-1-bg' },
      { index: 2, code: 'L2', title: 'Twin Mega-Bore Express', subtitle: '2 × 56 ft dia · 2 decks × 2 lanes', depthFt: -150, color: '#f59e0b', glow: 'glow-amber', bg: 'layer-2-bg' },
      { index: 3, code: 'L3', title: 'Deep Freight Tube', subtitle: '32 ft dia AGV/platooning electric', depthFt: -300, color: '#22d3ee', glow: 'glow-cyan', bg: 'layer-3-bg' }
    ];

    // =========================================================================
    // 3. STATE & REDUCED MOTION
    // =========================================================================
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let state = {
      depth: 0,
      exploded: false,
      mode: 'geographic', // 'geographic' | 'schematic'
      selectedHubId: null,
      highlightedCorridor: null
    };

    let wheelLocked = false;
    let canvasVisible = true;
    let canvasRect = { w: 320, h: 330 };
    let rafId = null;

    // =========================================================================
    // 4. BUILD UI & SVG LAYERS (ONCE — NO REBUILD ON HUB SELECT)
    // =========================================================================
    function buildLayerButtons() {
      const container = document.getElementById('layerButtons');
      container.innerHTML = LAYERS.map(l => `
        <button id="layer-btn-${l.index}" data-layer="${l.index}" class="flex-shrink-0 text-left px-2.5 py-2 rounded-lg border transition-colors bg-slate-900/60 border-slate-700/60 hover:border-slate-500">
          <div class="flex items-center gap-2">
            <span class="px-1.5 py-0.5 rounded font-mono-tech text-[10px] font-bold border" style="color:${l.color}; border-color:${l.color}66; background:${l.color}1a;">${l.code}</span>
            <div class="min-w-0">
              <div class="text-xs font-semibold text-slate-100 whitespace-nowrap">${l.title}</div>
              <div class="text-[9px] font-mono-tech text-slate-400 whitespace-nowrap">${l.depthFt === 0 ? '0 ft' : '−' + Math.abs(l.depthFt) + ' ft'} · ${l.subtitle}</div>
            </div>
          </div>
        </button>
      `).join('');

      container.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', () => setDepth(Number(btn.dataset.layer)));
      });
    }

    function buildCorridorChips() {
      const container = document.getElementById('corridorChips');
      container.innerHTML = CORRIDORS_DATA.map(c => `
        <button data-corridor="${c.id}" class="hud-btn" style="padding:0.25rem 0.5rem; font-size:0.65rem;">${c.id}</button>
      `).join('');

      container.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.corridor;
          toggleCorridorFilter(state.highlightedCorridor === cid ? null : cid);
        });
      });

      document.getElementById('clearCorridorBtn').addEventListener('click', () => toggleCorridorFilter(null));
    }

    function buildMapStack() {
      const stack = document.getElementById('mapStack');
      stack.innerHTML = LAYERS.map(layer => {
        const strokeW = layer.index === 0 ? 2.6 : layer.index === 1 ? 4 : layer.index === 2 ? 7.5 : 8.5;
        const flowClass = layer.index === 3 ? 'flow-line-fast' : 'flow-line';

        const corridorsSvg = CORRIDORS_DATA.map(c => `
          <g class="corridor-group" data-corridor-id="${c.id}">
            <path d="${c.geoD}" class="geo-only ${layer.glow}" fill="none" stroke="${layer.color}" stroke-opacity="${layer.index === 1 ? 0.55 : 0.88}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" />
            <path d="${c.schemD}" class="schem-only ${layer.glow}" fill="none" stroke="${layer.color}" stroke-opacity="${layer.index === 1 ? 0.55 : 0.88}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" />
            ${layer.index !== 1 ? `
              <path d="${c.geoD}" class="geo-only ${flowClass}" fill="none" stroke="#f8fafc" stroke-opacity="0.72" stroke-width="${layer.index === 0 ? 1 : 1.5}" stroke-linecap="round" />
              <path d="${c.schemD}" class="schem-only ${flowClass}" fill="none" stroke="#f8fafc" stroke-opacity="0.72" stroke-width="${layer.index === 0 ? 1 : 1.5}" stroke-linecap="round" />
            ` : ''}
          </g>
        `).join('');

        const hubsSvg = HUBS.map(h => `
          <g
            class="hub-marker"
            data-hub-id="${h.id}"
            role="button"
            tabindex="${layer.index === 0 ? '0' : '-1'}"
            aria-label="Inspect ${h.name}, ${h.st}"
          >
            <circle class="hub-focus-ring" cx="${h.x}" cy="${h.y}" r="14" fill="none" stroke="#22d3ee" stroke-width="2" stroke-dasharray="3 2" opacity="0" />
            <circle class="hub-ring" cx="${h.x}" cy="${h.y}" r="10" fill="${layer.color}" />
            
            <circle class="hub-dot" cx="${h.x}" cy="${h.y}" r="5.2" fill="#050810" stroke="${layer.color}" stroke-width="2" />
            ${hubLeader(h)}<text class="hub-label" x="${h.x + h.labelDx}" y="${h.y + h.labelDy}" text-anchor="middle" fill="#cbd5e1" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="500">${h.code}</text>
          </g>
        `).join('');

        const lakesSvg = GREAT_LAKES_PATHS.map(d => `<path d="${d}" fill="rgba(34,211,238,0.12)" stroke="${layer.color}" stroke-opacity="0.25" stroke-width="1"/>`).join('');
        const statesSvg = STATE_GRID_PATHS.map(d => `<path d="${d}" fill="none" stroke="${layer.color}" stroke-opacity="0.14" stroke-width="1" stroke-dasharray="4 4"/>`).join('');

        return `
          <div id="stratum-layer-${layer.index}" class="stratum-layer ${layer.bg}">
            <svg viewBox="0 0 1000 610" class="w-full h-full" preserveAspectRatio="xMidYMid meet" role="group" aria-labelledby="layer-title-${layer.index} layer-desc-${layer.index}">
              <title id="layer-title-${layer.index}">Layer ${layer.index}: ${layer.title} at ${layer.depthFt === 0 ? '0' : '−' + Math.abs(layer.depthFt)} ft below local grade.</title>
              <desc id="layer-desc-${layer.index}">Shows ${CORRIDORS_DATA.length} highway corridors and ${HUBS.length} city hubs.</desc>
              <defs>
                <pattern id="cad-${layer.index}" width="50" height="50" patternUnits="userSpaceOnUse">
                  <path d="M 50 0 L 0 0 0 50" fill="none" stroke="${layer.color}" stroke-opacity="0.06" stroke-width="1"/>
                </pattern>
              </defs>
              <rect width="1000" height="610" fill="url(#cad-${layer.index})" />

              <!-- US Outline -->
              <path d="${US_OUTLINE_GEO}" class="geo-only" fill="rgba(2,6,23,0.45)" stroke="${layer.color}" stroke-opacity="0.38" stroke-width="1.8" />
              <path d="${US_OUTLINE_SCHEM}" class="schem-only" fill="rgba(2,6,23,0.45)" stroke="${layer.color}" stroke-opacity="0.38" stroke-width="1.8" />

              <!-- Great Lakes & Faint State Lines -->
              <g class="geo-only">${lakesSvg}${statesSvg}</g>

              <!-- Alaska & Hawaii Insets (Geographic mode) -->
              <g class="geo-only" opacity="0.65">
                <rect x="24" y="458" width="136" height="122" rx="8" fill="rgba(2,6,23,0.65)" stroke="${layer.color}" stroke-opacity="0.3" stroke-width="1" />
                <path d="M 48 532 L 70 492 L 106 496 L 122 518 L 146 560 L 136 568 L 108 536 L 78 548 L 48 532 Z" fill="rgba(15,23,42,0.75)" stroke="${layer.color}" stroke-opacity="0.45" stroke-width="1.2"/>
                <text x="34" y="476" fill="${layer.color}" font-family="JetBrains Mono, monospace" font-size="10">AK</text>

                <rect x="172" y="512" width="100" height="68" rx="8" fill="rgba(2,6,23,0.65)" stroke="${layer.color}" stroke-opacity="0.3" stroke-width="1" />
                <circle cx="192" cy="534" r="3" fill="${layer.color}" opacity="0.7" />
                <circle cx="212" cy="542" r="4" fill="${layer.color}" opacity="0.7" />
                <circle cx="232" cy="550" r="3.5" fill="${layer.color}" opacity="0.7" />
                <circle cx="250" cy="560" r="6" fill="${layer.color}" opacity="0.7" />
                <text x="182" y="528" fill="${layer.color}" font-family="JetBrains Mono, monospace" font-size="10">HI</text>
              </g>

              <!-- Layer Stamp -->
              <text x="26" y="34" fill="${layer.color}" fill-opacity="0.85" font-family="JetBrains Mono, monospace" font-size="14" font-weight="700">
                ${layer.code} // ${layer.title.toUpperCase()} (${layer.depthFt === 0 ? '0 ft' : '−' + Math.abs(layer.depthFt) + ' ft'} below grade)
              </text>

              <!-- Corridors -->
              ${corridorsSvg}

              <!-- Infrastructure points (hidden until toggled on; hidden when exploded) -->
              ${infraSvgFor(layer)}
              ${realSitesSvgFor(layer)}
              ${videoPinsSvgFor()}

              <!-- Hub Markers -->
              ${hubsSvg}
            </svg>
          </div>
        `;
      }).join('');

      // B1: one shaft overlay for all four strata; sits in the stack's 3D context
      stack.insertAdjacentHTML('beforeend', `
        <svg id="shaftOverlay" viewBox="0 0 1000 610" preserveAspectRatio="xMidYMid meet" aria-hidden="true"
             style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;transform:translateZ(2px);">
          <defs>
            <linearGradient id="shaftGrad" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="610">
              <stop offset="0" stop-color="#ffffff" stop-opacity="0" />
              <stop offset="0.5" stop-color="#ffffff" stop-opacity="0.9" />
              <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
            </linearGradient>
          </defs>
          <line id="shaftLine" x1="0" y1="0" x2="0" y2="0" stroke="url(#shaftGrad)" stroke-width="1.6" stroke-dasharray="4 3" visibility="hidden" />
        </svg>`);

      // Attach listeners ONCE (never rebuilt on select)
      stack.querySelectorAll('.hub-marker').forEach(el => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          selectHub(el.dataset.hubId, true);
        });
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectHub(el.dataset.hubId, true);
          }
        });
      });

      updateStackTransforms();
    }

    // =========================================================================
    // 5. 3D STACK MATH & STATE UPDATES (ZERO SVG REBUILD)
    // =========================================================================
    function depthToFeet(d) {
      const pts = [0, -50, -150, -300];
      const idx = Math.floor(d);
      if (idx >= 3) return pts[3];
      const frac = d - idx;
      return Math.round(pts[idx] + (pts[idx + 1] - pts[idx]) * frac);
    }

    function formatFeet(ft) {
      if (ft === 0) return '0 ft';
      return ft < 0 ? `−${Math.abs(ft).toLocaleString()} ft` : `+${ft.toLocaleString()} ft`;
    }

    function updateStackTransforms() {
      const stack = document.getElementById('mapStack');
      const isNarrow = window.innerWidth < 900;
      const effectiveExploded = state.exploded && !isNarrow;

      if (effectiveExploded) {
        stack.style.transform = 'rotateX(20deg) rotateZ(-3deg) scale(0.97)';
      } else {
        stack.style.transform = 'rotateX(0deg) rotateZ(0deg) scale(1)';
      }

      const activeIdx = Math.round(state.depth);

      LAYERS.forEach(layer => {
        const el = document.getElementById(`stratum-layer-${layer.index}`);
        const offset = layer.index - state.depth;
        const absOff = Math.abs(offset);

        const translateZ = -offset * (effectiveExploded ? 125 : 40);
        const translateY = offset * (effectiveExploded ? 26 : 0);
        const scale = Math.max(0.86, 1 - absOff * 0.04);

        let opacity = 1;
        if (offset < -0.5) {
          opacity = Math.max(0.06, 0.25 - Math.abs(offset) * 0.14);
        } else if (offset > 0.2) {
          opacity = Math.max(0.28, 0.9 - offset * 0.24);
        }

        el.style.transform = `translate3d(0, ${translateY}px, ${translateZ}px) scale(${scale})`;
        el.style.opacity = opacity;
        el.style.zIndex = 10 - Math.round(absOff * 2);
        el.classList.toggle('active-layer', layer.index === activeIdx);

        // Keep only active layer hubs in tab order so Tab visits each of 16 hubs cleanly once
        el.querySelectorAll('.hub-marker').forEach(node => {
          node.setAttribute('tabindex', layer.index === activeIdx ? '0' : '-1');
        });
      });

      const ft = depthToFeet(state.depth);
      const ftText = formatFeet(ft);
      document.getElementById('depthReadout').textContent = ftText;
      document.getElementById('depthSlider').value = state.depth;
      document.getElementById('liveRegion').textContent = `Layer ${activeIdx}: ${LAYERS[activeIdx].title}, ${ftText} below local grade.`;

      LAYERS.forEach(l => {
        const btn = document.getElementById(`layer-btn-${l.index}`);
        if (l.index === activeIdx) {
          btn.style.borderColor = l.color;
          btn.style.backgroundColor = 'rgba(15, 23, 42, 0.95)';
        } else {
          btn.style.borderColor = 'rgba(51, 65, 85, 0.6)';
          btn.style.backgroundColor = 'rgba(15, 23, 42, 0.55)';
        }
      });

      stack.classList.toggle('is-exploded', effectiveExploded);
      drawShaft();
      updateDepthRuler();

      const expBtn = document.getElementById('explodeToggleBtn');
      const expLbl = document.getElementById('explodeToggleLabel');
      expBtn.classList.toggle('active', effectiveExploded);
      expLbl.textContent = isNarrow ? 'EXPLODED: AUTO-OFF' : `EXPLODED: ${state.exploded ? 'ON' : 'OFF'}`;
    }

    // B1: one continuous dashed shaft from the top of L0 to the bottom of L3 (follows explode spacing)
    function drawShaft() {
      const line = document.getElementById('shaftLine');
      const grad = document.getElementById('shaftGrad');
      if (!line) return;
      const hub = HUBS.find(h => h.id === state.selectedHubId);
      if (!hub) { line.setAttribute('visibility', 'hidden'); return; }
      line.removeAttribute('visibility');

      const k = 1000 / Math.max(1, document.getElementById('mapStack').clientWidth); // px -> viewBox units
      const exploded = state.exploded && window.innerWidth >= 900;
      const activeIdx = Math.round(state.depth);
      const activeS = Math.max(0.86, 1 - Math.abs(activeIdx - state.depth) * 0.04);
      const x = 500 + (hub.x - 500) * activeS;

      let top = Infinity, bottom = -Infinity;
      LAYERS.forEach(layer => {
        const offset = layer.index - state.depth;
        const s = Math.max(0.86, 1 - Math.abs(offset) * 0.04);
        const shiftY = exploded ? offset * 26 * k : 0;
        const y = 305 + (hub.y - 305) * s + shiftY;
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      });

      const y1 = top - 60, y2 = bottom + 60;
      line.setAttribute('x1', x);
      line.setAttribute('x2', x);
      line.setAttribute('y1', y1);
      line.setAttribute('y2', y2);
      if (grad) { grad.setAttribute('y1', y1); grad.setAttribute('y2', y2); }
    }

    function setDepth(d) {
      state.depth = Math.max(0, Math.min(3, d));
      updateStackTransforms();
      writeHash();
    }

    // Constraint 8: Toggle CSS classes only — never rebuild SVG
    function selectHub(hubId, openSheetOnMobile = false) {
      state.selectedHubId = hubId;
      document.querySelectorAll('.hub-marker').forEach(node => {
        const sel = node.dataset.hubId === hubId;
        node.classList.toggle('is-selected', sel);
        // B5: selected hub shows its full name; others keep the 3-letter code (no SVG rebuild)
        const lbl = node.querySelector('.hub-label');
        const hubRef = HUBS.find(x => x.id === node.dataset.hubId);
        if (lbl && hubRef) lbl.textContent = sel ? hubRef.name : hubRef.code;
      });
      drawShaft();
      updateHubListSelection();
      writeHash();

      const hub = HUBS.find(h => h.id === hubId);
      if (!hub) {
        document.getElementById('hubCode').textContent = '—';
        document.getElementById('hubName').textContent = 'Select a Hub';
        document.getElementById('hubCorridors').textContent = 'Click any marker on the map';
        document.getElementById('statBore').textContent = 'Twin 56 ft';
        document.getElementById('statLanes').textContent = '8 (4+4)';
        document.getElementById('statCost').textContent = '—';
        document.getElementById('statCapacity').textContent = '—';
        document.getElementById('statSurfElev').textContent = '—';
        document.getElementById('statTunnelElev').textContent = '—';
        document.getElementById('hubGeology').textContent = 'Select a hub marker to inspect local bedrock, soil, and groundwater conditions.';
        document.getElementById('hubNote').textContent = 'Depths are measured below local surface grade.';
        document.getElementById('canvasBoreLabel').textContent = '2 × 56 ft Twin Bore';
        return;
      }

      const l3VsSea = hub.elev - 300;
      document.getElementById('hubCode').textContent = hub.code;
      document.getElementById('hubName').textContent = `${hub.name}, ${hub.st}`;
      document.getElementById('hubCorridors').textContent = `Corridors: ${hub.corridors.join(' · ')}`;
      document.getElementById('statBore').textContent = hub.bore;
      document.getElementById('statLanes').textContent = hub.lanes;
      document.getElementById('statCost').textContent = hub.cost;
      document.getElementById('statCapacity').textContent = `${hub.capacity} (illustrative)`;
      document.getElementById('statSurfElev').textContent = `${hub.elev.toLocaleString()} ft`;
      document.getElementById('statTunnelElev').textContent = `${formatFeet(l3VsSea)} vs sea level`;
      document.getElementById('hubGeology').textContent = hub.geology;
      document.getElementById('hubNote').textContent = hub.note;
      document.getElementById('canvasBoreLabel').textContent = hub.singleBore ? 'Single 92 ft Bore (2 Decks)' : '2 × 56 ft Twin Bore (2 Decks ea.)';

      if (openSheetOnMobile && window.innerWidth < 900) {
        document.getElementById('inspectorPanel').classList.add('is-open');
      }
      if (prefersReducedMotion.matches) drawCrossSectionFrame();
    }

    function toggleCorridorFilter(corridorId) {
      state.highlightedCorridor = corridorId;
      const stack = document.getElementById('mapStack');
      stack.classList.toggle('has-corridor-filter', Boolean(corridorId));

      document.querySelectorAll('.corridor-group').forEach(g => {
        g.classList.toggle('corridor-highlighted', g.dataset.corridorId === corridorId);
      });
      document.querySelectorAll('#corridorChips button').forEach(b => {
        b.classList.toggle('active', b.dataset.corridor === corridorId);
      });
      document.getElementById('clearCorridorBtn').classList.toggle('hidden', !corridorId);
      renderHubList();
      writeHash();
    }

    function resetAll() {
      state.depth = 0;
      state.exploded = false;
      writeHash();
      selectHub(null, false);
      toggleCorridorFilter(null);
      document.getElementById('inspectorPanel').classList.remove('is-open');
      updateStackTransforms();
    }

    // =========================================================================
    // 6. CROSS-SECTION CANVAS (IntersectionObserver pause + cached rect)
    // =========================================================================
    const trafficUnits = [];
    for (let i = 0; i < 18; i++) {
      trafficUnits.push({
        type: i < 6 ? 'surface' : i < 14 ? 'express' : 'freight',
        x: Math.random(),
        speed: (i < 6 ? 0.0022 : i < 14 ? 0.0032 : 0.0042) * (i % 2 === 0 ? 1 : -1),
        deck: i % 2
      });
    }

    function resizeCanvas() {
      const canvas = document.getElementById('crossSectionCanvas');
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvasRect = { w: rect.width, h: rect.height };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCrossSectionFrame();
    }

    function drawCrossSectionFrame() {
      const canvas = document.getElementById('crossSectionCanvas');
      const ctx = canvas.getContext('2d');
      const { w, h } = canvasRect;
      ctx.clearRect(0, 0, w, h);

      const hub = HUBS.find(h => h.id === state.selectedHubId);
      const isSingle92 = hub ? hub.singleBore : false;

      // Geological strata bands (vertical spacing compressed)
      const bands = [
        { y: 0,      hh: h * 0.21, c: '#0c2320', label: '0 ft SURFACE' },
        { y: h*0.21, hh: h * 0.20, c: '#191d28', label: '−50 ft UTILITY' },
        { y: h*0.41, hh: h * 0.33, c: '#1a120a', label: '−150 ft EXPRESS' },
        { y: h*0.74, hh: h * 0.26, c: '#06121b', label: '−300 ft FREIGHT' }
      ];

      const activeIdx = Math.round(state.depth);
      bands.forEach((b, i) => {
        ctx.fillStyle = b.c;
        ctx.fillRect(0, b.y, w, b.hh);
        if (i === activeIdx) {
          ctx.fillStyle = LAYERS[i].color + '1c';
          ctx.fillRect(0, b.y, w, b.hh);
          ctx.fillStyle = LAYERS[i].color;
          ctx.fillRect(0, b.y, 3, b.hh);
        }
        ctx.fillStyle = 'rgba(203,213,225,0.65)';
        ctx.font = '600 9px JetBrains Mono, monospace';
        ctx.fillText(b.label, 8, b.y + 13);
      });

      const cx = w / 2;
      // Horizontal scale: 1 ft = pxPerFt (fit 136 ft surface ROW comfortably)
      const pxPerFt = Math.min(2.1, (w * 0.82) / 140);

      // L0: Surface 8-lane Interstate (≈128 ft ROW)
      const surfW = 128 * pxPerFt;
      const surfY = h * 0.21 - 8;
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - surfW / 2, surfY, surfW, 8);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - surfW / 2, surfY);
      ctx.lineTo(cx + surfW / 2, surfY);
      ctx.stroke();

      // L1: 16 ft Utility Gallery
      const utilR = 8 * pxPerFt;
      const utilY = h * 0.31;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, utilY, Math.max(8, utilR), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // L2: Twin 56 ft bores (2 decks ea.) OR Single 92 ft bore (LA/NYC)
      const l2Y = h * 0.575;
      if (isSingle92) {
        const r = 46 * pxPerFt * 0.82;
        ctx.fillStyle = 'rgba(245,158,11,0.18)';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, l2Y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 2 decks inside single 92 ft bore
        ctx.strokeStyle = 'rgba(253,230,138,0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.9, l2Y);
        ctx.lineTo(cx + r * 0.9, l2Y);
        ctx.stroke();
      } else {
        const r = 28 * pxPerFt;
        const offsetX = r + 14;
        [-offsetX, offsetX].forEach(dx => {
          const bx = cx + dx;
          ctx.fillStyle = 'rgba(245,158,11,0.18)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(bx, l2Y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // 2 decks inside each 56 ft bore
          ctx.strokeStyle = 'rgba(253,230,138,0.65)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(bx - r * 0.88, l2Y);
          ctx.lineTo(bx + r * 0.88, l2Y);
          ctx.stroke();
        });
      }

      // L3: 32 ft Freight Tube
      const frR = 16 * pxPerFt;
      const frY = h * 0.87;
      ctx.fillStyle = 'rgba(34,211,238,0.18)';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, frY, Math.max(14, frR), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Animated Traffic Vehicles / Pods
      const move = !prefersReducedMotion.matches;
      trafficUnits.forEach(u => {
        if (move) {
          u.x += u.speed;
          if (u.x > 1) u.x = 0;
          if (u.x < 0) u.x = 1;
        }
        if (u.type === 'surface') {
          ctx.fillStyle = '#a7f3d0';
          ctx.fillRect(cx - surfW / 2 + u.x * surfW, surfY - 3, 5, 2.5);
        } else if (u.type === 'express') {
          ctx.fillStyle = '#fde68a';
          const span = isSingle92 ? 68 * pxPerFt : 112 * pxPerFt;
          const dy = u.deck === 0 ? -7 : 7;
          ctx.fillRect(cx - span / 2 + u.x * span, l2Y + dy, 5, 3);
        } else {
          ctx.fillStyle = '#67e8f9';
          const span = Math.max(20, frR * 1.4);
          ctx.fillRect(cx - span / 2 + u.x * span, frY - 2, 7, 3.5);
        }
      });
    }

    function animateCanvas() {
      if (canvasVisible && !prefersReducedMotion.matches) {
        drawCrossSectionFrame();
        rafId = requestAnimationFrame(animateCanvas);
      } else {
        rafId = null;
      }
    }

    // =========================================================================
    // =========================================================================
    // 6b. BUILD 3 DATA & RENDER HELPERS (sample coordinates, not sourced)
    // =========================================================================
    const LAYERS_MULTI = {
      ports: { label: 'Marine ports', color: '#0ea5e9', shape: 'square', items: [
        { id:'port-la', name:'Port of Los Angeles', st:'CA', lon:-118.268, lat:33.738 },
        { id:'port-lb', name:'Port of Long Beach', st:'CA', lon:-118.216, lat:33.754 },
        { id:'port-nynj', name:'Port of New York/New Jersey', st:'NY/NJ', lon:-74.123, lat:40.684 },
        { id:'port-sav', name:'Port of Savannah', st:'GA', lon:-81.090, lat:32.081 },
        { id:'port-hou', name:'Port of Houston', st:'TX', lon:-95.262, lat:29.727 },
        { id:'port-sea', name:'Port of Seattle', st:'WA', lon:-122.353, lat:47.586 },
        { id:'port-mia', name:'Port of Miami', st:'FL', lon:-80.171, lat:25.774 }
      ]},
      airports: { label: 'Cargo airports', color: '#a855f7', shape: 'triangle', items: [
        { id:'apt-atl', name:'ATL Hartsfield-Jackson', st:'GA', lon:-84.428, lat:33.641 },
        { id:'apt-ord', name:"ORD Chicago O'Hare", st:'IL', lon:-87.907, lat:41.974 },
        { id:'apt-lax', name:'LAX', st:'CA', lon:-118.409, lat:33.942 },
        { id:'apt-dfw', name:'DFW', st:'TX', lon:-97.040, lat:32.900 },
        { id:'apt-jfk', name:'JFK', st:'NY', lon:-73.778, lat:40.641 },
        { id:'apt-anc', name:'ANC Anchorage (cargo hub)', st:'AK', lon:-149.996, lat:61.174, inset:true }
      ]},
      rail: { label: 'Class I rail terminals', color: '#eab308', shape: 'diamond', items: [
        { id:'rail-alliance', name:'BNSF Alliance', st:'TX', lon:-97.319, lat:32.978 },
        { id:'rail-joliet', name:'UP Global IV (Joliet)', st:'IL', lon:-88.083, lat:41.525 },
        { id:'rail-ohio', name:'CSX Northwest Ohio', st:'OH', lon:-83.678, lat:41.187 },
        { id:'rail-calumet', name:'NS Chicago Calumet', st:'IL', lon:-87.622, lat:41.708 },
        { id:'rail-barstow', name:'BNSF Barstow', st:'CA', lon:-117.023, lat:34.895 },
        { id:'rail-memphis', name:'CN Memphis', st:'TN', lon:-90.049, lat:35.150 }
      ]},
      truck: { label: 'Truck / freight hubs & borders', color: '#f97316', shape: 'cross', items: [
        { id:'truck-memphis', name:'Memphis FedEx hub', st:'TN', lon:-89.978, lat:35.042 },
        { id:'truck-louisville', name:'Louisville UPS hub', st:'KY', lon:-85.744, lat:38.174 },
        { id:'truck-laredo', name:'Laredo border crossing', st:'TX', lon:-99.507, lat:27.506 },
        { id:'truck-detroit', name:'Detroit (Ambassador Bridge)', st:'MI', lon:-83.077, lat:42.312 },
        { id:'truck-buffalo', name:'Buffalo (Peace Bridge)', st:'NY', lon:-78.901, lat:42.907 }
      ]},
      military: { label: 'Military installations', color: '#ef4444', shape: 'star', items: [
        { id:'mil-liberty', name:'Fort Liberty', st:'NC', lon:-79.005, lat:35.140 },
        { id:'mil-sandiego', name:'Naval Base San Diego', st:'CA', lon:-117.143, lat:32.679 },
        { id:'mil-cavazos', name:'Fort Cavazos', st:'TX', lon:-97.783, lat:31.135 },
        { id:'mil-norfolk', name:'Naval Station Norfolk', st:'VA', lon:-76.292, lat:36.950 },
        { id:'mil-jblm', name:'JBLM', st:'WA', lon:-122.585, lat:47.089 }
      ]},
      distribution: { label: 'Distribution centers', color: '#22c55e', shape: 'hex', items: [
        { id:'dc-bentonville', name:'Bentonville (HQ + DC)', st:'AR', lon:-94.208, lat:36.372 },
        { id:'dc-dallas', name:'Dallas DC', st:'TX', lon:-96.808, lat:32.776 },
        { id:'dc-atlanta', name:'Atlanta DC', st:'GA', lon:-84.388, lat:33.749 },
        { id:'dc-indy', name:'Indianapolis DC', st:'IN', lon:-86.158, lat:39.768 },
        { id:'dc-harrisburg', name:'Harrisburg DC', st:'PA', lon:-76.885, lat:40.273 }
      ]}
    };
    state.multi = Object.fromEntries(Object.keys(LAYERS_MULTI).map(k => [k, false]));
    let infraPopupKey = null;
    // =========================================================================
    // 6e. BUILD 3 REAL SITES (TIERED)
    // Source: REAL_SITES_spec.md. Clip times are approximate and frame-checked
    // against the episode (youtube.com/watch?v=IKuhF5zFT1M). Images are placeholders.
    // =========================================================================
    const VIDEO_ID = 'IKuhF5zFT1M';
    const TIERS = {
      A: { label: 'Confirmed', color: '#10b981' },
      B: { label: 'Reported',  color: '#f59e0b' },
      C: { label: 'Claimed',   color: '#94a3b8' }
    };
    const REAL_SITES = await loadJSON('data/realSites.json');
    const VIDEOS = await loadJSON('data/videos.json');

    state.realSitesVisible = true;
    let realPinnedId = null;
    let videoPinnedId = null;

    function mmss(sec) {
      const m = Math.floor(sec / 60), r = sec % 60;
      return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }
    function findRealSite(id) { return REAL_SITES.find(x => x.id === id); }

    // Escape text from data files before it goes into HTML
    function escHtml(t) {
      return String(t).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
    }
    // Video pins: each collected video with a location is a play pin on the map.
    // Pins that share a point fan out around it so each one can be clicked.
    function videoPoint(v) {
      if (!v.geo) return null;
      if (v.geo.site) { const s = findRealSite(v.geo.site); return s ? project(s.lon, s.lat) : null; }
      return project(v.geo.lon, v.geo.lat);
    }
    function videoPinsSvgFor() {
      const groups = {};
      VIDEOS.forEach(v => {
        const p = videoPoint(v);
        if (!p) return;
        const k = p.join(',');
        (groups[k] = groups[k] || { p, items: [] }).items.push(v);
      });
      const pins = Object.values(groups).map(g => {
        // A pin on a real site would cover the site's own marker, so step it off to the corner
        const onSite = REAL_SITES.some(rs => { const [sx, sy] = project(rs.lon, rs.lat); return sx === g.p[0] && sy === g.p[1]; });
        const x = g.p[0] + (onSite ? 16 : 0), y = g.p[1] - (onSite ? 16 : 0);
        const ids = g.items.map(v => v.id).join(',');
        const many = g.items.length > 1;
        const label = many ? `${g.items.length} videos here` : `Play video: ${g.items[0].title}`;
        const badge = many ? `<text x="${x + 6}" y="${y - 5}" font-size="7" font-family="monospace" fill="#f472b6">${g.items.length}</text>` : '';
        return `<g class="video-pin" data-video="${escHtml(ids)}" tabindex="0" role="button" aria-label="${escHtml(label)}">
          <circle class="video-hit" cx="${x}" cy="${y}" r="10" />
          <circle cx="${x}" cy="${y}" r="${many ? 7 : 5.5}" fill="#0b1220" stroke="#f472b6" stroke-width="1.2" />
          <path d="M${x-1.4},${y-2.4} L${x+2.4},${y} L${x-1.4},${y+2.4} Z" fill="#f472b6" />
          ${badge}
        </g>`;
      });
      return `<g class="video-pins" aria-label="Collected videos">${pins.join('')}</g>`;
    }

    function videoPopupHtml(v) {
      return `
        <button type="button" class="real-close" aria-label="Close">×</button>
        <span class="real-tier" style="color:#f472b6">Video · ${escHtml(v.type)}</span>
        <h3>${escHtml(v.title)}</h3>
        <div class="mono">${escHtml(v.channel)}</div>
        ${v.note ? `<p class="real-note">${escHtml(v.note)}</p>` : ''}
        <div class="real-clip"></div>`;
    }

    // A pin can stand for several videos at one spot. videoGroup holds that list and the current index.
    let videoGroup = null;
    function showVideoPopup(ids, el) {
      hideRealPopup();
      videoGroup = { ids, index: 0, anchor: el };
      renderVideoPopup();
    }
    function renderVideoPopup() {
      const { ids, index, anchor } = videoGroup;
      const v = VIDEOS.find(x => x.id === ids[index]);
      if (!v || !anchor) return;
      destroyRealPlayer();
      videoPinnedId = v.id;
      const pop = document.getElementById('realSitePopup');
      const nav = ids.length > 1
        ? `<div class="video-nav"><button type="button" class="video-prev" aria-label="Previous video">&#8249;</button><span>${index + 1} / ${ids.length} at this spot</span><button type="button" class="video-next" aria-label="Next video">&#8250;</button></div>`
        : '';
      pop.innerHTML = videoPopupHtml(v) + nav;
      pop.classList.remove('is-transient');
      pop.hidden = false;
      positionOverlay(pop, anchor.getBoundingClientRect());
      pop.querySelector('.real-close').addEventListener('click', e => { e.stopPropagation(); hideRealPopup(); });
      if (ids.length > 1) {
        const step = d => { videoGroup.index = (videoGroup.index + d + ids.length) % ids.length; renderVideoPopup(); };
        pop.querySelector('.video-prev').addEventListener('click', e => { e.stopPropagation(); step(-1); });
        pop.querySelector('.video-next').addEventListener('click', e => { e.stopPropagation(); step(1); });
      }
      const box = pop.querySelector('.real-clip');
      box.classList.add('is-player');
      realPlayer = new CurtainVideoPlayer(box, {
        url: v.url,
        startAt: 3,
        onFailed: () => {
          box.insertAdjacentHTML('afterend', `<p class="real-note">Video unavailable here. <a href="${escHtml(v.url)}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a></p>`);
        },
        onClose: () => { realPlayer = null; },
      });
    }

    // Five-pixel, stroke-only icons in the tier colour
    function realIconSvg(kind, x, y, c) {
      const st = `fill="none" stroke="${c}" stroke-width="1.2" stroke-linecap="round"`;
      switch (kind) {
        case 'silo':   return `<line x1="${x}" y1="${y-5}" x2="${x}" y2="${y+5}" ${st}/><circle cx="${x}" cy="${y-6.5}" r="1.5" ${st}/>`;
        case 'bunker': return `<rect x="${x-4}" y="${y-4}" width="8" height="8" ${st}/><path d="M${x-4},${y+1} L${x-1},${y-4} M${x-4},${y+4} L${x+4},${y-4} M${x-1},${y+4} L${x+4},${y+1}" ${st}/>`;
        case 'tbm':    return `<circle cx="${x}" cy="${y}" r="4" ${st}/><line x1="${x-4}" y1="${y}" x2="${x+4}" y2="${y}" ${st}/>`;
        case 'train':  return `<path d="M${x-4},${y} L${x+4},${y} M${x},${y-4} L${x},${y+4}" ${st}/>`;
        case 'base':   return `<polygon points="${starPts(x, y, 5, 2)}" ${st}/>`;
        case 'test':   return `<circle cx="${x}" cy="${y}" r="4" ${st}/><circle cx="${x}" cy="${y}" r="2" ${st}/>`;
        default:       return `<circle cx="${x}" cy="${y}" r="4" ${st}/>`;
      }
    }

    function realSitesSvgFor(layer) {
      const items = REAL_SITES.map(s => {
        const [px, py] = project(s.lon, s.lat);
        const c = TIERS[s.tier].color;
        return `<g class="real-site" data-site="${s.id}" tabindex="0" role="button" aria-label="${s.name}, Tier ${s.tier} ${TIERS[s.tier].label}">
          <circle class="real-hit" cx="${px}" cy="${py}" r="9" />
          ${realIconSvg(s.icon, px, py, c)}
        </g>`;
      }).join('');
      return `<g class="real-sites-group${state.realSitesVisible ? '' : ' real-hidden'}" aria-label="Real underground sites, tiered">${items}</g>`;
    }

    // ---- General Library: videos with no clear place. Buttons, not links; the player plays inside the modal. ----
    let libPlayer = null;
    const LIB_LABELS = { all: 'All', tbm: 'TBMs', freight: 'Mining / Trucks', viewpoints: 'Viewpoints / claims' };
    function libraryGroup(v) {
      if (v.sites.includes('tbm')) return 'tbm';
      if (v.sites.includes('freight')) return 'freight';
      return 'viewpoints';
    }
    function libraryItems() { return VIDEOS.filter(v => !v.geo); }
    function renderLibraryList(filter) {
      const shown = libraryItems().filter(v => filter === 'all' || libraryGroup(v) === filter);
      document.querySelectorAll('#libraryFilters button').forEach(b => b.classList.toggle('is-active', b.dataset.f === filter));
      document.getElementById('libraryList').innerHTML = shown.map(v => `
        <li><button type="button" class="library-item" data-video="${escHtml(v.id)}">
          <span class="library-title">${escHtml(v.title)}</span>
          <span class="library-meta">${escHtml(v.channel)} · ${escHtml(v.type)}</span>
        </button></li>`).join('');
    }
    function playLibraryVideo(id) {
      const v = VIDEOS.find(x => x.id === id);
      if (!v) return;
      if (libPlayer) { libPlayer.destroy(); libPlayer = null; }
      document.getElementById('libraryNote').innerHTML = '';
      document.getElementById('libraryNow').textContent = v.title;
      const box = document.getElementById('libraryPlayer');
      box.innerHTML = '';
      libPlayer = new CurtainVideoPlayer(box, {
        url: v.url,
        startAt: 3,
        onFailed: () => {
          document.getElementById('libraryNote').innerHTML = `Video unavailable here. <a href="${escHtml(v.url)}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a>`;
        },
        onClose: () => { libPlayer = null; },
      });
    }
    function openLibrary() {
      renderLibraryList('all');
      document.getElementById('libraryModal').hidden = false;
    }
    function closeLibrary() {
      if (libPlayer) { libPlayer.destroy(); libPlayer = null; }
      document.getElementById('libraryModal').hidden = true;
    }
    function buildLibrary() {
      const items = libraryItems();
      const btn = document.getElementById('libraryBtn');
      btn.textContent = `General Library (${items.length})`;
      btn.hidden = items.length === 0;
      btn.addEventListener('click', openLibrary);
      const filters = document.getElementById('libraryFilters');
      filters.innerHTML = Object.entries(LIB_LABELS)
        .filter(([k]) => k === 'all' || items.some(v => libraryGroup(v) === k))
        .map(([k, label]) => `<button type="button" data-f="${k}">${escHtml(label)}</button>`).join('');
      filters.addEventListener('click', e => {
        const b = e.target.closest('button[data-f]');
        if (b) renderLibraryList(b.dataset.f);
      });
      document.getElementById('libraryList').addEventListener('click', e => {
        const b = e.target.closest('.library-item');
        if (b) playLibraryVideo(b.dataset.video);
      });
      document.getElementById('libraryClose').addEventListener('click', closeLibrary);
      document.getElementById('libraryModal').addEventListener('click', e => {
        if (e.target.id === 'libraryModal') closeLibrary();
      });
    }

    function buildRealSitesSidebar() {
      const list = document.getElementById('realSitesList');
      list.innerHTML = REAL_SITES.map(s => `
        <li>
          <button type="button" class="w-full text-left flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-800/60" data-site="${s.id}" aria-pressed="false">
            <span class="inline-block w-2 h-2 rounded-full shrink-0" style="background:${TIERS[s.tier].color}"></span>
            <span class="text-[11px] text-slate-100 flex-1 truncate">${s.name}</span>
            <span class="text-[9px] font-mono-tech text-slate-400 truncate max-w-[6.5rem]">${s.place}</span>
            <span class="text-[9px] font-mono-tech font-semibold shrink-0" style="color:${TIERS[s.tier].color}">${s.tier}</span>
          </button>
        </li>`).join('');
      list.querySelectorAll('button[data-site]').forEach(b => b.addEventListener('click', () => selectRealSite(b.dataset.site)));
      document.getElementById('realSitesToggle').addEventListener('change', e => setRealSites(e.target.checked));
    }

    function realPopupHtml(s) {
      const t = TIERS[s.tier];
      return `
        <button type="button" class="real-close" aria-label="Close">×</button>
        <span class="real-tier" style="color:${t.color}">Tier ${s.tier} — ${t.label}</span>
        <h3>${s.name}</h3>
        <div class="mono">${s.place}</div>
        <p class="real-stat">${s.stat}</p>
        ${s.note ? `<p class="real-note">${s.note}</p>` : ''}
        ${s.review ? `<p class="real-review">To confirm: ${s.review}</p>` : ''}
        ${s.tier === 'C' ? `<p class="real-claim">Claimed, not confirmed. Shown as the episode presents it.</p>` : ''}
        <div class="real-clip">${s.img ? `<img src="${s.img}" alt="${s.name}">` : `<span>IMAGE PLACEHOLDER: ${s.name}. Public-domain still to be added.</span>`}</div>
        ${s.img ? `<p class="real-credit">${s.credit}</p>` : ''}
        ${s.clip ? `<div class="real-links">
            <button type="button" class="real-play">Play clip ${mmss(s.clip.start)}–${mmss(s.clip.end)}</button>
          </div>` : ''}
        <div class="real-source">Source: ${s.source}</div>`;
    }

    let realPlayer = null;
    function destroyRealPlayer() {
      if (realPlayer) { realPlayer.destroy(); realPlayer = null; }
    }

    function showRealPopup(siteId, pinned) {
      const s = findRealSite(siteId);
      const el = document.querySelector(`.stratum-layer.active-layer .real-site[data-site="${siteId}"]`);
      if (!s || !el) return;
      const pop = document.getElementById('realSitePopup');
      destroyRealPlayer();
      pop.innerHTML = realPopupHtml(s);
      pop.classList.toggle('is-transient', !pinned);
      pop.hidden = false;
      positionOverlay(pop, el.getBoundingClientRect());
      const close = pop.querySelector('.real-close');
      if (close) close.addEventListener('click', e => { e.stopPropagation(); clearRealSelection(); });
      const play = pop.querySelector('.real-play');
      if (play) play.addEventListener('click', e => { e.stopPropagation(); playRealClip(s); });
    }

    // Replaces the still image with the curtain player, limited to the site's clip.
    // Starts at clip.start, closes at clip.end. Falls back to the "Watch on YouTube" link.
    function playRealClip(s) {
      const box = document.querySelector('#realSitePopup .real-clip');
      if (!box || !s.clip) return;
      destroyRealPlayer();
      box.classList.add('is-player');
      realPlayer = new CurtainVideoPlayer(box, {
        url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
        startAt: s.clip.start,
        endAt: s.clip.end,
        onFailed: () => {
          const box2 = document.querySelector('#realSitePopup .real-clip');
          if (box2) box2.insertAdjacentHTML('afterend', `<p class="real-note">Video unavailable here. <a href="https://www.youtube.com/watch?v=${VIDEO_ID}&t=${s.clip.start}s" target="_blank" rel="noopener noreferrer">Watch on YouTube</a></p>`);
        },
        onClose: () => { realPlayer = null; },
      });
    }

    function hideRealPopup() {
      destroyRealPlayer();
      videoPinnedId = null;
      videoGroup = null;
      const p = document.getElementById('realSitePopup');
      p.hidden = true;
      p.innerHTML = '';
    }

    function applySelectionClasses() {
      document.querySelectorAll('.real-sites-group').forEach(g => g.classList.toggle('has-selection', !!realPinnedId));
      document.querySelectorAll('.real-site').forEach(el => el.classList.toggle('is-selected', el.dataset.site === realPinnedId));
      document.querySelectorAll('#realSitesList button[data-site]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.site === realPinnedId)));
    }

    function selectRealSite(id) {
      realPinnedId = id;
      applySelectionClasses();
      showRealPopup(id, true);
    }

    function clearRealSelection() {
      realPinnedId = null;
      applySelectionClasses();
      hideRealPopup();
    }

    function setRealSites(on) {
      state.realSitesVisible = on;
      document.querySelectorAll('.real-sites-group').forEach(g => g.classList.toggle('real-hidden', !on));
      const cb = document.getElementById('realSitesToggle');
      if (cb) cb.checked = on;
      if (!on) clearRealSelection();
      writeHash();
    }

    function bindRealSites() {
      const stack = document.getElementById('mapStack');
      // Hover shows a transient popup; click pins it. Pinned popups do not follow hover.
      // Nearest site under the pointer wins, so overlapping hit areas (Area 51 / NTS) resolve correctly
      let realHoverId = null;
      stack.addEventListener('mousemove', e => {
        if (realPinnedId || videoPinnedId) return;
        const active = document.querySelector('.stratum-layer.active-layer');
        if (!active) return;
        let best = null, bestD = 14;
        active.querySelectorAll('.real-site .real-hit').forEach(c => {
          const r = c.getBoundingClientRect();
          const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
          if (d < bestD) { bestD = d; best = c.parentNode.dataset.site; }
        });
        if (best === realHoverId) return;
        realHoverId = best;
        if (best) showRealPopup(best, false); else hideRealPopup();
      });
      stack.addEventListener('mouseleave', () => {
        if (realPinnedId || videoPinnedId) return;
        realHoverId = null;
        hideRealPopup();
      });
      stack.addEventListener('click', e => {
        const vp = e.target.closest('.video-pin');
        if (vp) { e.stopPropagation(); showVideoPopup(vp.dataset.video.split(','), vp); return; }
        const el = e.target.closest('.real-site');
        if (!el) return;
        e.stopPropagation();
        if (realPinnedId === el.dataset.site) { clearRealSelection(); return; }
        selectRealSite(el.dataset.site);
      });
      stack.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const vp = e.target.closest('.video-pin');
        if (vp) { e.preventDefault(); showVideoPopup(vp.dataset.video.split(','), vp); return; }
        const el = e.target.closest('.real-site');
        if (!el) return;
        e.preventDefault();
        selectRealSite(el.dataset.site);
      });
      document.addEventListener('click', e => {
        if (videoPinnedId) {
          const vpop = document.getElementById('realSitePopup');
          if (!vpop.contains(e.target) && !e.target.closest('.video-pin')) hideRealPopup();
          return;
        }
        if (!realPinnedId) return;
        const pop = document.getElementById('realSitePopup');
        if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.real-site') && !e.target.closest('#realSitesList')) clearRealSelection();
      });
      window.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (!document.getElementById('libraryModal').hidden) { closeLibrary(); return; }
        if (videoPinnedId) hideRealPopup();
        if (realPinnedId) clearRealSelection();
      });
    }

    // =========================================================================
    // 6d. BUILD 3 URL DEEP LINKS  (#hub=CHI&corridor=I-70&depth=-150&layers=ports,rail)
    // =========================================================================
    let hashReady = false;   // stays false during load so the page never rewrites its own hash
    let hashTimer = null;

    function parseHash(hash) {
      const out = {};
      const params = new URLSearchParams((hash || '').replace(/^#/, ''));
      const hubCode = (params.get('hub') || '').trim().toUpperCase();
      if (hubCode) {
        const h = HUBS.find(x => x.code === hubCode);
        if (h) out.hub = h.id;
      }
      const corr = params.get('corridor');
      if (corr && CORRIDORS_DATA.some(c => c.id === corr)) out.corridor = corr;
      const depthRaw = params.get('depth');
      if (depthRaw !== null && depthRaw.trim() !== '') {
        const d = Number(depthRaw);
        if (Number.isFinite(d) && d <= 0 && d >= -300) out.depth = d;
      }
      if (params.get('sites') === 'off') out.sitesOff = true;
      const layersRaw = params.get('layers');
      if (layersRaw) {
        const keys = layersRaw.split(',').map(s => s.trim())
          .filter(k => Object.prototype.hasOwnProperty.call(LAYERS_MULTI, k));
        if (keys.length) out.layers = keys;
      }
      return out;
    }

    // Inverse of depthToFeet: feet (0 … -300) to slider index (0 … 3)
    function ftToIndex(ft) {
      const f = Math.min(300, Math.max(0, -ft));
      if (f <= 50) return f / 50;
      if (f <= 150) return 1 + (f - 50) / 100;
      return 2 + (f - 150) / 150;
    }

    function applyHash(s) {
      if (s.hub) selectHub(s.hub, false);
      if (s.corridor) toggleCorridorFilter(s.corridor);
      if (s.depth !== undefined) setDepth(ftToIndex(s.depth));
      if (s.layers) s.layers.forEach(k => setInfraLayer(k, true));
      if (s.sitesOff) setRealSites(false);
    }

    // Debounced so slider drags and wheel bursts do not flood history.replaceState
    function writeHash() {
      if (!hashReady) return;
      clearTimeout(hashTimer);
      hashTimer = setTimeout(() => {
        const parts = [];
        const hub = HUBS.find(h => h.id === state.selectedHubId);
        if (hub) parts.push(`hub=${hub.code}`);
        if (state.highlightedCorridor) parts.push(`corridor=${state.highlightedCorridor}`);
        const ft = depthToFeet(state.depth);
        if (ft !== 0) parts.push(`depth=${ft}`);
        const on = Object.keys(LAYERS_MULTI).filter(k => state.multi[k]);
        if (on.length) parts.push(`layers=${on.join(',')}`);
        if (!state.realSitesVisible) parts.push('sites=off');
        const target = parts.length ? '#' + parts.join('&') : location.pathname + location.search;
        try { history.replaceState(null, '', target); } catch (err) { /* restricted context: links just do not update */ }
      }, 250);
    }

    // Alaska inset mapping (matches the AK inset rectangle at x 24–160, y 458–580)
    function infraXY(item) {
      if (item.inset) {
        return [24 + ((item.lon + 170) / 30) * 136, 580 - ((item.lat - 55) / 17) * 122];
      }
      return project(item.lon, item.lat);
    }

    function polyPts(cx, cy, r, n) {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
      }
      return pts.join(' ');
    }

    function starPts(cx, cy, ro, ri) {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? ro : ri;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
      }
      return pts.join(' ');
    }

    function plusPts(x, y) {
      const a = 1.6, b = 5;
      return [[-a,-b],[a,-b],[a,-a],[b,-a],[b,a],[a,a],[a,b],[-a,b],[-a,a],[-b,a],[-b,-a],[-a,-a]]
        .map(([dx, dy]) => `${(x + dx).toFixed(2)},${(y + dy).toFixed(2)}`).join(' ');
    }

    function infraShape(kind, x, y, color) {
      const style = `fill="${color}" stroke="#050810" stroke-width="0.8"`;
      switch (kind) {
        case 'square':   return `<rect x="${x - 3.8}" y="${y - 3.8}" width="7.6" height="7.6" ${style}/>`;
        case 'triangle': return `<polygon points="${x},${y - 4.6} ${x + 4.4},${y + 3.6} ${x - 4.4},${y + 3.6}" ${style}/>`;
        case 'diamond':  return `<polygon points="${x},${y - 4.8} ${x + 4.8},${y} ${x},${y + 4.8} ${x - 4.8},${y}" ${style}/>`;
        case 'cross':    return `<polygon points="${plusPts(x, y)}" ${style}/>`;
        case 'star':     return `<polygon points="${starPts(x, y, 4.8, 2.1)}" ${style}/>`;
        case 'hex':      return `<polygon points="${polyPts(x, y, 4.4, 6)}" ${style}/>`;
        default:         return '';
      }
    }

    // One <g> per layer group; each stratum SVG gets its own copy. CSS shows only the active one.
    function infraSvgFor(layer) {
      return Object.entries(LAYERS_MULTI).map(([key, group]) => {
        const points = group.items.map(item => {
          const [px, py] = infraXY(item);
          return `<g class="infra-point${item.inset ? ' geo-only' : ''}" data-infra="${key}" data-id="${item.id}" aria-label="${item.name}">
            <circle class="infra-hit" cx="${px}" cy="${py}" r="7" />
            ${infraShape(group.shape, px, py, group.color)}
          </g>`;
        }).join('');
        return `<g class="infra-group infra-hidden" data-infra="${key}" aria-label="${group.label}">${points}</g>`;
      }).join('');
    }

    // Sidebar toggles, all unchecked by default
    function buildInfraToggles() {
      const box = document.getElementById('infraToggles');
      box.innerHTML = Object.entries(LAYERS_MULTI).map(([key, g]) => `
        <label class="infra-toggle">
          <input type="checkbox" data-infra-toggle="${key}" />
          <span class="infra-swatch" style="background:${g.color}"></span>
          <span>${g.label}</span>
          <span class="ml-auto font-mono-tech text-[9px] text-slate-500">${g.items.length}</span>
        </label>`).join('');
      box.querySelectorAll('input[data-infra-toggle]').forEach(cb => {
        cb.addEventListener('change', () => setInfraLayer(cb.dataset.infraToggle, cb.checked));
      });
    }

    function setInfraLayer(key, on) {
      state.multi[key] = on;
      document.querySelectorAll(`.infra-group[data-infra="${key}"]`).forEach(g => g.classList.toggle('infra-hidden', !on));
      const cb = document.querySelector(`input[data-infra-toggle="${key}"]`);
      if (cb) cb.checked = on;
      if (!on && infraPopupKey === key) hideInfraPopup();
      writeHash();
    }

    function findInfraItem(key, id) {
      const g = LAYERS_MULTI[key];
      return g ? g.items.find(it => it.id === id) : undefined;
    }

    function positionOverlay(el, anchorRect) {
      const vp = document.getElementById('mapViewport').getBoundingClientRect();
      const w = el.offsetWidth, h = el.offsetHeight;
      let left = anchorRect.left - vp.left + anchorRect.width + 10;
      let top = anchorRect.top - vp.top - 8;
      left = Math.max(8, Math.min(left, vp.width - w - 8));
      top = Math.max(8, Math.min(top, vp.height - h - 8));
      el.style.left = left + 'px';
      el.style.top = top + 'px';
    }

    function showInfraTooltip(pointEl) {
      const key = pointEl.dataset.infra;
      const item = findInfraItem(key, pointEl.dataset.id);
      if (!item) return;
      const tip = document.getElementById('infraTooltip');
      tip.textContent = `${item.name} · ${LAYERS_MULTI[key].label}`;
      tip.hidden = false;
      positionOverlay(tip, pointEl.getBoundingClientRect());
    }

    function hideInfraTooltip() {
      document.getElementById('infraTooltip').hidden = true;
    }

    function openInfraPopup(pointEl) {
      const key = pointEl.dataset.infra;
      const item = findInfraItem(key, pointEl.dataset.id);
      if (!item) return;
      const pop = document.getElementById('infraPopup');
      pop.innerHTML = `
        <button type="button" class="infra-close" aria-label="Close">×</button>
        <h3>${item.name}</h3>
        <div class="font-mono-tech text-[10px] text-slate-400">${item.st} · ${LAYERS_MULTI[key].label}</div>
        <dl>
          <dt>Capacity</dt><dd>not sourced</dd>
          <dt>Operator</dt><dd>not sourced</dd>
        </dl>
        <div class="infra-sample">SAMPLE DATA · verify before use</div>`;
      pop.hidden = false;
      infraPopupKey = key;
      pop.querySelector('.infra-close').addEventListener('click', hideInfraPopup);
      positionOverlay(pop, pointEl.getBoundingClientRect());
    }

    function hideInfraPopup() {
      document.getElementById('infraPopup').hidden = true;
      infraPopupKey = null;
    }

    // =========================================================================
    // 6c. BUILD 3 HUB LIST, DEPTH RULER
    // =========================================================================
    let hubQuery = '';

    function filterHubs(query, corridor) {
      const q = (query || '').trim().toLowerCase();
      return HUBS.filter(h => {
        if (corridor && !h.corridors.includes(corridor)) return false;
        if (!q) return true;
        return h.code.toLowerCase().includes(q) || h.name.toLowerCase().includes(q) || h.st.toLowerCase().includes(q);
      });
    }

    function renderHubList() {
      const list = document.getElementById('hubList');
      const empty = document.getElementById('hubListEmpty');
      const header = document.getElementById('hubListHeader');
      if (!list) return;
      const hubs = filterHubs(hubQuery, state.highlightedCorridor);
      list.innerHTML = hubs.map(h => `
        <li>
          <button type="button" class="hub-item${h.id === state.selectedHubId ? ' is-selected' : ''}" data-hub-id="${h.id}" aria-pressed="${h.id === state.selectedHubId}">
            <span class="hub-item-code">${h.code}</span>
            <span class="hub-item-name">${h.name}, ${h.st}</span>
            <span class="hub-item-corr">${h.corridors.join(' ')}</span>
          </button>
        </li>`).join('');
      list.querySelectorAll('button.hub-item').forEach(btn => {
        btn.addEventListener('click', () => selectHub(btn.dataset.hubId, true));
      });
      empty.hidden = hubs.length > 0;
      header.textContent = state.highlightedCorridor
        ? `${state.highlightedCorridor} · ${hubs.length} hub${hubs.length === 1 ? '' : 's'}`
        : `All · ${HUBS.length} hubs`;
    }

    function updateHubListSelection() {
      document.querySelectorAll('#hubList .hub-item').forEach(b => {
        const on = b.dataset.hubId === state.selectedHubId;
        b.classList.toggle('is-selected', on);
        b.setAttribute('aria-pressed', String(on));
      });
    }

    // Percent down the ruler for a depth in feet (0 at top, -300 at bottom); matches the layer ticks
    function depthToPct(depthFt) {
      const f = Math.min(300, Math.max(0, -depthFt));
      if (f <= 50) return (f / 50) * 18;
      if (f <= 150) return 18 + ((f - 50) / 100) * 28;
      return 46 + ((f - 150) / 150) * 54;
    }

    function updateDepthRuler() {
      const marker = document.getElementById('depthMarker');
      if (!marker) return;
      marker.style.top = depthToPct(depthToFeet(state.depth)) + '%';
      const cur = Math.round(state.depth);
      document.querySelectorAll('.depth-tick').forEach(t => t.classList.toggle('is-current', Number(t.dataset.depthIndex) === cur));
    }

    // =====================================================================
    // 7. EVENT LISTENERS & INITIALIZATION
    // =========================================================================
    function init() {
      buildLayerButtons();
      buildCorridorChips();
      buildMapStack();
      buildInfraToggles();
      buildRealSitesSidebar();
      buildLibrary();
      bindRealSites();
      renderHubList();
      selectHub('chi', false); // Default hub preview without popping mobile sheet
      applyHash(parseHash(location.hash));
      hashReady = true;
      resizeCanvas();

      // IntersectionObserver to pause rAF when canvas scrolled out of view
      const canvas = document.getElementById('crossSectionCanvas');
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver(entries => {
          canvasVisible = entries[0].isIntersecting;
          if (canvasVisible && !rafId && !prefersReducedMotion.matches) animateCanvas();
        }, { threshold: 0.05 });
        io.observe(canvas);
      }
      animateCanvas();

      // Build 3 wiring: hub search, depth ruler ticks, infra points, popup dismissal
      document.getElementById('hubSearch').addEventListener('input', e => {
        hubQuery = e.target.value;
        renderHubList();
      });
      document.querySelectorAll('.depth-tick').forEach(btn => {
        btn.addEventListener('click', () => setDepth(Number(btn.dataset.depthIndex)));
      });
      const stackEl = document.getElementById('mapStack');
      stackEl.addEventListener('mouseover', e => {
        const p = e.target.closest('.infra-point');
        if (p) showInfraTooltip(p);
      });
      stackEl.addEventListener('mouseout', e => {
        const p = e.target.closest('.infra-point');
        if (p && !p.contains(e.relatedTarget)) hideInfraTooltip();
      });
      stackEl.addEventListener('click', e => {
        const p = e.target.closest('.infra-point');
        if (!p) return;
        e.stopPropagation();
        hideInfraTooltip();
        openInfraPopup(p);
      });
      document.addEventListener('click', e => {
        const pop = document.getElementById('infraPopup');
        if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.infra-point')) hideInfraPopup();
      });

      // Build 3: PNG export of the cross-section canvas
      const exportBtn = document.getElementById('exportPngBtn');
      const exportCanvas = document.getElementById('crossSectionCanvas');
      if (!exportCanvas || typeof exportCanvas.toBlob !== 'function') {
        exportBtn.disabled = true;
        exportBtn.title = 'Not supported in this browser';
      } else {
        exportBtn.addEventListener('click', () => {
          try {
            exportCanvas.toBlob(blob => {
              if (!blob || blob.size < 1024) { exportBtn.title = 'Export failed: canvas is empty'; return; }
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'subterranean_cross_section.png';
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }, 'image/png');
          } catch (err) {
            exportBtn.title = 'Export failed in this browser';
          }
        });
      }

      // Depth slider
      document.getElementById('depthSlider').addEventListener('input', e => setDepth(parseFloat(e.target.value)));

      // Wheel ONLY on map stage, debounced 90 ms lock (Constraint 10)
      const viewport = document.getElementById('mapViewport');
      viewport.addEventListener('wheel', e => {
        // Depth HUD ruler never hijacks the wheel
        if (e.target.closest && e.target.closest('#depthRuler')) return;
        e.preventDefault();
        if (wheelLocked) return;
        wheelLocked = true;
        const dir = e.deltaY > 0 ? 1 : -1;
        setDepth(state.depth + dir * 0.5);
        setTimeout(() => { wheelLocked = false; }, 90);
      }, { passive: false });

      // Touch vertical drag on stage to scrub depth
      let touchStartY = null;
      viewport.addEventListener('touchstart', e => {
        // B3: a touch that starts on a hub is a tap, never a depth drag
        if (e.target.closest && e.target.closest('.hub-marker')) { touchStartY = null; return; }
        if (e.touches.length === 1) touchStartY = e.touches[0].clientY;
      }, { passive: true });
      viewport.addEventListener('touchmove', e => {
        if (touchStartY === null || e.touches.length !== 1) return;
        const dy = touchStartY - e.touches[0].clientY;
        if (Math.abs(dy) > 25) {
          setDepth(state.depth + dy * 0.008);
          touchStartY = e.touches[0].clientY;
        }
      }, { passive: true });
      viewport.addEventListener('touchend', () => { touchStartY = null; });

      // B7: react to OS reduced-motion changes mid-session
      prefersReducedMotion.addEventListener('change', () => {
        if (prefersReducedMotion.matches) {
          if (rafId) cancelAnimationFrame(rafId);
          rafId = null;
          drawCrossSectionFrame();
        } else if (canvasVisible && !rafId) {
          animateCanvas();
        }
      });

      // Header toggles
      document.getElementById('modeToggleBtn').addEventListener('click', () => {
        state.mode = state.mode === 'geographic' ? 'schematic' : 'geographic';
        const stack = document.getElementById('mapStack');
        stack.classList.toggle('mode-geographic', state.mode === 'geographic');
        stack.classList.toggle('mode-schematic', state.mode === 'schematic');
        document.getElementById('modeToggleLabel').textContent = `MODE: ${state.mode.toUpperCase()}`;
      });

      document.getElementById('explodeToggleBtn').addEventListener('click', () => {
        state.exploded = !state.exploded;
        updateStackTransforms();
      });

      document.getElementById('resetBtn').addEventListener('click', resetAll);

      // Mobile bottom sheet controls
      document.getElementById('mobileSheetBtn').addEventListener('click', () => {
        document.getElementById('inspectorPanel').classList.toggle('is-open');
        setTimeout(resizeCanvas, 50);
      });
      document.getElementById('mobileCloseBtn').addEventListener('click', () => {
        document.getElementById('inspectorPanel').classList.remove('is-open');
      });

      // Keyboard shortcuts (Constraint 11)
      window.addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (['1','2','3','4'].includes(e.key)) {
          setDepth(Number(e.key) - 1);
        } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
          e.preventDefault();
          setDepth(state.depth + 0.5);
        } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
          e.preventDefault();
          setDepth(state.depth - 0.5);
        } else if (e.key.toLowerCase() === 'e') {
          state.exploded = !state.exploded;
          updateStackTransforms();
        } else if (e.key.toLowerCase() === 'r') {
          resetAll();
        } else if (e.key === 'Escape') {
          hideInfraPopup();
          document.getElementById('inspectorPanel').classList.remove('is-open');
        }
      });

      window.addEventListener('resize', () => {
        updateStackTransforms();
        resizeCanvas();
      });
    }

    // Module scripts can finish after 'load' (they await data), so start now if the page is already loaded.
if (document.readyState === 'complete') init(); else window.addEventListener('load', init);
// Test hooks: the browser test harness reads these from window. Module scope hides them otherwise.
Object.assign(window, { state, setDepth, selectHub, depthToFeet, parseHash, REAL_SITES });
Object.defineProperty(window, 'realPinnedId', { get: () => realPinnedId });
