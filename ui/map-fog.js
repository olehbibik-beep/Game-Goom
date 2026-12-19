export { BALLOON_UNLOCK_EPOCH, mapExploration } from '../game-progress.js?v=veyra-people-1';

function repeatingNoise(size) {
    const samples = Float32Array.from({ length: size * size }, (_, index) => {
        const value = Math.sin((index + size * 19) * 541.73) * 43758.5453;
        return value - Math.floor(value);
    });
    const smooth = value => value * value * (3 - 2 * value);
    return (x, y) => {
        const u = x * size;
        const v = y * size;
        const left = Math.floor(u);
        const top = Math.floor(v);
        const fx = smooth(u - left);
        const fy = smooth(v - top);
        const right = (left + 1) % size;
        const bottom = (top + 1) % size;
        const a = samples[top * size + left] * (1 - fx) + samples[top * size + right] * fx;
        const b = samples[bottom * size + left] * (1 - fx) + samples[bottom * size + right] * fx;
        return a * (1 - fy) + b * fy;
    };
}

function drawFogNotation(context, x, y, angle, formula) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.strokeStyle = 'rgb(255 254 246 / 64%)';
    context.fillStyle = 'rgb(255 254 246 / 75%)';
    context.lineWidth = 1.15;
    context.beginPath();
    context.ellipse(0, 0, 31, 16, -.25, 0, 2 * Math.PI);
    context.moveTo(15, 0);
    context.arc(0, 0, 15, 0, 2 * Math.PI);
    context.moveTo(-34, 0);
    context.lineTo(42, 0);
    context.moveTo(0, -26);
    context.lineTo(0, 27);
    context.moveTo(-23, 16);
    context.lineTo(24, -23);
    context.lineTo(47, -23);
    context.stroke();
    for (const [dotX, dotY] of [[-30, 0], [24, -23], [31, 4], [40, -8], [-12, 21]]) {
        context.beginPath();
        context.arc(dotX, dotY, 1.9, 0, 2 * Math.PI);
        context.fill();
    }
    context.font = '13px Georgia, serif';
    context.fillText(formula, 12, 34);
    context.restore();
}

function fogTexture() {
    const tile = document.createElement('canvas');
    const size = 320;
    tile.width = tile.height = size;
    const context = tile.getContext('2d');
    const texture = context.createImageData(size, size);
    const clouds = repeatingNoise(4);
    const grain = repeatingNoise(15);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const broad = clouds(x / size, y / size);
            const fine = grain(x / size, y / size);
            const light = (broad - .5) * 34 + (fine - .5) * 12;
            const i = (y * size + x) * 4;
            texture.data[i] = 220 + light + 4 * fine;
            texture.data[i + 1] = 217 + light;
            texture.data[i + 2] = 207 + light - 4 * fine;
            texture.data[i + 3] = 255;
        }
    }
    context.putImageData(texture, 0, 0);
    drawFogNotation(context, 70, 67, -.18, 's = rθ');
    drawFogNotation(context, 225, 141, .12, 'T = 2π / ω');
    drawFogNotation(context, 96, 246, -.12, 'r² = x² + y²');
    return tile;
}

function edgeNoise(count, phase) {
    const samples = Float32Array.from({ length: count }, (_, index) => {
        const sample = Math.sin((index + 1) * 127.1 + phase * 311.7) * 43758.5453;
        return (sample - Math.floor(sample)) * 2 - 1;
    });
    return progress => {
        const position = progress * count;
        const index = Math.floor(position);
        const fraction = position - index;
        const blend = fraction * fraction * (3 - 2 * fraction);
        return samples[index] * (1 - blend) + samples[(index + 1) % count] * blend;
    };
}

function erodedOval(x, y, radiusX, radiusY, rotation, phase, warp = () => 0) {
    const outline = new Path2D();
    const across = Math.cos(rotation);
    const down = Math.sin(rotation);
    const circumference = Math.PI * Math.hypot(radiusX, radiusY) * Math.SQRT2;
    const creases = edgeNoise(Math.ceil(circumference / 27), phase - .4);
    const tears = edgeNoise(Math.ceil(circumference / 9), phase);
    const fibers = edgeNoise(Math.ceil(circumference / 3.6), phase + .6);
    const steps = Math.ceil(circumference / 1.8);
    for (let step = 0; step < steps; step++) {
        const progress = step / steps;
        const angle = progress * Math.PI * 2;
        const shape = 1 + .023 * Math.sin(6 * angle + phase) + .015 * Math.sin(13 * angle - phase) +
            .009 * Math.sin(23 * angle + phase);
        const edge = 9 * creases(progress) + 7 * tears(progress) + 3.2 * fibers(progress) + warp(angle);
        const dx = Math.cos(angle) * (radiusX * shape + edge);
        const dy = Math.sin(angle) * (radiusY * shape + edge);
        const px = x + dx * across - dy * down;
        const py = y + dx * down + dy * across;
        if (step === 0) outline.moveTo(px, py);
        else outline.lineTo(px, py);
    }
    outline.closePath();
    return outline;
}

