// avatars.js
/* ============================================================
   MINIMAL HTML5 CANVAS AVATARS, OVERLAY ICONS & STAR CELLS
   ============================================================ */

function prepHiDPICanvas(canvas) {
    var dpr = window.devicePixelRatio || 1;
    var cssSize = (canvas.clientWidth > 0)
        ? canvas.clientWidth
        : (parseInt(canvas.getAttribute('width'), 10) || 64);
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, s: cssSize };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function drawBotModeIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#e8eefc';
    ctx.fill();

    // Antenna
    ctx.strokeStyle = '#263238';
    ctx.lineWidth = Math.max(1.8, s * 0.032);
    ctx.beginPath();
    ctx.moveTo(c, s * 0.28);
    ctx.lineTo(c, s * 0.17);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c, s * 0.15, s * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = '#ef6c00';
    ctx.fill();

    // Robot head
    var rw = s * 0.54, rh = s * 0.42;
    var rx = c - rw / 2, ry = s * 0.30;
    drawRoundedRectPath(ctx, rx, ry, rw, rh, s * 0.10);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = Math.max(1.6, s * 0.03);
    ctx.strokeStyle = '#1f2933';
    ctx.stroke();

    // Ears
    ctx.fillStyle = '#1e88e5';
    ctx.fillRect(rx - s * 0.06, ry + rh * 0.28, s * 0.06, rh * 0.44);
    ctx.fillRect(rx + rw, ry + rh * 0.28, s * 0.06, rh * 0.44);

    // Eyes
    ctx.fillStyle = '#1e88e5';
    ctx.beginPath();
    ctx.arc(c - s * 0.11, ry + rh * 0.44, s * 0.048, 0, Math.PI * 2);
    ctx.arc(c + s * 0.11, ry + rh * 0.44, s * 0.048, 0, Math.PI * 2);
    ctx.fill();

    // Mouth
    ctx.strokeStyle = '#1f2933';
    ctx.lineWidth = Math.max(1.5, s * 0.025);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c - s * 0.11, ry + rh * 0.74);
    ctx.lineTo(c + s * 0.11, ry + rh * 0.74);
    ctx.stroke();
}

function drawCountIcon(canvas, count) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = count === 4 ? '#f3e5f5' : '#fff8e1';
    ctx.fill();

    var dots = count === 4
        ? [
            { x: c - s * 0.18, y: c - s * 0.18, col: '#e53935' },
            { x: c + s * 0.18, y: c - s * 0.18, col: '#1e88e5' },
            { x: c - s * 0.18, y: c + s * 0.18, col: '#fdd835' },
            { x: c + s * 0.18, y: c + s * 0.18, col: '#43a047' }
        ]
        : [
            { x: c - s * 0.19, y: c + s * 0.06, col: '#fdd835' },
            { x: c + s * 0.19, y: c - s * 0.06, col: '#1e88e5' }
        ];

    var r = count === 4 ? s * 0.13 : s * 0.16;
    dots.forEach(function(d) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
        ctx.fillStyle = d.col;
        ctx.fill();
        ctx.lineWidth = Math.max(1.4, s * 0.025);
        ctx.strokeStyle = '#1a1a1a';
        ctx.stroke();
    });
}

// Anna — minimal girl icon
function drawAnnaIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#fde8ef';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.92, s * 0.29, 0, Math.PI * 2);
    ctx.fillStyle = '#3d2820';
    ctx.fill();
    ctx.fillRect(c - s * 0.28, c * 0.92, s * 0.56, s * 0.24);

    ctx.beginPath();
    ctx.arc(c, s * 0.96, s * 0.30, Math.PI, 0);
    ctx.fillStyle = '#e56b8c';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.95, s * 0.21, 0, Math.PI * 2);
    ctx.fillStyle = '#fbdcc4';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.87, s * 0.22, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fillStyle = '#3d2820';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c + s * 0.14, c * 0.72, s * 0.04, 0, Math.PI * 2);
    ctx.fillStyle = '#ff6f91';
    ctx.fill();

    ctx.fillStyle = '#1f1f1f';
    ctx.beginPath();
    ctx.arc(c - s * 0.075, c * 0.95, s * 0.024, 0, Math.PI * 2);
    ctx.arc(c + s * 0.075, c * 0.95, s * 0.024, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 1.01, s * 0.065, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = '#1f1f1f';
    ctx.lineWidth = Math.max(1.3, s * 0.025);
    ctx.lineCap = 'round';
    ctx.stroke();
}

// Joe — minimal boy icon
function drawJoeIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#e3f2fd';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, s * 0.96, s * 0.31, Math.PI, 0);
    ctx.fillStyle = '#1e88e5';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.96, s * 0.21, 0, Math.PI * 2);
    ctx.fillStyle = '#f6d2b3';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.88, s * 0.22, Math.PI * 0.98, Math.PI * 2.02);
    ctx.lineTo(c + s * 0.18, c * 0.72);
    ctx.lineTo(c - s * 0.05, c * 0.64);
    ctx.lineTo(c - s * 0.22, c * 0.84);
    ctx.closePath();
    ctx.fillStyle = '#263238';
    ctx.fill();

    ctx.fillStyle = '#1f1f1f';
    ctx.beginPath();
    ctx.arc(c - s * 0.075, c * 0.96, s * 0.025, 0, Math.PI * 2);
    ctx.arc(c + s * 0.075, c * 0.96, s * 0.025, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(c - s * 0.06, c * 1.07);
    ctx.quadraticCurveTo(c, c * 1.13, c + s * 0.07, c * 1.05);
    ctx.strokeStyle = '#1f1f1f';
    ctx.lineWidth = Math.max(1.3, s * 0.025);
    ctx.lineCap = 'round';
    ctx.stroke();
}

