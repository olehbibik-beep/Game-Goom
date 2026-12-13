let noticeNumber = 0;

export function showNotice(message, { title = 'Сообщение', confirmLabel = 'Понятно', cancelLabel } = {}) {
    const dialog = document.createElement('dialog');
    const headingId = 'notice-heading-' + ++noticeNumber;
    const messageId = 'notice-message-' + noticeNumber;
    dialog.className = 'ui-native-dialog';
    dialog.setAttribute('aria-labelledby', headingId);
    dialog.setAttribute('aria-describedby', messageId);
    dialog.innerHTML = `
        <div class="ui-dialog-heading">
            <span class="ui-dialog-symbol"><span class="ui-icon" aria-hidden="true">flag</span></span>
            <h2></h2>
        </div>
        <form class="ui-native-content" method="dialog">
            <p></p>
            <div class="ui-native-actions"></div>
        </form>`;
    const heading = dialog.querySelector('h2');
    heading.id = headingId;
    heading.textContent = title;
    const description = dialog.querySelector('p');
    description.id = messageId;
    description.textContent = message;

    const actions = dialog.querySelector('.ui-native-actions');
    const confirm = document.createElement('button');
    confirm.className = 'ui-button ui-button-primary';
    confirm.value = 'confirm';
    confirm.textContent = confirmLabel;
    if (cancelLabel) {
        const cancel = document.createElement('button');
        cancel.className = 'ui-button';
        cancel.textContent = cancelLabel;
        cancel.autofocus = true;
        actions.append(cancel);
    }
    actions.append(confirm);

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
