import { dismissOnBackdrop } from './dialog-dismiss.js?v=veyra-dialogs-1';

let noticeNumber = 0;

export function showNotice(message, { title, actionLabel, danger = false } = {}) {
    const dialog = document.createElement('dialog');
    const headingId = 'notice-heading-' + ++noticeNumber;
    const messageId = 'notice-message-' + noticeNumber;
    dialog.className = 'ui-native-dialog';
    dialog.setAttribute('aria-describedby', messageId);
    dialog.innerHTML = `
        <div class="ui-dialog-heading">
            <h2></h2>
        </div>
        <form class="ui-native-content" method="dialog">
            <p tabindex="-1" autofocus></p>
        </form>`;
    const heading = dialog.querySelector('h2');
    heading.id = headingId;
    if (title) {
        heading.textContent = title;
        dialog.setAttribute('aria-labelledby', headingId);
    } else {
        heading.parentElement.remove();
        dialog.setAttribute('aria-label', 'Сообщение');
    }
    const description = dialog.querySelector('p');
    description.id = messageId;
    description.textContent = message;

    if (actionLabel) {
        const actions = document.createElement('div');
        actions.className = 'ui-native-actions';
        const action = document.createElement('button');
        action.type = 'submit';
        action.className = `ui-button ${danger ? 'ui-button-danger' : 'ui-button-primary'}`;
        action.value = 'confirm';
        action.textContent = actionLabel;
        actions.append(action);
        dialog.querySelector('form').append(actions);
    }
    dismissOnBackdrop(dialog);

    return new Promise(resolve => {
        const previousFocus = document.activeElement;
        dialog.addEventListener('close', () => {
            const confirmed = dialog.returnValue === 'confirm';
            dialog.remove();
            if (previousFocus?.isConnected) previousFocus.focus();
            resolve(confirmed);
        }, { once: true });
        document.body.append(dialog);
        dialog.showModal();
    });
}
