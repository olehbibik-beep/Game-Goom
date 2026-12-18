export const BALLOON_UNLOCK_EPOCH = 5;
const MAX_EXPLORATION_LEVEL = 10;

export function mapExploration(epoch) {
    const level = Math.min(MAX_EXPLORATION_LEVEL, Math.max(0, Math.floor((Number(epoch) || 0) / BALLOON_UNLOCK_EPOCH)));
    return { level, radiusX: 320 + level * 58, radiusY: 230 + level * 56 };
}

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
    return tile;
}

function makeOpening({ x, y, radiusX, radiusY }) {
    const outline = new Path2D();
    const phase = ((x * 3 + y * 7) % 31) / 5;
    for (let step = 0; step < 120; step++) {
        const angle = step * (Math.PI * 2 / 120);
        const jagged = 1 + .058 * Math.sin(7 * angle + phase) + .043 * Math.sin(17 * angle + phase * 2) +
            .025 * Math.sin(29 * angle + phase) + .011 * Math.sin(57 * angle - phase);
        const px = x + Math.cos(angle) * radiusX * jagged;
        const py = y + Math.sin(angle) * radiusY * jagged;
        if (step === 0) outline.moveTo(px, py);
        else outline.lineTo(px, py);
    }
    outline.closePath();
    return { x, y, radiusX, radiusY, outline };
}

export function createMapFog(canvas) {
    const context = canvas.getContext('2d');
    const texture = context?.createPattern(fogTexture(), 'repeat');
    let openings = [];

    return {
        setOpenings(sources) {
            openings = context ? sources.map(makeOpening) : [];
        },
        contains(x, y) {
            return !context || openings.some(opening => context.isPointInPath(opening.outline, x, y));
        },
        draw(width, height, scale, originX, originY) {
            if (!context || !width || !height || !scale) return;
            const dpi = Math.min(1.5, window.devicePixelRatio || 1);
            const pixelWidth = Math.round(width * dpi);
            const pixelHeight = Math.round(height * dpi);
            if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
            if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
            const left = -originX / scale;
            const top = -originY / scale;
            const right = left + width / scale;
            const bottom = top + height / scale;
            context.setTransform(dpi * scale, 0, 0, dpi * scale, dpi * originX, dpi * originY);
            context.fillStyle = texture || '#dfdace';
            context.fillRect(left - 1, top - 1, right - left + 2, bottom - top + 2);
            context.globalCompositeOperation = 'destination-out';
            context.fillStyle = '#000';
            context.shadowColor = 'rgb(0 0 0 / 65%)';
            context.shadowBlur = dpi * 11;
            for (const { x, y, radiusX, radiusY, outline } of openings) {
                if (x + radiusX * 1.18 < left || x - radiusX * 1.18 > right ||
                    y + radiusY * 1.18 < top || y - radiusY * 1.18 > bottom) continue;
                context.fill(outline);
            }
            context.resetTransform();
            context.globalCompositeOperation = 'source-over';
            context.shadowBlur = 0;
            context.shadowColor = 'transparent';
        }
    };
}
