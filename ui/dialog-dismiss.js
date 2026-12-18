export function dismissOnBackdrop(panel, { backdrop = panel, close = () => panel.close() } = {}) {
    function isOutside(event) {
        const bounds = panel.getBoundingClientRect();
        return event.clientX < bounds.left || event.clientX >= bounds.right ||
            event.clientY < bounds.top || event.clientY >= bounds.bottom;
    }

    let pressedOutside = false;
    let releasedOutside = false;
    backdrop.addEventListener('pointerdown', event => {
        pressedOutside = !panel.hidden && isOutside(event);
        releasedOutside = false;
    }, true);
    backdrop.addEventListener('pointerup', event => {
        releasedOutside = pressedOutside && isOutside(event);
    }, true);
    backdrop.addEventListener('pointercancel', () => { pressedOutside = releasedOutside = false; }, true);
    backdrop.addEventListener('click', event => {
        const dismiss = releasedOutside && !panel.hidden;
        pressedOutside = releasedOutside = false;
        if (!dismiss) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
    }, true);
}
