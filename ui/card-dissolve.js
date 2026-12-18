function noiseGrid(columns, rows) {
    const values = Float32Array.from({ length: columns * rows }, () => Math.random());
    const smooth = value => value * value * (3 - 2 * value);
    return (x, y) => {
        const gridX = x * (columns - 1);
        const gridY = y * (rows - 1);
        const left = Math.floor(gridX);
        const top = Math.floor(gridY);
        const across = smooth(gridX - left);
        const down = smooth(gridY - top);
        const index = top * columns + left;
        const upper = values[index] + (values[index + 1] - values[index]) * across;
        const lower = values[index + columns] + (values[index + columns + 1] - values[index + columns]) * across;
        return upper + (lower - upper) * down;
    };
}

function rustPattern(width, height) {
    const patches = noiseGrid(6, 9);
    const texture = noiseGrid(21, 33);
    const points = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
        const row = y / height;
        for (let x = 0; x < width; x++) {
            const column = x / width;
            points[y * width + x] = .59 * patches(column, row) + .25 * texture(column, row) +
                .10 * Math.random() + .06 * row;
        }
    }
    return points;
}

function fadeBack(back, duration) {
    const animation = back.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: 'both' });
    return animation.finished.catch(() => {}).finally(() => animation.cancel());
}

export function dissolveCardBack(back, duration) {
    const { width, height } = back.getBoundingClientRect();
    if (!back.naturalWidth || !width || !height) return fadeBack(back, duration);

    const canvas = document.createElement('canvas');
    canvas.className = 'gate-card-erosion';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.min(240, Math.ceil(width * 1.6));
    canvas.height = Math.round(canvas.width * height / width);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return fadeBack(back, duration);

    const scale = Math.min(canvas.width / back.naturalWidth, canvas.height / back.naturalHeight);
    const imageWidth = back.naturalWidth * scale;
    const imageHeight = back.naturalHeight * scale;
    context.drawImage(back, (canvas.width - imageWidth) / 2, (canvas.height - imageHeight) / 2, imageWidth, imageHeight);
    let original;
    try {
        original = context.getImageData(0, 0, canvas.width, canvas.height).data;
    } catch {
        return fadeBack(back, duration);
    }
    const next = new ImageData(new Uint8ClampedArray(original), canvas.width, canvas.height);
    const pattern = rustPattern(canvas.width, canvas.height);
    back.after(canvas);

    return new Promise(resolve => {
        const startedAt = performance.now();
        function frame(time) {
            const progress = (time - startedAt) / duration;
            if (progress >= 1 || !canvas.isConnected) {
                canvas.remove();
                resolve();
                return;
            }
            const erosion = .04 + .92 * progress;
            for (let point = 0; point < pattern.length; point++) {
                const edge = pattern[point] - erosion;
                if (edge >= .14) continue;
                const i = point * 4;
                if (edge <= 0) {
                    next.data[i + 3] = 0;
                    continue;
                }
                const rust = 1 - edge / .14;
                const mix = .82 * rust;
                next.data[i] = original[i] * (1 - mix) + 171 * mix;
                next.data[i + 1] = original[i + 1] * (1 - mix) + 76 * mix;
                next.data[i + 2] = original[i + 2] * (1 - mix) + 36 * mix;
                next.data[i + 3] = original[i + 3] * Math.min(edge / .038, 1);
            }
            context.putImageData(next, 0, 0);
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    });
}
