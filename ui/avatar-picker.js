import { AVATAR_IMAGES } from '../game-progress.js?v=milestones-3';

export function renderAvatarPicker(container, { selected, images = AVATAR_IMAGES, onSelect, describe }) {
    const options = images.map(file => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ui-avatar-option';
        const name = (file.startsWith('boy') ? 'Мальчик ' : 'Девочка ') + file.match(/\d+/)[0];
        const bonus = describe?.(file);
        const label = bonus ? `${name}, ${bonus}` : name;
        button.setAttribute('aria-label', label);
        button.title = label;

        const image = document.createElement('img');
        image.src = file;
        image.alt = '';

        const mark = document.createElement('span');
        mark.className = 'ui-icon ui-avatar-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = 'check';
        button.append(image, mark);
        button.addEventListener('click', () => select(file));
        return { button, file };
    });

    function select(file) {
        for (const option of options) {
            const active = option.file === file;
            option.button.setAttribute('aria-pressed', String(active));
        }
        onSelect(file);
    }

    container.replaceChildren(...options.map(option => option.button));
    select(images.includes(selected) ? selected : images[0]);
}