function makeOpening({ x, y, radiusX, radiusY, rotation = -.19 }) {
    const phase = ((x * 3 + y * 7) % 31) / 5;
    const outline = erodedOval(x, y, radiusX + 30, radiusY + 26, rotation, phase);
    const fold = angle => 24 * Math.sin(2 * angle + phase) + 16 * Math.cos(3 * angle - phase) +
        9 * Math.sin(5 * angle + 2 * phase);
    const underlay = erodedOval(x + 9, y + 8, radiusX + 4, radiusY + 2, rotation - .045, phase + 2.1, fold);
    const reachX = radiusX * 1.05 + 98;
    const reachY = radiusY * 1.05 + 98;
    const extentX = Math.hypot(reachX * Math.cos(rotation), reachY * Math.sin(rotation)) + 8;
    const extentY = Math.hypot(reachX * Math.sin(rotation), reachY * Math.cos(rotation)) + 13;
    return { x, y, outline, underlay, extentX, extentY };
}

export function createMapFog(canvas) {
    const context = canvas.getContext('2d');
    const paper = document.createElement('canvas');
    const paperContext = paper.getContext('2d');
    const texture = paperContext?.createPattern(fogTexture(), 'repeat');
    let openings = new Map();

    return {
        setOpenings(sources) {
            if (!context) return;
            const next = new Map();
            for (const source of sources) {
                const key = [source.x, source.y, source.radiusX, source.radiusY, source.rotation].join(',');
                next.set(key, openings.get(key) ?? makeOpening(source));
            }
            openings = next;
        },
        contains(x, y) {
            if (!context) return true;
            for (const opening of openings.values()) {
                if (Math.abs(x - opening.x) < opening.extentX && Math.abs(y - opening.y) < opening.extentY &&
                    context.isPointInPath(opening.outline, x, y)) return true;
            }
            return false;
        },
        draw(width, height, scale, originX, originY) {
            if (!context || !paperContext || !width || !height || !scale) return;
            const dpi = Math.min(1.5, window.devicePixelRatio || 1);
            const pixelWidth = Math.round(width * dpi);
            const pixelHeight = Math.round(height * dpi);
            if (canvas.width !== pixelWidth) canvas.width = paper.width = pixelWidth;
            if (canvas.height !== pixelHeight) canvas.height = paper.height = pixelHeight;
            const left = -originX / scale;
            const top = -originY / scale;
            const right = left + width / scale;
            const bottom = top + height / scale;
            const transform = [dpi * scale, 0, 0, dpi * scale, dpi * originX, dpi * originY];
            const bounds = [left - 1, top - 1, right - left + 2, bottom - top + 2];
            const visible = [...openings.values()].filter(({ x, y, extentX, extentY }) => x + extentX >= left &&
                x - extentX <= right && y + extentY >= top && y - extentY <= bottom);
            const lowerLayer = new Path2D();
            const upperEdge = new Path2D();
            for (const { underlay, outline } of visible) {
                lowerLayer.addPath(underlay);
                upperEdge.addPath(outline);
            }
            context.clearRect(0, 0, pixelWidth, pixelHeight);
            context.setTransform(...transform);
            context.fillStyle = 'rgb(122 119 110 / 64%)';
            context.fillRect(...bounds);
            context.globalCompositeOperation = 'destination-out';
            context.fillStyle = '#000';
            context.filter = `blur(${dpi * 1.4}px)`;
            context.fill(lowerLayer);
            context.globalCompositeOperation = 'source-atop';
            context.strokeStyle = 'rgb(46 44 38 / 34%)';
            context.lineJoin = 'round';
            context.lineWidth = 6 / scale;
            context.stroke(lowerLayer);

            context.globalCompositeOperation = 'source-over';
            context.filter = 'none';
            context.resetTransform();

            paperContext.setTransform(...transform);
            paperContext.fillStyle = texture || '#dfdace';
            paperContext.fillRect(...bounds);
            paperContext.globalCompositeOperation = 'destination-out';
            paperContext.fillStyle = '#000';
            paperContext.fill(upperEdge);
            paperContext.globalCompositeOperation = 'source-atop';
            paperContext.strokeStyle = 'rgb(255 253 244 / 62%)';
            paperContext.lineJoin = 'round';
            paperContext.lineWidth = 3 / scale;
            paperContext.stroke(upperEdge);
            paperContext.globalCompositeOperation = 'source-over';
            context.filter = `drop-shadow(0 ${dpi * 3}px ${dpi * 4}px rgb(57 52 43 / 47%))`;
            context.drawImage(paper, 0, 0);
            context.filter = 'none';
        }
    };
}
