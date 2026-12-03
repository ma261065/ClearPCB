import { ModalManager } from '../../core/ModalManager.js';

let modalCounter = 0;

/**
 * @typedef {boolean|'discard'} ModalResult
 * @typedef {{ title?: string, message?: string, contentEl?: HTMLElement|null, okText?: string, cancelText?: string, discardText?: string, showCancel?: boolean, showClose?: boolean, escapeResult?: ModalResult }} BuildModalOptions
 * @typedef {{ overlay: HTMLDivElement, modal: HTMLDivElement, okBtn: HTMLButtonElement, cancelBtn: HTMLButtonElement|null, close: (result: ModalResult) => void, setResolver: (resolver: (result: ModalResult) => void) => void, modalId: string }} BuiltModal
 * @typedef {{ title?: string, okText?: string }} AlertOptions
 * @typedef {{ title?: string, okText?: string, cancelText?: string, defaultCancel?: boolean, showClose?: boolean, escapeResult?: boolean }} ConfirmOptions
 * @typedef {{ title?: string, okText?: string, cancelText?: string, placeholder?: string, defaultValue?: string }} PromptOptions
 */

/**
 * @param {BuildModalOptions} options
 * @returns {BuiltModal}
 */
function buildModal({ title, message, contentEl = null, okText, cancelText, discardText, showCancel = false, showClose = false, escapeResult = false }) {
    const overlay = document.createElement('div');
    overlay.className = 'app-modal-overlay';
    overlay.tabIndex = 0;

    const modal = document.createElement('div');
    modal.className = 'app-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    if (title) {
        const headerEl = document.createElement('div');
        headerEl.className = 'app-modal-header';
        const titleEl = document.createElement('div');
        titleEl.className = 'app-modal-title';
        titleEl.textContent = title;
        headerEl.appendChild(titleEl);
        if (showClose) {
            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'app-modal-close';
            closeBtn.textContent = 'X';
            closeBtn.title = 'Close without deleting the autosave';
            closeBtn.setAttribute('aria-label', 'Close without deleting the autosave');
            closeBtn.addEventListener('click', () => close(escapeResult));
            headerEl.appendChild(closeBtn);
        }
        modal.appendChild(headerEl);
    }

    if (message) {
        const msgEl = document.createElement('div');
        msgEl.className = 'app-modal-message';
        if (message.includes('Faulty source:')) {
            modal.classList.add('app-modal-diagnostic');
            msgEl.classList.add('app-modal-message-diagnostic');
        }
        msgEl.textContent = message;
        modal.appendChild(msgEl);
    }

    if (contentEl) {
        modal.appendChild(contentEl);
    }

    const actions = document.createElement('div');
    actions.className = 'app-modal-actions';

    let cancelBtn = null;
    if (showCancel) {
        cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'app-modal-btn app-modal-cancel';
        cancelBtn.textContent = cancelText || 'Cancel';
        actions.appendChild(cancelBtn);
        cancelBtn.addEventListener('click', () => close(false));
    }

    if (discardText) {
        const discardBtn = document.createElement('button');
        discardBtn.type = 'button';
        discardBtn.className = 'app-modal-btn';
        discardBtn.textContent = discardText;
        actions.appendChild(discardBtn);
        discardBtn.addEventListener('click', () => close('discard'));
    }

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'app-modal-btn app-modal-ok';
    okBtn.textContent = okText || 'OK';
    actions.appendChild(okBtn);
    okBtn.addEventListener('click', () => close(true));

    modal.appendChild(actions);
    overlay.appendChild(modal);

    /** @type {((result: ModalResult) => void)|null} */
    let resolvePromise = null;
    const modalId = `modal_${++modalCounter}`;

    /** @returns {HTMLElement[]} */
    const focusables = () => {
        return Array.from(modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
            .filter(el => el instanceof HTMLElement);
    };

    /** @param {ModalResult} result */
    const close = (result) => {
        ModalManager.pop(modalId);
        document.removeEventListener('keydown', handleKeyDown, true);
        document.removeEventListener('keypress', swallowKeyEvent, true);
        document.removeEventListener('keyup', swallowKeyEvent, true);
        overlay.remove();
        if (resolvePromise) resolvePromise(result);
    };

    overlay.addEventListener('contextmenu', (/** @type {MouseEvent} */ e) => e.preventDefault());
    overlay.addEventListener('mousedown', (/** @type {MouseEvent} */ e) => {
        if (e.target === overlay) e.preventDefault();
    });
    /** @param {KeyboardEvent} e */
    const handleKeyDown = (e) => {
        e.stopImmediatePropagation();
        const target = e.target;
        const isTypingTarget = target instanceof HTMLInputElement
            || target instanceof HTMLTextAreaElement
            || target instanceof HTMLSelectElement;
        const hasInput = !!modal.querySelector('input, textarea, select');
        const key = e.key.toLowerCase();

        if (e.key === 'Tab') {
            const items = focusables();
            if (!items.length) return;
            const first = items[0];
            const last = items[items.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
            return;
        }

        if (!isTypingTarget) {
            e.preventDefault();
        }

        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const buttons = Array.from(modal.querySelectorAll('.app-modal-btn'))
                .filter(el => el instanceof HTMLElement);
            if (buttons.length > 0) {
                const list = buttons;
                const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                const idx = Math.max(0, list.indexOf(current || list[0]));
                const dir = e.key === 'ArrowRight' ? 1 : -1;
                const next = (idx + dir + list.length) % list.length;
                list[next].focus();
            }
            return;
        }

        if (e.key === 'Escape') {
            close(escapeResult);
            return;
        }

        if (showCancel && !discardText && (key === 'y' || key === 'n')) {
            close(key === 'y');
            return;
        }

        if (e.key === 'Enter') {
            const active = document.activeElement;
            if (active instanceof HTMLButtonElement && modal.contains(active)) {
                active.click();
                return;
            }
            close(true);
            return;
        }

        if (e.key === ' ') {
            if (!hasInput) {
                const active = document.activeElement;
                if (active instanceof HTMLButtonElement && modal.contains(active)) {
                    active.click();
                    return;
                }
                close(true);
            }
        }
    };

    /** @param {KeyboardEvent} e */
    const swallowKeyEvent = (e) => {
        e.stopImmediatePropagation();
        const target = e.target;
        const isTypingTarget = target instanceof HTMLInputElement
            || target instanceof HTMLTextAreaElement
            || target instanceof HTMLSelectElement;
        if (!isTypingTarget) e.preventDefault();
    };

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('keypress', swallowKeyEvent, true);
    document.addEventListener('keyup', swallowKeyEvent, true);
    overlay.addEventListener('keydown', handleKeyDown);
    overlay.addEventListener('focusin', (/** @type {FocusEvent} */ e) => {
        if (e.target instanceof Node && !modal.contains(e.target)) {
            const items = focusables();
            if (items.length) items[0].focus();
        }
    });

    return {
        overlay,
        modal,
        okBtn,
        cancelBtn,
        close,
        /** @param {(result: ModalResult) => void} resolver */
        setResolver(resolver) { resolvePromise = resolver; },
        modalId
    };
}