// Ravi — minimal Indian man icon
function drawRaviIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3e0';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, s * 0.97, s * 0.32, Math.PI, 0);
    ctx.fillStyle = '#ef6c00';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(c - s * 0.06, s * 0.72);
    ctx.lineTo(c, s * 0.85);
    ctx.lineTo(c + s * 0.06, s * 0.72);
    ctx.strokeStyle = '#ffe0b2';
    ctx.lineWidth = Math.max(1.5, s * 0.03);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c, c * 0.95, s * 0.21, 0, Math.PI * 2);
    ctx.fillStyle = '#c68652';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.88, s * 0.22, Math.PI * 0.98, Math.PI * 2.02);
    ctx.fillStyle = '#181818';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.86, s * 0.018, 0, Math.PI * 2);
    ctx.fillStyle = '#d84315';
    ctx.fill();

    ctx.fillStyle = '#181818';
    ctx.beginPath();
    ctx.arc(c - s * 0.075, c * 0.94, s * 0.024, 0, Math.PI * 2);
    ctx.arc(c + s * 0.075, c * 0.94, s * 0.024, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(c - s * 0.085, c * 1.05);
    ctx.quadraticCurveTo(c - s * 0.03, c * 1.00, c, c * 1.04);
    ctx.quadraticCurveTo(c + s * 0.03, c * 1.00, c + s * 0.085, c * 1.05);
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = Math.max(1.8, s * 0.034);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c, c * 1.07, s * 0.045, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = '#3e2723';
    ctx.lineWidth = Math.max(1.1, s * 0.02);
    ctx.stroke();
}

// Pass & Play — minimal two-friends icon
function drawFriendsIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#e8f5e9';
    ctx.fill();

    ctx.fillStyle = '#f9a825';
    ctx.beginPath();
    ctx.arc(c - s * 0.14, s * 0.82, s * 0.19, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c - s * 0.14, s * 0.44, s * 0.125, 0, Math.PI * 2);
    ctx.fillStyle = '#fdd835';
    ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = Math.max(1.2, s * 0.022);
    ctx.stroke();

    ctx.fillStyle = '#1565c0';
    ctx.beginPath();
    ctx.arc(c + s * 0.14, s * 0.82, s * 0.19, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c + s * 0.14, s * 0.44, s * 0.125, 0, Math.PI * 2);
    ctx.fillStyle = '#1e88e5';
    ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = Math.max(1.2, s * 0.022);
    ctx.stroke();
}

function drawAvatarByPersona(canvas, persona) {
    if (!canvas) return;
    if (persona === 'anna') drawAnnaIcon(canvas);
    else if (persona === 'joe') drawJoeIcon(canvas);
    else if (persona === 'ravi') drawRaviIcon(canvas);
    else drawFriendsIcon(canvas);
}

function drawOverlayIcons() {
    drawBotModeIcon(document.getElementById('icon-mode-bot'));
    drawFriendsIcon(document.getElementById('icon-mode-pvp'));
    drawCountIcon(document.getElementById('icon-count-2'), 2);
    drawCountIcon(document.getElementById('icon-count-4'), 4);
    drawAnnaIcon(document.getElementById('icon-anna'));
    drawJoeIcon(document.getElementById('icon-joe'));
    drawRaviIcon(document.getElementById('icon-ravi'));
}

/* ============================================================
   BOARD SAFE STAR CELLS
   ============================================================ */

function drawStarShape(ctx, cx, cy, spikes, outerRadius, innerRadius) {
    var rot = (Math.PI / 2) * 3;
    var step = Math.PI / spikes;
    var x, y;

    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    for (var i = 0; i < spikes; i++) {
        x = cx + Math.cos(rot) * outerRadius;
        y = cy + Math.sin(rot) * outerRadius;
        ctx.lineTo(x, y);
        rot += step;

        x = cx + Math.cos(rot) * innerRadius;
        y = cy + Math.sin(rot) * innerRadius;
        ctx.lineTo(x, y);
        rot += step;
    }
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
}

function drawStarCanvas(canvas) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    var cx = w / 2;
    var cy = h / 2;
    var outerRadius = (Math.min(w, h) / 2) - 2;
    var innerRadius = outerRadius * 0.45;

    ctx.clearRect(0, 0, w, h);
    drawStarShape(ctx, cx, cy, 5, outerRadius, innerRadius);
    ctx.fillStyle = '#FFD700';
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#7a5f00';
    ctx.fill();
    ctx.stroke();
}

function initStarCells() {
    document.querySelectorAll('.star-canvas').forEach(drawStarCanvas);
}
