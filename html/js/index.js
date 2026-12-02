// Cookie consent banner
(function() {
    var banner = document.getElementById('cookieBanner');
    var acceptBtn = document.getElementById('cookieAccept');
    if (banner && acceptBtn) {
        if (!localStorage.getItem('cookieConsent')) {
            banner.classList.add('show');
        }
        acceptBtn.addEventListener('click', function() {
            localStorage.setItem('cookieConsent', 'true');
            banner.classList.remove('show');
        });
    }
})();

const hamburger = document.getElementById('hamburger');
const navPanel = document.getElementById('navPanel');
const navOverlay = document.getElementById('navOverlay');
const navLinks = document.querySelectorAll('.nav-link');

var syncNavHeatmapOffsets = function() {};

function openNav() {
    hamburger.classList.add('active');
    navPanel.classList.add('open');
    navOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    syncNavHeatmapOffsets();
}

function closeNav() {
    hamburger.classList.remove('active');
    navPanel.classList.remove('open');
    navOverlay.classList.remove('open');
    document.body.style.overflow = '';
}

hamburger.addEventListener('click', () => {
    if (navPanel.classList.contains('open')) {
        closeNav();
    } else {
        openNav();
    }
});

navOverlay.addEventListener('click', closeNav);

navLinks.forEach(link => {
    link.addEventListener('click', closeNav);
});

var carouselTrack = document.getElementById('carouselTrack');
if (carouselTrack) {
    // Duplicate the cards so the loop has no visible seam while auto-scrolling.
    var originalCards = Array.from(carouselTrack.children);
    originalCards.forEach(function (c) { carouselTrack.appendChild(c.cloneNode(true)); });

    var toggle = document.getElementById('carouselToggle');
    var LOOP_SECONDS = 40;       // full trip across one card set, same as before
    var setWidth = 0;            // width of one full set including its gaps (px)
    var offset = 0;              // current translateX (px)
    var speed = 0;               // px per second
    var isDragging = false;
    var isHovering = false;
    var userPaused = false;
    var pointerId = null;
    var lastPointerX = 0;
    var lastFrameTime = 0;

    function measureSetWidth() {
        var count = originalCards.length;
        var firstClone = carouselTrack.children[count];
        if (!firstClone) return carouselTrack.scrollWidth / 2;
        var width = firstClone.offsetLeft - carouselTrack.children[0].offsetLeft;
        return width > 0 ? width : carouselTrack.scrollWidth / 2;
    }

    // Keep offset in (-setWidth, 0] so the repeated cards wrap seamlessly.
    function wrapOffset(value) {
        if (setWidth <= 0) return 0;
        value = value % setWidth;
        if (value > 0) value -= setWidth;
        return value;
    }

    function applyOffset() {
        carouselTrack.style.transform = 'translateX(' + offset + 'px)';
    }

    function refreshMetrics() {
        setWidth = measureSetWidth();
        speed = setWidth / LOOP_SECONDS;
        offset = wrapOffset(offset);
        applyOffset();
    }

    function tick(time) {
        if (!lastFrameTime) lastFrameTime = time;
        var dt = (time - lastFrameTime) / 1000;
        lastFrameTime = time;
        if (dt > 0.1) dt = 0.1; // avoid a big jump after the tab is inactive

        if (!userPaused && !isHovering && !isDragging) {
            offset = wrapOffset(offset + speed * dt);
            applyOffset();
        }
        requestAnimationFrame(tick);
    }

    carouselTrack.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        isDragging = true;
        pointerId = e.pointerId;
        lastPointerX = e.clientX;
        lastFrameTime = 0;
        carouselTrack.classList.add('is-dragging');
        if (carouselTrack.setPointerCapture) {
            try { carouselTrack.setPointerCapture(pointerId); } catch (err) {}
        }
        e.preventDefault();
    });

    carouselTrack.addEventListener('pointermove', function (e) {
        if (!isDragging || e.pointerId !== pointerId) return;
        var dx = e.clientX - lastPointerX;
        lastPointerX = e.clientX;
        offset = wrapOffset(offset + dx);
        applyOffset();
    });

    function endDrag(e) {
        if (!isDragging) return;
        if (e && e.pointerId !== undefined && e.pointerId !== pointerId) return;
        isDragging = false;
        pointerId = null;
        lastFrameTime = 0;
        carouselTrack.classList.remove('is-dragging');
    }

    carouselTrack.addEventListener('pointerup', endDrag);
    carouselTrack.addEventListener('pointercancel', endDrag);
    carouselTrack.addEventListener('lostpointercapture', endDrag);

    // Preserve the old "hover to pause" behaviour for mouse users only, so a
    // touch tap never leaves the carousel stuck in a hover-paused state.
    carouselTrack.addEventListener('pointerenter', function (e) {
        if (e.pointerType === 'mouse') isHovering = true;
    });
    carouselTrack.addEventListener('pointerleave', function (e) {
        if (e.pointerType === 'mouse') isHovering = false;
    });

    // Stop the browser's native image drag from hijacking the gesture.
    carouselTrack.addEventListener('dragstart', function (e) { e.preventDefault(); });

    if (toggle) {
        toggle.addEventListener('click', function () {
            userPaused = !userPaused;
            toggle.textContent = userPaused ? '\u25B6' : '\u23F8';
        });
    }

    window.addEventListener('resize', refreshMetrics);
    window.addEventListener('load', refreshMetrics);

    refreshMetrics();
    requestAnimationFrame(tick);
}

