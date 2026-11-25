// Accent heatmap generator — builds a seamless, deterministic 2D noise heatmap
// from the CSS variables in html/css/index.css (--accent-blue, --accent-purple,
// --accent-pink, --accent-noise-seed, --accent-noise-warp).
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

        var cBlue = parseCssColor(styles.getPropertyValue('--accent-blue'), [96, 180, 255]);
        var cPurple = parseCssColor(styles.getPropertyValue('--accent-purple'), [179, 136, 255]);
        var cPink = parseCssColor(styles.getPropertyValue('--accent-pink'), [244, 114, 182]);

        var seedRaw = parseInt(styles.getPropertyValue('--accent-noise-seed'), 10);
        var seed = isFinite(seedRaw) ? seedRaw : 4217;

        var warpRaw = parseFloat(styles.getPropertyValue('--accent-noise-warp'));
        var warp = isFinite(warpRaw) ? Math.max(0, Math.min(2, warpRaw)) : 0.65;

        // Deterministic PRNG (Mulberry32) so the noise layout is identical every visit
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

        // Seamless periodic 2D Perlin noise (repeats cleanly every `period` cells)
        function perlin2D(x, y, period) {
            var xi = Math.floor(x);
            var yi = Math.floor(y);
            var xf = x - xi;
            var yf = y - yi;

            var x0 = ((xi % period) + period) % period;
            var y0 = ((yi % period) + period) % period;
            var x1 = (x0 + 1) % period;
            var y1 = (y0 + 1) % period;

            var u = fade(xf);
            var v = fade(yf);

            var aa = perm[perm[x0 & 255] + (y0 & 255)];
            var ba = perm[perm[x1 & 255] + (y0 & 255)];
            var ab = perm[perm[x0 & 255] + (y1 & 255)];
            var bb = perm[perm[x1 & 255] + (y1 & 255)];

            var d00 = gradX[aa] * xf + gradY[aa] * yf;
            var d10 = gradX[ba] * (xf - 1) + gradY[ba] * yf;
            var d01 = gradX[ab] * xf + gradY[ab] * (yf - 1);
            var d11 = gradX[bb] * (xf - 1) + gradY[bb] * (yf - 1);

            return lerp(lerp(d00, d10, u), lerp(d01, d11, u), v);
        }

        // 3-octave periodic fBM over unit tile [0, 1) x [0, 1)
        function fbm(u, v) {
            return (
                0.62 * perlin2D(u * 3, v * 3, 3) +
                0.28 * perlin2D(u * 6, v * 6, 6) +
                0.10 * perlin2D(u * 12, v * 12, 12)
            );
        }

        var size = 256;
        var field = new Float32Array(size * size);
        var minVal = Infinity;
        var maxVal = -Infinity;
        var x, y, idx;

        for (y = 0; y < size; y++) {
            var v = y / size;
            for (x = 0; x < size; x++) {
                var u = x / size;
                var val;
                if (warp > 0) {
                    var wx = fbm(u + 0.31, v + 0.17);
                    var wy = fbm(u + 0.73, v + 0.61);
                    val = fbm(u + warp * 0.22 * wx, v + warp * 0.22 * wy);
                } else {
                    val = fbm(u, v);
                }
                idx = y * size + x;
                field[idx] = val;
                if (val < minVal) minVal = val;
                if (val > maxVal) maxVal = val;
            }
        }

        var range = maxVal - minVal || 1;
        var canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;

        var img = ctx.createImageData(size, size);
        var pixels = img.data;

        for (idx = 0; idx < field.length; idx++) {
            var t = (field[idx] - minVal) / range;
            // Gentle S-curve so blue, purple, and pink each occupy rich, balanced regions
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

            var p = idx * 4;
            pixels[p] = Math.round(r);
            pixels[p + 1] = Math.round(g);
            pixels[p + 2] = Math.round(b);
            pixels[p + 3] = 255;
        }

        ctx.putImageData(img, 0, 0);
        var dataUrl = canvas.toDataURL('image/png');
        root.style.setProperty('--accent-heatmap', 'url("' + dataUrl + '")');
    } catch (e) {
        // Pure-CSS heatmap fallback in html/css/index.css stays active
    }
})();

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

function openNav() {
    hamburger.classList.add('active');
    navPanel.classList.add('open');
    navOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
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
    var cards = Array.from(carouselTrack.children);
    cards.forEach(function (c) { carouselTrack.appendChild(c.cloneNode(true)); });

    var toggle = document.getElementById('carouselToggle');
    if (toggle) {
        toggle.addEventListener('click', function () {
            var paused = carouselTrack.style.animationPlayState === 'paused';
            carouselTrack.style.animationPlayState = paused ? 'running' : 'paused';
            toggle.textContent = paused ? '\u23F8' : '\u25B6';
        });
    }
}