/**
 * @param {string} message
 * @param {AlertOptions} [options]
 * @returns {Promise<void>}
 */
export function showAlert(message, options = {}) {
    const { title = 'Notice', okText = 'OK' } = options;
    return new Promise((/** @type {() => void} */ resolve) => {
        const modal = buildModal({ title, message, okText, showCancel: false });
        modal.setResolver(() => resolve());
        document.body.appendChild(modal.overlay);
        ModalManager.push(modal.modalId, () => modal.close(false));
        setTimeout(() => modal.okBtn.focus(), 0);
    });
}

/**
 * @param {string} message
 * @param {ConfirmOptions} [options]
 * @returns {Promise<boolean>}
 */
export function showConfirm(message, options = {}) {
    const { title = 'Confirm', okText = 'OK', cancelText = 'Cancel', defaultCancel = false, showClose = false, escapeResult = false } = options;
    return new Promise((resolve) => {
        const modal = buildModal({ title, message, okText, cancelText, showCancel: true, showClose, escapeResult });
        modal.setResolver(result => resolve(result === true));
        document.body.appendChild(modal.overlay);
        ModalManager.push(modal.modalId, () => modal.close(escapeResult));
        setTimeout(() => {
            const target = defaultCancel && modal.cancelBtn ? modal.cancelBtn : modal.okBtn;
            target?.focus();
        }, 0);
    });
}

/**
 * @param {string} message
 * @returns {Promise<'save'|'discard'|'cancel'>}
 */
export function showSaveChanges(message) {
    return new Promise(resolve => {
        const modal = buildModal({ title: 'Unsaved Changes', message, okText: 'Save',
            cancelText: 'Cancel', discardText: "Don't Save", showCancel: true });
        modal.setResolver(result => resolve(result === true ? 'save' : result === 'discard' ? 'discard' : 'cancel'));
        document.body.appendChild(modal.overlay);
        ModalManager.push(modal.modalId, () => modal.close(false));
        setTimeout(() => modal.cancelBtn?.focus(), 0);
    });
}

/**
 * @param {string} message
 * @param {PromptOptions} [options]
 * @returns {Promise<string|null>}
 */
export function showPrompt(message, options = {}) {
    const {
        title = 'Input',
        okText = 'OK',
        cancelText = 'Cancel',
        placeholder = '',
        defaultValue = ''
    } = options;

    return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'app-modal-input';
        input.placeholder = placeholder;
        input.value = defaultValue;

        const modal = buildModal({ title, message, okText, cancelText, showCancel: true, contentEl: input });
        modal.setResolver((result) => {
            resolve(result ? input.value : null);
        });

        document.body.appendChild(modal.overlay);
        ModalManager.push(modal.modalId, () => modal.close(false));
        setTimeout(() => input.focus(), 0);
    });
}