// Page-anchored world-space 2D Perlin noise heatmap generator.
// Reads colors and settings from html/css/index.css (:root) and expands the
// canvas to cover the full page without ever stretching or shifting the map.
(function() {
    try {
        var root = document.documentElement;
        var styles = getComputedStyle(root);

        function parseCssColor(value, fallback) {
            var trimmed = value ? value.trim() : '';
            if (!trimmed) return fallback;
            var probe = document.createElement('canvas');
            probe.width = 1;
            probe.height = 1;
            var pctx = probe.getContext('2d');
            if (!pctx) return fallback;
            pctx.fillStyle = '#010203';
            pctx.fillStyle = trimmed;
            if (pctx.fillStyle === '#010203' && trimmed.toLowerCase() !== '#010203') {
                return fallback;
            }
            pctx.fillRect(0, 0, 1, 1);
            var d = pctx.getImageData(0, 0, 1, 1).data;
            return [d[0], d[1], d[2]];
        }

        function parsePx(value, fallback) {
            var n = parseFloat(value);
            return isFinite(n) ? n : fallback;
        }

        var cBlue = parseCssColor(styles.getPropertyValue('--accent-blue'), [47, 106, 255]);
        var cPurple = parseCssColor(styles.getPropertyValue('--accent-purple'), [120, 0, 246]);
        var cPink = parseCssColor(styles.getPropertyValue('--accent-pink'), [255, 54, 230]);

        var scale = Math.max(100, parsePx(styles.getPropertyValue('--accent-noise-scale'), 1200));
        var driftRadius = Math.max(0, parsePx(styles.getPropertyValue('--accent-drift-radius'), 80));

        var seedRaw = parseInt(styles.getPropertyValue('--accent-noise-seed'), 10);
        var seed = isFinite(seedRaw) ? seedRaw : 4217;

        var warpRaw = parseFloat(styles.getPropertyValue('--accent-noise-warp'));
        var warp = isFinite(warpRaw) ? Math.max(0, Math.min(2, warpRaw)) : 0.65;

        // Deterministic PRNG (Mulberry32) so world coordinates always produce the exact same map
        function mulberry32(a) {
            return function() {
                a |= 0;
                a = (a + 0x6D2B79F5) | 0;
                var t = Math.imul(a ^ (a >>> 15), 1 | a);
                t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
        }

        var rand = mulberry32(seed);
        var perm = new Uint8Array(512);
        var gradX = new Float32Array(256);
        var gradY = new Float32Array(256);
        var i;
        for (i = 0; i < 256; i++) {
            perm[i] = i;
            var angle = rand() * Math.PI * 2;
            gradX[i] = Math.cos(angle);
            gradY[i] = Math.sin(angle);
        }
        for (i = 255; i > 0; i--) {
            var j = Math.floor(rand() * (i + 1));
            var tmp = perm[i];
            perm[i] = perm[j];
            perm[j] = tmp;
        }
        for (i = 0; i < 256; i++) {
            perm[i + 256] = perm[i];
        }

        function fade(t) {
            return t * t * t * (t * (t * 6 - 15) + 10);
        }

        function lerp(a, b, t) {
            return a + t * (b - a);
        }

        // Infinite world-space 2D Perlin noise (does not tile or stretch across the screen)
        function perlin2D(x, y) {
            var xi = Math.floor(x);
            var yi = Math.floor(y);
            var xf = x - xi;
            var yf = y - yi;

            var x0 = xi & 255;
            var y0 = yi & 255;
            var x1 = (x0 + 1) & 255;
            var y1 = (y0 + 1) & 255;

            var u = fade(xf);
            var v = fade(yf);

            var aa = perm[perm[x0] + y0];
            var ba = perm[perm[x1] + y0];
            var ab = perm[perm[x0] + y1];
            var bb = perm[perm[x1] + y1];

            var d00 = gradX[aa] * xf + gradY[aa] * yf;
            var d10 = gradX[ba] * (xf - 1) + gradY[ba] * yf;
            var d01 = gradX[ab] * xf + gradY[ab] * (yf - 1);
            var d11 = gradX[bb] * (xf - 1) + gradY[bb] * (yf - 1);

            return lerp(lerp(d00, d10, u), lerp(d01, d11, u), v);
        }

        // 3-octave fBM in world space
        function fbm(u, v) {
            return (
                0.62 * perlin2D(u * 3, v * 3) +
                0.28 * perlin2D(u * 6, v * 6) +
                0.10 * perlin2D(u * 12, v * 12)
            );
        }

        // Fixed normalization half-range so expanding the canvas never shifts colors
        var NORM_RANGE = 0.35;
        var renderedDocW = 0;
        var renderedDocH = 0;

        function renderHeatmapCanvas(docW, docH) {
            var targetW = Math.max(renderedDocW, Math.ceil(docW));
            var targetH = Math.max(renderedDocH, Math.ceil(docH));
            if (targetW === renderedDocW && targetH === renderedDocH) return;

            renderedDocW = targetW;
            renderedDocH = targetH;

            var overscan = Math.ceil(driftRadius);
            var mapW = targetW + overscan * 2;
            var mapH = targetH + overscan * 2;

            // Render at a fixed world-pixel step (smooth bilinear upscale keeps canvas fast)
            var step = Math.max(6, Math.ceil(Math.sqrt((mapW * mapH) / 350000)));
            var cw = Math.max(2, Math.ceil(mapW / step));
            var ch = Math.max(2, Math.ceil(mapH / step));

            var canvas = document.createElement('canvas');
            canvas.width = cw;
            canvas.height = ch;
            var ctx = canvas.getContext('2d');
            if (!ctx) return;

            var img = ctx.createImageData(cw, ch);
            var pixels = img.data;
            var invScale = 1 / scale;
            var invSpan = 1 / (NORM_RANGE * 2);

            for (var py = 0; py < ch; py++) {
                var wy = py * step - overscan;
                var v = wy * invScale;
                var rowOffset = py * cw;
                for (var px = 0; px < cw; px++) {
                    var wx = px * step - overscan;
                    var u = wx * invScale;

                    var val;
                    if (warp > 0) {
                        var wxn = fbm(u + 13.7, v + 7.3);
                        var wyn = fbm(u + 29.1, v + 41.9);
                        val = fbm(u + warp * 0.22 * wxn, v + warp * 0.22 * wyn);
                    } else {
                        val = fbm(u, v);
                    }

                    var t = (val + NORM_RANGE) * invSpan;
                    if (t < 0) t = 0;
                    else if (t > 1) t = 1;
                    // Gentle S-curve so blue, purple, and pink remain rich and balanced
                    t = 0.5 + 0.5 * Math.sin((t - 0.5) * Math.PI);

                    var r, g, b;
                    if (t < 0.5) {
                        var k1 = t * 2;
                        r = lerp(cBlue[0], cPurple[0], k1);
                        g = lerp(cBlue[1], cPurple[1], k1);
                        b = lerp(cBlue[2], cPurple[2], k1);
                    } else {
                        var k2 = (t - 0.5) * 2;
                        r = lerp(cPurple[0], cPink[0], k2);
                        g = lerp(cPurple[1], cPink[1], k2);
                        b = lerp(cPurple[2], cPink[2], k2);
                    }

                    var p = (rowOffset + px) * 4;
                    pixels[p] = Math.round(r);
                    pixels[p + 1] = Math.round(g);
                    pixels[p + 2] = Math.round(b);
                    pixels[p + 3] = 255;
                }
            }

            ctx.putImageData(img, 0, 0);
            var dataUrl = canvas.toDataURL('image/png');
            root.style.setProperty('--accent-heatmap', 'url("' + dataUrl + '")');
            root.style.setProperty('--heatmap-map-w', (cw * step) + 'px');
            root.style.setProperty('--heatmap-map-h', (ch * step) + 'px');
            root.style.setProperty('--heatmap-overscan', overscan + 'px');
        }

        var ACCENT_SELECTOR = [
            'a',
            '.hero-content h1 span',
            '.info-block h3',
            '.legal-block h3',
            '.pricing-table td:last-child',
            '.info-block .availability-state',
            '.character-card',
            '.stream-card',
            '.stream-card .stream-icon',
            '.stream-card span:not(.stream-icon)',
            '.show-more-btn',
            '.carousel-toggle',
            '.cookie-btn'
        ].join(',');

        function clamp(val, min, max) {
            return val < min ? min : (val > max ? max : val);
        }

        function setElOffset(el, x, y) {
            el.style.setProperty('--el-x', clamp(x, 0, renderedDocW).toFixed(1) + 'px');
            el.style.setProperty('--el-y', clamp(y, 0, renderedDocH).toFixed(1) + 'px');
        }

        syncNavHeatmapOffsets = function() {
            if (!navPanel) return;
            var panelWidth = navPanel.offsetWidth || 280;
            var panelLeft = Math.max(0, window.innerWidth - panelWidth);
            var scrollY = window.scrollY;
            var links = navPanel.querySelectorAll('a');
            for (var k = 0; k < links.length; k++) {
                var link = links[k];
                setElOffset(link, panelLeft + link.offsetLeft, scrollY + link.offsetTop);
            }
        };

        function syncElementOffsets() {
            var scrollX = window.scrollX;
            var scrollY = window.scrollY;
            var nodes = document.querySelectorAll(ACCENT_SELECTOR);
            for (var k = 0; k < nodes.length; k++) {
                var el = nodes[k];
                if (navPanel && navPanel.contains(el)) continue;
                var rect = el.getBoundingClientRect();
                if (rect.width === 0 && rect.height === 0) continue;
                setElOffset(el, rect.left + scrollX, rect.top + scrollY);
            }
            syncNavHeatmapOffsets();
        }

        // Update moving carousel cards to their exact page position when hovered
        var carouselCards = document.querySelectorAll('.carousel-card');
        for (var c = 0; c < carouselCards.length; c++) {
            carouselCards[c].addEventListener('mouseenter', function() {
                var rect = this.getBoundingClientRect();
                setElOffset(this, rect.left + window.scrollX, rect.top + window.scrollY);
            });
        }

        function syncHeatmap() {
            var docW = Math.max(root.scrollWidth, root.clientWidth, window.innerWidth);
            var docH = Math.max(root.scrollHeight, document.body.scrollHeight, window.innerHeight);
            renderHeatmapCanvas(docW, docH);
            syncElementOffsets();
        }

        syncHeatmap();

        var resizeTimer = null;
        function scheduleSync() {
            if (resizeTimer) clearTimeout(resizeTimer);
            resizeTimer = setTimeout(syncHeatmap, 80);
        }

        window.addEventListener('resize', scheduleSync);
        window.addEventListener('load', syncHeatmap);

        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(scheduleSync).observe(document.body);
        }
    } catch (e) {
        // Pure-CSS heatmap fallback in html/css/index.css stays active
    }
})();
