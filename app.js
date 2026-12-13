console.log("APP.JS NUEVO AC EDUNITY CARGADO");
console.log("VERSIÓN GROQ ACTIVA");

/* ============================================
   AC Edunity - LÓGICA PRINCIPAL
   JavaScript puro - Funcionalidades SPA
   ============================================ */

// ============================================
// ESTADO GLOBAL
// ============================================

let currentUser = null;
let currentSection = 'dashboard';
let isDarkTheme = !localStorage.getItem('theme') || localStorage.getItem('theme') === 'dark';
let isTabletOrSmaller = window.innerWidth <= 768;
let calendarViewDate = new Date();
let sidebarCollapsed = localStorage.getItem('sidebarCollapsed') === 'true';
const INTERFACE_SOUND_STORAGE_KEY = 'ac_interface_sounds_enabled';
const INTERFACE_SOUND_SRC = 'assets/click.mp3';
let interfaceSoundsEnabled = true;
let interfaceSoundAudio = null;
let lastInterfaceSoundAt = 0;
let lastInterfaceErrorAt = 0;
const interfacePointerStart = new WeakMap();

// Datos simulados de usuarios. En el futuro esto puede conectarse con Supabase.
const defaultUsers = {
    'adrian@example.com': {
        password: 'password123',
        name: 'Adrian Maximiliano Chito Vargas'
    },
    'test@example.com': {
        password: 'test123',
        name: 'Usuario Prueba'
    }
};

function getUsers() {
    const storedUsers = localStorage.getItem('simulatedUsers');
    if (!storedUsers) return { ...defaultUsers };

    try {
        return { ...defaultUsers, ...JSON.parse(storedUsers) };
    } catch (error) {
        localStorage.removeItem('simulatedUsers');
        return { ...defaultUsers };
    }
}

function saveUsers(users) {
    localStorage.setItem('simulatedUsers', JSON.stringify(users));
}

function getPublicUser(email, userRecord = {}) {
    const { password, ...publicData } = userRecord;
    return { email, ...publicData };
}

// Mensajes visuales propios de AC Edunity. Evitan ventanas nativas del navegador.
let toastTimeout = null;

function notify(message, type = 'info') {
    if (type === 'error') {
        lastInterfaceErrorAt = performance.now();
    }

    let toast = document.getElementById('app-toast');

    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'app-toast';
        toast.className = 'app-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.className = `app-toast ${type} show`;

    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
        toast.classList.remove('show');
    }, 3200);
}

function showToast(message, type = 'info') {
    notify(message, type);
}

function initInterfaceSound() {
    if (interfaceSoundAudio) return interfaceSoundAudio;
    interfaceSoundAudio = new Audio(INTERFACE_SOUND_SRC);
    interfaceSoundAudio.preload = 'auto';
    interfaceSoundAudio.volume = 0.17;
    interfaceSoundAudio.load();
    return interfaceSoundAudio;
}

function updateInterfaceSoundControls() {
    document.querySelectorAll('[data-interface-sound-toggle]').forEach(input => {
        input.checked = interfaceSoundsEnabled;
        input.setAttribute('aria-checked', String(interfaceSoundsEnabled));
    });
    document.body.classList.toggle('interface-sounds-off', !interfaceSoundsEnabled);
}

function applyInterfaceSoundPreference(enabled, { persistLocal = true } = {}) {
    interfaceSoundsEnabled = enabled !== false;
    if (persistLocal) {
        localStorage.setItem(INTERFACE_SOUND_STORAGE_KEY, interfaceSoundsEnabled ? 'true' : 'false');
    }
    updateInterfaceSoundControls();
}

async function persistInterfaceSoundPreference(enabled) {
    try {
        const sb = getSupabaseClient();
        const { data, error } = await sb.auth.getUser();
        if (error || !data?.user) return;

        await sb.auth.updateUser({
            data: {
                ...(data.user.user_metadata || {}),
                interface_sounds_enabled: enabled
            }
        });
    } catch (error) {
        console.warn('[UI SOUND] No se pudo guardar la preferencia remota:', error);
    }
}

function loadInterfaceSoundPreferenceFromUser(user) {
    const remoteValue = user?.user_metadata?.interface_sounds_enabled;
    if (typeof remoteValue === 'boolean') {
        applyInterfaceSoundPreference(remoteValue);
        return;
    }
    applyInterfaceSoundPreference(localStorage.getItem(INTERFACE_SOUND_STORAGE_KEY) !== 'false', { persistLocal: false });
}

function playInterfaceSound() {
    if (!interfaceSoundsEnabled) return;

    const now = performance.now();
    if (now - lastInterfaceSoundAt < 180) return;
    if (now - lastInterfaceErrorAt < 140) return;

    const audio = initInterfaceSound();
    lastInterfaceSoundAt = now;
    audio.pause();
    audio.currentTime = 0;
    audio.volume = 0.17;
    const playPromise = audio.play();
    if (playPromise?.catch) {
        playPromise.catch(() => {});
    }
}

function animateInterfacePress(target) {
    if (!target || target.classList.contains('ui-press-feedback')) return;
    target.classList.add('ui-press-feedback');
    window.setTimeout(() => target.classList.remove('ui-press-feedback'), 170);
}

function isDisabledActionTarget(target) {
    return !!target?.closest?.('button:disabled, [aria-disabled="true"], .disabled, [disabled]');
}

function getInterfaceActionTarget(event) {
    const target = event.target?.closest?.('button, a, [role="button"], input[type="button"], input[type="submit"]');
    if (!target || isDisabledActionTarget(target)) return null;
    if (target.closest('.google-tools-sidebar')) return null;
    return target;
}

function shouldSkipInterfaceClickSound(event, target) {
    if (!target) return true;
    if (event.detail && event.detail > 1) return true;

    const startedAt = interfacePointerStart.get(target);
    if (startedAt && performance.now() - startedAt > 650) return true;

    const form = target.closest('form');
    if (form && !form.checkValidity()) return true;
    if (form && form.closest('#login-page, #register-page, .password-modal')) return true;
    if (target.type === 'submit') return true;

    return false;
}

function bindInterfaceSoundEvents() {
    if (document.body.dataset.interfaceSoundsBound === 'true') return;
    document.body.dataset.interfaceSoundsBound = 'true';

    document.addEventListener('pointerdown', event => {
        const target = getInterfaceActionTarget(event);
        if (target) interfacePointerStart.set(target, performance.now());
    }, { passive: true });

    document.addEventListener('click', event => {
        const target = getInterfaceActionTarget(event);
        if (shouldSkipInterfaceClickSound(event, target)) return;
        if (performance.now() - lastInterfaceErrorAt < 140) return;
        animateInterfacePress(target);
        playInterfaceSound();
    });

    document.addEventListener('submit', event => {
        const form = event.target;
        if (!form || !form.checkValidity()) return;
        if (form.closest('#login-page, #register-page, .password-modal')) return;
        window.setTimeout(() => {
            if (performance.now() - lastInterfaceErrorAt < 220) return;
            playInterfaceSound();
        }, 0);
    }, true);
}

function toggleInterfaceSounds(enabled) {
    applyInterfaceSoundPreference(Boolean(enabled));
    persistInterfaceSoundPreference(interfaceSoundsEnabled);
    if (interfaceSoundsEnabled) {
        playInterfaceSound();
        notify('Sonidos de interfaz activados.', 'success');
    } else {
        notify('Sonidos de interfaz desactivados.', 'info');
    }
}

function getPasswordToggleInput(toggle) {
    const shell = toggle?.closest('.auth-input-shell, .register-input-shell, .password-field-shell');
    return shell?.querySelector('input[type="password"], input[type="text"]') || null;
}

function handlePasswordTogglePointerDown(event) {
    const toggle = event.target.closest?.('[data-password-toggle]');
    if (toggle) event.preventDefault();
}

function handlePasswordToggleClick(event) {
    const toggle = event.target.closest?.('[data-password-toggle]');
    if (!toggle) return;

    const input = getPasswordToggleInput(toggle);
    if (!input) return;

    const wasHidden = input.type === 'password';
    const selectionStart = input.selectionStart;
    const selectionEnd = input.selectionEnd;

    input.type = wasHidden ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(wasHidden));
    toggle.setAttribute('aria-label', wasHidden ? 'Ocultar contraseña' : 'Mostrar contraseña');

    if (document.activeElement === input && selectionStart !== null && selectionEnd !== null) {
        input.setSelectionRange(selectionStart, selectionEnd);
    }
}

function handlePasswordToggleKeyDown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const toggle = event.target.closest?.('[data-password-toggle]');
    if (!toggle) return;

    event.preventDefault();
    toggle.click();
}

document.addEventListener('pointerdown', handlePasswordTogglePointerDown, true);
document.addEventListener('click', handlePasswordToggleClick);
document.addEventListener('keydown', handlePasswordToggleKeyDown);

function setAuthMessage(pageId, message, type = 'error', action = null) {
    const page = document.getElementById(`${pageId}-page`);
    const card = page ? page.querySelector('.auth-card') : null;
    if (!card) {
        notify(message, type);
        return;
    }

    let messageBox = card.querySelector('.auth-message');
    if (!messageBox) {
        messageBox = document.createElement('div');
        messageBox.className = 'auth-message';
        messageBox.setAttribute('role', 'status');
        card.appendChild(messageBox);
    }

    messageBox.textContent = message;
    messageBox.className = `auth-message ${type}`;

    const actions = Array.isArray(action) ? action : (action ? [action] : []);
    actions
        .filter(item => item?.label && typeof item.onClick === 'function')
        .forEach((item, index) => {
            const actionButton = document.createElement('button');
            actionButton.type = 'button';
            actionButton.className = 'btn-secondary btn-small';
            actionButton.textContent = item.label;
            actionButton.addEventListener('click', item.onClick);
            messageBox.appendChild(index === 0 ? document.createElement('br') : document.createTextNode(' '));
            messageBox.appendChild(actionButton);
        });
}

function clearAuthMessages() {
    document.querySelectorAll('.auth-message').forEach(message => message.remove());
}

function translateSupabaseError(message = '') {
    const text = String(message || '').toLowerCase();

    if (text.includes('user already registered') || text.includes('already registered') || text.includes('already exists') || text.includes('email exists')) {
        return 'Este correo ya está registrado. Inicia sesión o usa otro correo.';
    }

    if (text.includes('rate limit') || text.includes('too many requests') || text.includes('over_email_send_rate_limit') || text.includes('email rate limit') || text.includes('for security purposes')) {
        return 'Se alcanzó el límite de intentos. Espera unos minutos e intenta otra vez.';
    }

    if (text.includes('invalid login credentials') || text.includes('invalid credentials') || text.includes('invalid email or password')) {
        return 'Correo o contraseña incorrectos.';
    }

    if (text.includes('email not confirmed') || text.includes('not confirmed')) {
        return 'Debes confirmar tu correo antes de iniciar sesión.';
    }

    if (text.includes('password should be at least') || text.includes('weak password')) {
        return 'La contraseña debe tener al menos 6 caracteres.';
    }

    if (text.includes('invalid email')) {
        return 'Escribe un correo válido.';
    }

    if (text.includes('failed to fetch') || text.includes('network') || text.includes('fetch')) {
        return 'No se pudo conectar con Supabase. Revisa tu conexión e intenta otra vez.';
    }

    return 'No se pudo completar la acción. Revisa los datos e intenta otra vez.';
}

function isAlreadyRegisteredError(message = '') {
    return translateSupabaseError(message) === 'Este correo ya está registrado. Inicia sesión o usa otro correo.';
}

async function showLoginWithEmail(email = '') {
    await showLogin();
    if (document.getElementById('session-choice-modal')) return;
    const loginEmail = document.getElementById('login-email');
    if (loginEmail) {
        loginEmail.value = email;
        const password = document.getElementById('login-password');
        if (password) password.focus();
    }
}

function bindAuthForms() {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const logoutBtn = document.getElementById('logoutBtn');
    const recoveryResultPage = document.getElementById('password-recovery-result-page');

    if (loginForm && !loginForm.dataset.supabaseBound) {
        loginForm.dataset.supabaseBound = 'true';
        loginForm.addEventListener('submit', handleLogin);
    }

    if (registerForm && !registerForm.dataset.supabaseBound) {
        registerForm.dataset.supabaseBound = 'true';
        registerForm.addEventListener('submit', handleRegister);
        registerForm.querySelectorAll('#register-password, #register-password-confirmation').forEach(input => {
            input.addEventListener('input', () => {
                input.setCustomValidity('');
                input.removeAttribute('aria-invalid');
            });
        });
    }

    if (logoutBtn && !logoutBtn.dataset.supabaseBound) {
        logoutBtn.dataset.supabaseBound = 'true';
        logoutBtn.addEventListener('click', handleLogout);
    }

    if (recoveryResultPage && !recoveryResultPage.dataset.actionsBound) {
        recoveryResultPage.dataset.actionsBound = 'true';
        recoveryResultPage.addEventListener('click', event => {
            const action = event.target.closest('[data-recovery-result-action]')?.dataset.recoveryResultAction;
            if (action) leavePasswordRecoveryResult(action);
        });
    }
}

let time12FieldSequence = 0;

function renderTime12Field(field = {}) {
    const fieldName = String(field.name || 'time');
    const fieldLabel = String(field.label || 'Hora');
    const converted = ACEdunityTime.convert24HourTo12(field.value || '');
    const fieldId = `time12-${fieldName.replace(/[^a-zA-Z0-9_-]/g, '-')}-${++time12FieldSequence}`;
    const required = field.required === false ? '' : 'required';
    return `
        <div class="time12-control" data-time12-control data-time12-required="${field.required === false ? 'false' : 'true'}">
            <input type="hidden" name="${escapeHTML(fieldName)}" value="${escapeHTML(ACEdunityTime.normalize24HourTime(field.value || ''))}" data-time12-value>
            <input
                id="${escapeHTML(fieldId)}"
                class="time12-clock"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                placeholder="12:00"
                pattern="(?:0?[1-9]|1[0-2]):[0-5][0-9]"
                maxlength="5"
                value="${escapeHTML(converted.clock)}"
                aria-label="${escapeHTML(fieldLabel)} en formato de 12 horas"
                data-time12-clock
                ${required}
            >
            <select class="time12-period" aria-label="Seleccionar AM o PM para ${escapeHTML(fieldLabel.toLowerCase())}" data-time12-period>
                <option value="AM" ${converted.period === 'AM' ? 'selected' : ''}>AM</option>
                <option value="PM" ${converted.period === 'PM' ? 'selected' : ''}>PM</option>
            </select>
        </div>
    `;
}

function syncTime12Control(control, reportValidity = false) {
    const hidden = control?.querySelector('[data-time12-value]');
    const clock = control?.querySelector('[data-time12-clock]');
    const period = control?.querySelector('[data-time12-period]');
    if (!hidden || !clock || !period) return true;

    const clockValue = String(clock.value || '').trim();
    const required = control.dataset.time12Required !== 'false';
    if (!clockValue) {
        hidden.value = '';
        clock.setCustomValidity(required ? 'Selecciona una hora.' : '');
        control.classList.toggle('is-invalid', required);
        if (reportValidity && required) {
            clock.reportValidity();
            clock.focus();
        }
        return !required;
    }

    const normalized = ACEdunityTime.convert12HourTo24(clockValue, period.value);
    if (!normalized) {
        hidden.value = '';
        clock.setCustomValidity('Usa una hora válida entre 1:00 y 12:59 y selecciona AM o PM.');
        control.classList.add('is-invalid');
        if (reportValidity) {
            clock.reportValidity();
            clock.focus();
        }
        return false;
    }

    hidden.value = normalized;
    clock.setCustomValidity('');
    control.classList.remove('is-invalid');
    return true;
}

function initializeTime12Controls(root = document) {
    root.querySelectorAll('[data-time12-control]').forEach(control => {
        if (control.dataset.time12Bound === 'true') return;
        control.dataset.time12Bound = 'true';
        const clock = control.querySelector('[data-time12-clock]');
        const period = control.querySelector('[data-time12-period]');
        clock?.addEventListener('input', () => syncTime12Control(control));
        clock?.addEventListener('blur', () => {
            if (!syncTime12Control(control)) return;
            const hidden = control.querySelector('[data-time12-value]');
            const display = ACEdunityTime.convert24HourTo12(hidden?.value || '');
            if (clock.value.trim()) clock.value = display.clock;
        });
        period?.addEventListener('change', () => syncTime12Control(control));
        syncTime12Control(control);
    });
}

function syncTime12Controls(root, reportValidity = false) {
    const controls = [...root.querySelectorAll('[data-time12-control]')];
    for (const control of controls) {
        if (!syncTime12Control(control, reportValidity)) return false;
    }
    return true;
}

function openQuickForm(config) {
    const existingModal = document.querySelector('.quick-modal');
    if (existingModal) existingModal.remove();

    const modal = document.createElement('div');
    modal.className = 'quick-modal';
    modal.innerHTML = `
        <div class="quick-modal-card" role="dialog" aria-modal="true" aria-label="${escapeHTML(config.title)}">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">x</button>
            <h3>${escapeHTML(config.title)}</h3>
            <form class="quick-modal-form">
                ${config.fields.map(field => field.type === 'icon-grid' ? `
                    <fieldset class="subject-icon-field">
                        <legend>${escapeHTML(field.label)}</legend>
                        ${renderQuickField(field)}
                    </fieldset>
                ` : field.type === 'notification-options' ? `
                    <fieldset class="event-notification-field">
                        <legend>${escapeHTML(field.label)}</legend>
                        ${renderQuickField(field)}
                    </fieldset>
                ` : field.type === 'time12' ? `
                    <div class="quick-time12-field">
                        <span class="quick-time12-label">${escapeHTML(field.label)}</span>
                        ${renderTime12Field(field)}
                        ${field.help ? `<small>${escapeHTML(field.help)}</small>` : ''}
                    </div>
                ` : `
                    <label>
                        <span>${escapeHTML(field.label)}</span>
                        ${renderQuickField(field)}
                    </label>
                `).join('')}
                <div class="quick-modal-actions">
                    <button class="btn-primary btn-small" type="submit">${escapeHTML(config.submitLabel || 'Guardar')}</button>
                </div>
            </form>
        </div>
    `;

    const closeModal = () => modal.remove();
    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.classList.contains('quick-modal-close')) {
            closeModal();
            return;
        }

        const iconButton = event.target.closest('.subject-icon-option');
        if (iconButton && modal.contains(iconButton)) {
            const picker = iconButton.closest('.subject-icon-picker');
            const input = picker?.querySelector('input[type="hidden"]');
            if (!picker || !input) return;
            input.value = iconButton.dataset.iconValue || '';
            picker.querySelectorAll('.subject-icon-option').forEach(option => {
                option.setAttribute('aria-pressed', String(option === iconButton));
            });
        }
    });

    modal.addEventListener('keydown', event => {
        const iconButton = event.target.closest('.subject-icon-option');
        if (!iconButton || !modal.contains(iconButton) || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        iconButton.click();
    });

    modal.querySelector('form').addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget;
        if (form.dataset.submitting === 'true') return;
        if (!syncTime12Controls(form, true)) return;

        const formData = new FormData(form);
        const values = Object.fromEntries(formData.entries());

        if (config.closeOnlyAfterSuccess !== true) {
            closeModal();
            config.onSubmit(values);
            return;
        }

        const submitButton = form.querySelector('button[type="submit"]');
        const originalLabel = submitButton?.textContent || '';
        form.dataset.submitting = 'true';
        if (submitButton) {
            submitButton.disabled = true;
            submitButton.textContent = 'Guardando...';
        }

        try {
            const succeeded = await config.onSubmit(values);
            if (succeeded !== false) closeModal();
        } catch (error) {
            console.error('[FORM SUBMIT]', {
                message: error?.message || 'Error desconocido'
            });
        } finally {
            form.dataset.submitting = 'false';
            if (submitButton?.isConnected) {
                submitButton.disabled = false;
                submitButton.textContent = originalLabel;
            }
        }
    });

    document.body.appendChild(modal);
    initializeTime12Controls(modal);
    const firstInput = modal.querySelector('input, textarea, select');
    if (firstInput) firstInput.focus();
}

function renderQuickField(field) {
    if (field.type === 'time12') return renderTime12Field(field);

    if (field.type === 'textarea') {
        return `
            <textarea
                name="${escapeHTML(field.name)}"
                placeholder="${escapeHTML(field.placeholder || '')}"
                rows="${field.rows || 4}"
                ${field.required === false ? '' : 'required'}
            >${escapeHTML(field.value || '')}</textarea>
        `;
    }

    if (field.type === 'select') {
        const options = (field.options || []).map(option => {
            const value = getOptionValue(option);
            const label = getOptionLabel(option);
            const selected = String(field.value || '') === String(value) ? 'selected' : '';
            return `<option value="${escapeHTML(value)}" ${selected}>${escapeHTML(label)}</option>`;
        }).join('');

        return `<select name="${escapeHTML(field.name)}" ${field.required === false ? '' : 'required'}>${options}</select>`;
    }

    if (field.type === 'icon-grid') {
        const selectedValue = String(field.selectedValue || field.value || '');
        const options = (field.options || []).map((option, index) => {
            const value = getOptionValue(option);
            const label = getOptionLabel(option);
            const iconName = option.iconName || 'book-closed';
            const pressed = String(selectedValue) === String(value) || (!selectedValue && index === 0);
            return `
                <button
                    class="subject-icon-option"
                    type="button"
                    data-icon-value="${escapeHTML(value)}"
                    title="${escapeHTML(label)}"
                    aria-label="Usar icono de ${escapeHTML(label.toLowerCase())}"
                    aria-pressed="${pressed}"
                >
                    <span aria-hidden="true">${subjectIconSvg(iconName)}</span>
                </button>
            `;
        }).join('');

        return `
            <div class="subject-icon-picker" role="group" aria-label="${escapeHTML(field.label)}">
                <input type="hidden" name="${escapeHTML(field.name)}" value="${escapeHTML(field.value || selectedValue)}">
                ${options}
            </div>
        `;
    }

    if (field.type === 'choice-grid') {
        const options = (field.options || []).map((option, index) => {
            const value = getOptionValue(option);
            const label = getOptionLabel(option);
            const tone = typeof option === 'string' ? '' : option.tone || '';
            const iconClass = typeof option === 'string' ? '' : option.iconClass || '';
            const checked = String(field.value || '') === String(value) || (!field.value && index === 0) ? 'checked' : '';
            return `
                <label class="choice-pill ${escapeHTML(iconClass)}" style="${tone ? `--choice-color:${escapeHTML(tone)}` : ''}">
                    <input type="radio" name="${escapeHTML(field.name)}" value="${escapeHTML(value)}" ${checked} ${field.required === false ? '' : 'required'}>
                    <span class="choice-dot" aria-hidden="true">${typeof option === 'string' || !option.attendanceIcon ? '' : attendanceIconSvg(option.attendanceIcon)}</span>
                    <strong>${escapeHTML(label)}</strong>
                </label>
            `;
        }).join('');

        return `<div class="choice-grid">${options}</div>`;
    }

    if (field.type === 'notification-options') {
        const options = (field.options || []).map(option => `
            <label class="event-notification-card">
                <input
                    type="checkbox"
                    name="${escapeHTML(option.name)}"
                    value="yes"
                    ${option.checked ? 'checked' : ''}
                >
                <span class="event-notification-copy">
                    <strong>${escapeHTML(option.label)}</strong>
                    <small>${escapeHTML(option.help)}</small>
                </span>
            </label>
        `).join('');

        return `<div class="event-notification-options">${options}</div>`;
    }

    if (field.type === 'checkbox') {
        return `
            <span class="quick-check">
                <input type="checkbox" name="${escapeHTML(field.name)}" value="yes" ${field.checked ? 'checked' : ''}>
                <span>${escapeHTML(field.help || 'Activar')}</span>
            </span>
        `;
    }

    if (field.type === 'file') {
        return `
            <input
                type="file"
                name="${escapeHTML(field.name)}"
                accept="${escapeHTML(field.accept || '')}"
                ${field.required === false ? '' : 'required'}
            >
        `;
    }

    return `
        <input
            type="${field.type || 'text'}"
            name="${escapeHTML(field.name)}"
            value="${escapeHTML(field.value || '')}"
            placeholder="${escapeHTML(field.placeholder || '')}"
            ${field.required === false ? '' : 'required'}
        >
    `;
}

// ============================================
// INICIALIZACION LEGACY (reemplazada por Supabase al final del archivo)
// ============================================

function legacyInitializeAppLocal() {
    // Cargar tema guardado
    if (isDarkTheme) {
        document.body.classList.remove('light-theme');
        updateThemeIcon('theme');
    } else {
        document.body.classList.add('light-theme');
        updateThemeIcon('theme');
    }

    // Al abrir el link publico siempre se muestra primero el menu principal.
    currentUser = null;
    localStorage.removeItem('currentUser');
    showLanding();

    // Event listeners para responsive
    window.addEventListener('resize', handleWindowResize);

    // Generar calendario
    generateCalendar();
    renderSavedSubjects();
    renderSavedCalendarEvents();
    initStudyPet();
    initLandingReveal();
    initLandingTutorDemo();
    initLandingWheelControl();
}

let landingRevealObserver = null;
const LANDING_REVEAL_ENTRY_THRESHOLD = 0.14;

function getLandingRevealItems() {
    return document.querySelectorAll(
        '#landing-page .reveal, #landing-page .reveal-left, #landing-page .reveal-right, #landing-page .reveal-scale'
    );
}

function showLandingRevealItems(revealItems) {
    revealItems.forEach(item => item.classList.add('active'));
}

function shouldShowLandingRevealsWithoutMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
        || document.documentElement.classList.contains('reduce-app-motion');
}

function initLandingReveal() {
    const revealItems = getLandingRevealItems();
    if (!revealItems.length) return;

    if (shouldShowLandingRevealsWithoutMotion() || !('IntersectionObserver' in window)) {
        landingRevealObserver?.disconnect();
        landingRevealObserver = null;
        showLandingRevealItems(revealItems);
        return;
    }

    try {
        landingRevealObserver?.disconnect();
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting && entry.intersectionRatio >= LANDING_REVEAL_ENTRY_THRESHOLD) {
                    entry.target.classList.add('active');
                    return;
                }

                if (!entry.isIntersecting) {
                    entry.target.classList.remove('active');
                }
            });
        }, {
            threshold: [0, LANDING_REVEAL_ENTRY_THRESHOLD],
            rootMargin: '0px'
        });

        landingRevealObserver = observer;
        revealItems.forEach(item => observer.observe(item));
    } catch (error) {
        landingRevealObserver?.disconnect();
        landingRevealObserver = null;
        showLandingRevealItems(revealItems);
        console.warn('[LANDING] Reveal no disponible; contenido mostrado sin animación.', error?.message || error);
    }
}

function resetLandingReveal() {
    const revealItems = getLandingRevealItems();
    if (!revealItems.length) return;

    if (shouldShowLandingRevealsWithoutMotion()) {
        showLandingRevealItems(revealItems);
        return;
    }

    if (!landingRevealObserver) {
        initLandingReveal();
        return;
    }

    revealItems.forEach(item => item.classList.remove('active'));
    revealItems.forEach(item => landingRevealObserver.observe(item));

    window.requestAnimationFrame(() => {
        revealItems.forEach(item => {
            const rect = item.getBoundingClientRect();
            const visibleHeight = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
            const visibleRatio = visibleHeight / Math.max(rect.height, 1);
            const visible = visibleHeight > 0 && visibleRatio >= LANDING_REVEAL_ENTRY_THRESHOLD;
            if (!visible) return;
            item.classList.add('active');
        });
    });
}

const LANDING_TUTOR_DEMO_COPY = Object.freeze({
    user: 'Necesito repasar funciones cuadráticas.',
    response: 'Te explico el concepto, te doy un ejemplo y luego practicamos con preguntas.'
});

let landingTutorDemoController = null;

function shouldReduceLandingTutorMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
        || document.documentElement.classList.contains('performance-mode')
        || document.documentElement.classList.contains('reduce-app-motion');
}

function initLandingTutorDemo() {
    landingTutorDemoController?.destroy?.();
    landingTutorDemoController = null;

    const demo = document.querySelector('#landing-page [data-landing-tutor-demo]');
    const userText = demo?.querySelector('[data-tutor-demo-user]');
    const tutorText = demo?.querySelector('[data-tutor-demo-response]');
    if (!demo || !userText || !tutorText) return;

    let animationFrame = 0;
    let startedAt = 0;
    let isVisible = false;
    let observer = null;
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

    const setText = (element, text, length) => {
        const nextText = text.slice(0, Math.max(0, Math.min(text.length, length)));
        if (element.textContent !== nextText) element.textContent = nextText;
    };

    const showStaticDemo = () => {
        window.cancelAnimationFrame(animationFrame);
        animationFrame = 0;
        startedAt = 0;
        demo.classList.remove('is-demo-enhanced');
        demo.dataset.demoPhase = 'static';
        userText.textContent = LANDING_TUTOR_DEMO_COPY.user;
        tutorText.textContent = LANDING_TUTOR_DEMO_COPY.response;
    };

    const renderDemoFrame = (timestamp) => {
        if (!isVisible || document.hidden || shouldReduceLandingTutorMotion()) {
            showStaticDemo();
            return;
        }

        if (!startedAt) startedAt = timestamp;
        const elapsed = (timestamp - startedAt) % 8150;
        let phase = 'typing-user';
        let userLength = LANDING_TUTOR_DEMO_COPY.user.length;
        let responseLength = 0;

        if (elapsed < 1500) {
            userLength = Math.floor((elapsed / 1500) * LANDING_TUTOR_DEMO_COPY.user.length);
        } else if (elapsed < 1950) {
            phase = 'user-complete';
        } else if (elapsed < 4950) {
            phase = 'typing-tutor';
            responseLength = Math.floor(((elapsed - 1950) / 3000) * LANDING_TUTOR_DEMO_COPY.response.length);
        } else if (elapsed < 5450) {
            phase = 'tutor-complete';
            responseLength = LANDING_TUTOR_DEMO_COPY.response.length;
        } else if (elapsed < 7650) {
            phase = 'tools-visible';
            responseLength = LANDING_TUTOR_DEMO_COPY.response.length;
        } else {
            phase = 'resetting';
            responseLength = LANDING_TUTOR_DEMO_COPY.response.length;
        }

        demo.dataset.demoPhase = phase;
        setText(userText, LANDING_TUTOR_DEMO_COPY.user, userLength);
        setText(tutorText, LANDING_TUTOR_DEMO_COPY.response, responseLength);
        animationFrame = window.requestAnimationFrame(renderDemoFrame);
    };

    const startDemo = () => {
        window.cancelAnimationFrame(animationFrame);
        animationFrame = 0;
        startedAt = 0;

        if (!isVisible || document.hidden || shouldReduceLandingTutorMotion()) {
            showStaticDemo();
            return;
        }

        demo.classList.add('is-demo-enhanced');
        demo.dataset.demoPhase = 'typing-user';
        userText.textContent = '';
        tutorText.textContent = '';
        animationFrame = window.requestAnimationFrame(renderDemoFrame);
    };

    const handleVisibilityChange = () => {
        if (document.hidden) showStaticDemo();
        else if (isVisible) startDemo();
    };
    const handleMotionPreference = () => {
        if (shouldReduceLandingTutorMotion()) showStaticDemo();
        else if (isVisible) startDemo();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    motionPreference.addEventListener?.('change', handleMotionPreference);

    if ('IntersectionObserver' in window && 'requestAnimationFrame' in window) {
        observer = new IntersectionObserver(entries => {
            const entry = entries[0];
            if (!entry) return;
            isVisible = entry.isIntersecting;
            if (isVisible) startDemo();
            else showStaticDemo();
        }, { threshold: 0.18 });
        observer.observe(demo);
    } else {
        showStaticDemo();
    }

    landingTutorDemoController = {
        syncMotionPreference: handleMotionPreference,
        destroy() {
            window.cancelAnimationFrame(animationFrame);
            observer?.disconnect();
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            motionPreference.removeEventListener?.('change', handleMotionPreference);
            showStaticDemo();
        }
    };
}

function initLandingWheelControl() {
    // Mantener el scroll nativo evita bloqueos de rueda/touchpad en navegadores
    // del colegio y moviles; las animaciones reveal se controlan por scroll pasivo.
}

function findScrollProblems() {
    const scrollContainers = [...document.querySelectorAll('*')]
        .filter((el) => {
            const style = getComputedStyle(el);
            return (
                el.scrollHeight > el.clientHeight &&
                ['auto', 'scroll'].includes(style.overflowY)
            );
        })
        .map((el) => ({
            tag: el.tagName,
            id: el.id,
            className: el.className,
            overflowY: getComputedStyle(el).overflowY,
            height: getComputedStyle(el).height,
            maxHeight: getComputedStyle(el).maxHeight,
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight
        }));

    console.table(scrollContainers);
    return scrollContainers;
}

window.findScrollProblems = findScrollProblems;
window.findScrollContainers = findScrollProblems;

// ============================================
// NAVEGACION DE PAGINAS
// ============================================

function showPage(pageId) {
    const selectedPage = document.getElementById(pageId);
    if (!selectedPage) return;

    // Ocultar todas las paginas
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });

    // Mostrar página seleccionada
    selectedPage.classList.add('active');
    const isLanding = pageId === 'landing-page';
    const isDashboard = pageId === 'app-page';
    document.documentElement.classList.toggle('landing-mode', isLanding);
    document.documentElement.classList.toggle('is-landing', isLanding);
    document.documentElement.classList.toggle('is-dashboard', isDashboard);
    document.body.classList.toggle('landing-mode', isLanding);
    document.body.classList.toggle('is-landing', isLanding);
    document.body.classList.toggle('is-dashboard', isDashboard);
    document.body.classList.toggle('landing-active', isLanding);
    document.body.classList.toggle('student-active', isDashboard);
    window.scrollTo(0, 0);

    // Si es la app, mostrar la seccion por defecto
    if (pageId === 'app-page' && (!currentUser || dashboardAuthorizedUserId !== currentUser.id)) {
        showLanding();
        return;
    }

    if (pageId === 'app-page') {
        applySidebarCollapsedState();
    }

    if (isLanding && window.location.search.includes('debugScroll=1')) {
        window.requestAnimationFrame(() => findScrollProblems());
    }
}

function finishBooting() {
    document.body.classList.remove('app-booting');
    document.documentElement.classList.remove('app-booting');
    const bootLoader = document.getElementById('app-boot-loader');
    if (bootLoader) {
        bootLoader.setAttribute('aria-hidden', 'true');
    }
}

function legacyShowLandingLocal() {
    currentUser = null;
    localStorage.removeItem('currentUser');
    showPage('landing-page');
    resetLandingReveal();
}

async function showLogin() {
    clearAuthMessages();
    const generation = ++authOperationGeneration;
    try {
        const authUser = await getValidatedAuthUser();
        if (generation !== authOperationGeneration) return;
        if (authUser) {
            console.log('[AUTH] Sesión válida disponible; esperando elección del usuario.');
            showSessionChoice(authUser);
            return;
        }
    } catch (error) {
        console.warn('[AUTH] No se pudo validar la sesión antes del login:', error?.message || error);
    }
    if (generation !== authOperationGeneration) return;
    await discardInvalidAuthSession();
    clearAuthenticatedClientState();
    showEmptyLogin();
}

function showRegister() {
    clearAuthMessages();
    showPage('register-page');
}

function startPrototype() {
    showRegister();
}

function legacyShowAppLocal() {
    showPage('app-page');
    updateDashboardGreeting();
    navigateTo('dashboard');
}

function updateDashboardGreeting() {
    const dashboardTitle = document.querySelector('#dashboard .section-header h1');
    if (dashboardTitle) {
        const firstName = currentUser?.name ? currentUser.name.split(' ')[0] : 'Adrian';
        dashboardTitle.textContent = `Hola ${firstName}`;
    }

    updateProfileInfo();
}

function updateProfileInfo() {
    const profileName = document.getElementById('profile-name');
    const profileAvatar = document.querySelector('.profile-avatar');

    if (profileName && currentUser?.name) {
        profileName.textContent = currentUser.name;
    }

    if (profileAvatar && currentUser?.name) {
        const initials = currentUser.name
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map(part => part[0].toUpperCase())
            .join('');
        profileAvatar.textContent = initials || 'AC';
    }
}

// ============================================
// AUTENTICACIÓN LEGACY LOCAL (no usada con Supabase)
// ============================================

function legacyHandleLoginLocal(event) {
    event.preventDefault();
    clearAuthMessages();

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value.trim();

    const users = getUsers();

    // Validar contra usuarios simulados
    if (users[email] && users[email].password === password) {
        currentUser = {
            email: email,
            name: users[email].name
        };

        localStorage.setItem('currentUser', JSON.stringify(currentUser));

        // Limpiar formulario
        document.getElementById('login-email').value = '';
        document.getElementById('login-password').value = '';

        showApp();
        notify('Sesión iniciada correctamente.', 'success');
        playInterfaceSound();
    } else {
        setAuthMessage('login', 'Correo o contraseña incorrectos. Revisa tus datos o crea una cuenta nueva.', 'error');
    }
}

function legacyHandleRegisterLocal(event) {
    event.preventDefault();
    clearAuthMessages();

    const name = document.getElementById('register-name').value.trim();
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value.trim();

    if (!name || !email || !password) {
        setAuthMessage('register', 'Completa nombre, correo y contraseña para crear tu cuenta.', 'error');
        return;
    }

    const users = getUsers();

    // Simular registro persistente en localStorage
    users[email] = {
        password: password,
        name: name
    };
    saveUsers(users);

    currentUser = {
        email: email,
        name: name
    };

    localStorage.setItem('currentUser', JSON.stringify(currentUser));

    // Limpiar formulario
    document.getElementById('register-name').value = '';
    document.getElementById('register-email').value = '';
    document.getElementById('register-password').value = '';

    showApp();
    notify('Cuenta creada correctamente. Ya puedes personalizar AC Edunity.', 'success');
}

function legacyHandleLogoutLocal() {
    currentUser = null;
    localStorage.removeItem('currentUser');
    showLanding();
    notify('Sesión cerrada.', 'info');
}

// ============================================
// NAVEGACION SPA
// ============================================

function navigateTo(sectionId, evt) {
    const navigationStartedAt = performance.now();
    if (evt && evt.preventDefault) evt.preventDefault();

    // Remover clase active de secciones
    document.querySelectorAll('.section').forEach(section => {
        section.classList.remove('active');
    });

    // Remover clase active de nav items
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });

    // Agregar clase active a la sección seleccionada
    const section = document.getElementById(sectionId);
    if (section) {
        section.classList.add('active');
    } else {
        navigateTo('dashboard');
        return;
    }

    // Agregar clase active al nav item correspondiente
    const navItem = document.querySelector(`[data-section="${sectionId}"]`);
    if (navItem) {
        navItem.classList.add('active');
    }

    currentSection = sectionId;
    rememberAppView(sectionId);
    renderWorkspaceSection(sectionId);
    if (sectionId === 'ai-assistant') window.ACTutorMath?.typeset(section);
    window.ACAcademicNotifications?.updateVisibility(sectionId);

    // Scroll al top en mobile
    if (isTabletOrSmaller) {
        document.querySelector('.main-content').scrollTop = 0;
        closeSidebar();
    }
    logAppTiming(`navigation ${sectionId}`, navigationStartedAt);
}

// ============================================
// MODO CLARO/OSCURO
// ============================================

function toggleTheme() {
    isDarkTheme = !isDarkTheme;

    if (isDarkTheme) {
        document.body.classList.remove('light-theme');
        localStorage.setItem('theme', 'dark');
        updateThemeIcon('theme');
    } else {
        document.body.classList.add('light-theme');
        localStorage.setItem('theme', 'light');
        updateThemeIcon('theme');
    }
}

function updateThemeIcon(icon) {
    const sunIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path></svg>';
    const moonIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A7.5 7.5 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"></path></svg>';
    document.querySelectorAll('.theme-toggle').forEach(btn => {
        btn.innerHTML = isDarkTheme ? moonIcon : sunIcon;
        btn.setAttribute('aria-label', isDarkTheme ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
        btn.classList.toggle('is-light', !isDarkTheme);
    });
}

// ============================================
// SIDEBAR RESPONSIVE
// ============================================

let sidebarOpen = false;

function applySidebarCollapsedState() {
    const appPage = document.getElementById('app-page');
    const control = document.querySelector('.app-sidebar-control');
    if (!appPage) return;

    const effectiveCollapsed = !isTabletOrSmaller && sidebarCollapsed;
    appPage.classList.toggle('sidebar-collapsed', effectiveCollapsed);
    if (control) {
        const label = isTabletOrSmaller
            ? (sidebarOpen ? 'Cerrar barra lateral' : 'Abrir barra lateral')
            : (effectiveCollapsed ? 'Abrir barra lateral' : 'Cerrar barra lateral');
        control.setAttribute('title', label);
        control.setAttribute('aria-label', label);
    }
}

function toggleSidebarCollapse() {
    if (isTabletOrSmaller) {
        toggleSidebar();
        return;
    }

    sidebarCollapsed = !sidebarCollapsed;
    localStorage.setItem('sidebarCollapsed', String(sidebarCollapsed));
    applySidebarCollapsedState();
}

function toggleSidebar() {
    const sidebar = document.querySelector('.sidebar');
    sidebarOpen = !sidebarOpen;

    if (sidebarOpen) {
        sidebar.classList.add('open');
    } else {
        sidebar.classList.remove('open');
    }
    applySidebarCollapsedState();
}

function closeSidebar() {
    const sidebar = document.querySelector('.sidebar');
    sidebar.classList.remove('open');
    sidebarOpen = false;
    applySidebarCollapsedState();
}

function handleWindowResize() {
    isTabletOrSmaller = window.innerWidth <= 768;
    if (window.innerWidth > 768) {
        closeSidebar();
    }
    applySidebarCollapsedState();
}

// ============================================
// TAREAS
// ============================================

function toggleTask(checkbox) {
    const taskItem = checkbox.closest('.task-item');
    if (checkbox.checked) {
        taskItem.setAttribute('data-status', 'completed');
    } else {
        taskItem.setAttribute('data-status', 'pending');
    }
}

function filterTasks(filter, button) {
    // Actualizar boton activo
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.classList.remove('active');
    });

    if (button) {
        button.classList.add('active');
    }

    // Filtrar tareas
    const tasks = document.querySelectorAll('.task-item');
    tasks.forEach(task => {
        const status = task.getAttribute('data-status');
        if (filter === 'all') {
            task.style.display = 'flex';
        } else if (filter === status) {
            task.style.display = 'flex';
        } else {
            task.style.display = 'none';
        }
    });
}

function addTaskUI() {
    openQuickForm({
        title: 'Nueva tarea',
        submitLabel: 'Crear tarea',
        fields: [
            { name: 'topic', label: 'Tarea', placeholder: 'Ej: Resolver ejercicios' },
            { name: 'subject', label: 'Materia', placeholder: 'Ej: Matemática' }
        ],
        onSubmit: values => createTask(values.topic, values.subject)
    });
}

function createTask(topic, subject) {
    if (!topic || !subject) {
        notify('Completa la tarea y la materia.', 'error');
        return;
    }

    const tasksList = document.getElementById('tasks-list');

    const newTask = document.createElement('div');
    newTask.className = 'task-item';
    newTask.setAttribute('data-status', 'pending');
    newTask.innerHTML = `
        <div class="task-checkbox">
            <input type="checkbox" onclick="toggleTask(this)">
        </div>
        <div class="task-content">
            <h4>${escapeHTML(topic)}</h4>
            <p class="task-subject">Materia: ${escapeHTML(subject)}</p>
            <p class="task-date">Vence: Proximamente</p>
        </div>
        <div class="task-priority medium">Media</div>
    `;

    tasksList.appendChild(newTask);
    notify('Tarea agregada correctamente.', 'success');
}

// ============================================
// MATERIAS PERSONALIZADAS
// ============================================

function getSavedSubjects() {
    try {
        return JSON.parse(localStorage.getItem('customSubjects')) || [];
    } catch (error) {
        localStorage.removeItem('customSubjects');
        return [];
    }
}

function saveSubjects(subjects) {
    localStorage.setItem('customSubjects', JSON.stringify(subjects));
}

function addSubjectUI() {
    openQuickForm({
        title: 'Nueva materia',
        submitLabel: 'Crear materia',
        fields: [
            { name: 'name', label: 'Nombre de la materia', placeholder: 'Ej: Matemática' },
            { name: 'tasks', label: 'Tareas pendientes', type: 'number', value: '0' }
        ],
        onSubmit: values => {
            const subject = {
                name: values.name.trim(),
                tasks: values.tasks.trim() || '0',
                progress: 0,
                color: 'custom'
            };

            const subjects = getSavedSubjects();
            subjects.push(subject);
            saveSubjects(subjects);
            renderSubjectCard(subject);
            updateSubjectCounter();
            notify(`Materia "${subject.name}" creada correctamente.`, 'success');
        }
    });
}

function renderSavedSubjects() {
    getSavedSubjects().forEach(renderSubjectCard);
    updateSubjectCounter();
}

function renderSubjectCard(subject) {
    const grid = document.querySelector('.subjects-grid');
    if (!grid) return;

    const card = document.createElement('div');
    card.className = 'subject-card subject-custom';
    card.innerHTML = `
        <div class="subject-header">
            <h3>${escapeHTML(subject.name)}</h3>
            <span class="subject-icon"></span>
        </div>
        <div class="subject-stats">
            <div class="stat">
                <span class="stat-name">Promedio</span>
                <span class="stat-num">--</span>
            </div>
            <div class="stat">
                <span class="stat-name">Tareas</span>
                <span class="stat-num">${escapeHTML(subject.tasks)}</span>
            </div>
            <div class="stat">
                <span class="stat-name">Progreso</span>
                <span class="stat-num">${subject.progress}%</span>
            </div>
        </div>
        <div class="progress-bar">
            <div class="progress-fill" style="width: ${subject.progress}%; background: linear-gradient(90deg, #7c3aed, #06b6d4)"></div>
        </div>
        <p class="last-activity">Ultima actividad: creada por el estudiante</p>
        <button class="btn-secondary btn-small" type="button">Acceder</button>
    `;

    const accessButton = card.querySelector('button');
    if (accessButton) {
        accessButton.addEventListener('click', () => openSubject(subject.name));
    }

    grid.appendChild(card);
}

function updateSubjectCounter() {
    const totalSubjects = 4 + getSavedSubjects().length;
    const cards = document.querySelectorAll('.stat-card');

    cards.forEach(card => {
        const label = card.querySelector('.stat-label');
        if (label && label.textContent.includes('Materias Activas')) {
            const value = card.querySelector('.stat-value');
            const subtext = card.querySelector('.stat-subtext');
            if (value) value.textContent = totalSubjects;
            if (subtext) subtext.textContent = 'Materias creadas y activas en tu cuenta';
        }
    });
}

function escapeHTML(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function polishSpanishText(value) {
    let text = String(value || '');
    const replacements = [
        [/\bcontrasena\b/g, 'contrase\u00f1a'],
        [/\bContrasena\b/g, 'Contrase\u00f1a'],
        [/\bsesion\b/g, 'sesi\u00f3n'],
        [/\bSesion\b/g, 'Sesi\u00f3n'],
        [/\bacademico\b/g, 'acad\u00e9mico'],
        [/\bacademica\b/g, 'acad\u00e9mica'],
        [/\bacademicas\b/g, 'acad\u00e9micas'],
        [/\bdescripcion\b/g, 'descripci\u00f3n'],
        [/\bDescripcion\b/g, 'Descripci\u00f3n'],
        [/\binformacion\b/g, 'informaci\u00f3n'],
        [/\bInformacion\b/g, 'Informaci\u00f3n'],
        [/\bdefinicion\b/g, 'definici\u00f3n'],
        [/\bDefinicion\b/g, 'Definici\u00f3n'],
        [/\bcaracteristicas\b/g, 'caracter\u00edsticas'],
        [/\bCaracteristicas\b/g, 'Caracter\u00edsticas'],
        [/\bformula\b/g, 'f\u00f3rmula'],
        [/\bFormula\b/g, 'F\u00f3rmula'],
        [/\bpractica\b/g, 'pr\u00e1ctica'],
        [/\bPractica\b/g, 'Pr\u00e1ctica'],
        [/\bteoria\b/g, 'teor\u00eda'],
        [/\bTeoria\b/g, 'Teor\u00eda'],
        [/\bMatematica\b/g, 'Matem\u00e1tica'],
        [/\bmatematica\b/g, 'matem\u00e1tica'],
        [/\bFisica\b/g, 'F\u00edsica'],
        [/\bfisica\b/g, 'f\u00edsica'],
        [/\bProgramacion\b/g, 'Programaci\u00f3n'],
        [/\bprogramacion\b/g, 'programaci\u00f3n'],
        [/\bQuimica\b/g, 'Qu\u00edmica'],
        [/\bquimica\b/g, 'qu\u00edmica'],
        [/\btermica\b/g, 't\u00e9rmica'],
        [/\benergia\b/g, 'energ\u00eda'],
        [/\bEnergia\b/g, 'Energ\u00eda'],
        [/\blimites\b/g, 'l\u00edmites'],
        [/\bLimites\b/g, 'L\u00edmites'],
        [/\blimite\b/g, 'l\u00edmite'],
        [/\bLimite\b/g, 'L\u00edmite'],
        [/\binteres\b/g, 'inter\u00e9s'],
        [/\bInteres\b/g, 'Inter\u00e9s'],
        [/\bdias\b/g, 'd\u00edas'],
        [/\bdia\b/g, 'd\u00eda'],
        [/\banos\b/g, 'a\u00f1os'],
        [/\bano\b/g, 'a\u00f1o'],
        [/\bdespues\b/g, 'despu\u00e9s'],
        [/\bTambien\b/g, 'Tambi\u00e9n'],
        [/\btambien\b/g, 'tambi\u00e9n'],
        [/\bpodra\b/g, 'podr\u00e1'],
        [/\bAqui\b/g, 'Aqu\u00ed'],
        [/\baqui\b/g, 'aqu\u00ed'],
        [/\bmas\b/g, 'm\u00e1s'],
        [/\brapido\b/g, 'r\u00e1pido'],
        [/\brapida\b/g, 'r\u00e1pida'],
        [/\bbasico\b/g, 'b\u00e1sico'],
        [/\bbasicos\b/g, 'b\u00e1sicos'],
        [/\butil\b/g, '\u00fatil'],
        [/\butiles\b/g, '\u00fatiles'],
        [/\bcompanero\b/g, 'compa\u00f1ero'],
        [/\bcompanera\b/g, 'compa\u00f1era'],
        [/\bexplicacion\b/g, 'explicaci\u00f3n'],
        [/\bExplicacion\b/g, 'Explicaci\u00f3n'],
        [/\bconclusion\b/g, 'conclusi\u00f3n'],
        [/\bConclusion\b/g, 'Conclusi\u00f3n'],
        [/\bsituacion\b/g, 'situaci\u00f3n'],
        [/\bsituaciones\b/g, 'situaciones'],
        [/\boperacion\b/g, 'operaci\u00f3n'],
        [/\bnumeros\b/g, 'n\u00fameros'],
        [/\bnumero\b/g, 'n\u00famero'],
        [/\bgraficas\b/g, 'gr\u00e1ficas'],
        [/\bgrafica\b/g, 'gr\u00e1fica'],
        [/\bcalculo\b/g, 'c\u00e1lculo'],
        [/\bcredito\b/g, 'cr\u00e9dito'],
        [/\bprestamos\b/g, 'pr\u00e9stamos'],
        [/\bdolares\b/g, 'd\u00f3lares'],
        [/\binversion\b/g, 'inversi\u00f3n'],
        [/\binformatica\b/g, 'inform\u00e1tica'],
        [/\bmatematico\b/g, 'matem\u00e1tico'],
        [/\bfenomeno\b/g, 'fen\u00f3meno'],
        [/\bfenomenos\b/g, 'fen\u00f3menos'],
        [/\baplicacion\b/g, 'aplicaci\u00f3n'],
        [/\brelacion\b/g, 'relaci\u00f3n'],
        [/\bvalido\b/g, 'v\u00e1lido'],
        [/\bvalida\b/g, 'v\u00e1lida'],
        [/\bpagina\b/g, 'p\u00e1gina'],
        [/\bpaginas\b/g, 'p\u00e1ginas'],
        [/\bproxima\b/g, 'pr\u00f3xima'],
        [/\bProxima\b/g, 'Pr\u00f3xima'],
        [/\bproximas\b/g, 'pr\u00f3ximas'],
        [/\bProximas\b/g, 'Pr\u00f3ximas'],
        [/\bcomun\b/g, 'com\u00fan'],
        [/\bdificil\b/g, 'dif\u00edcil'],
        [/\bfacil\b/g, 'f\u00e1cil'],
        [/\bpodrias\b/g, 'podr\u00edas'],
        [/\bguardarias\b/g, 'guardar\u00edas'],
        [/\breconocerias\b/g, 'reconocer\u00edas'],
        [/\bexplicarias\b/g, 'explicar\u00edas'],
        [/\busarias\b/g, 'usar\u00edas'],
        [/\btendrias\b/g, 'tendr\u00edas'],
        [/\bsera\b/g, 'ser\u00e1'],
        [/\btendra\b/g, 'tendr\u00e1'],
        [/\boptica\b/g, '\u00f3ptica'],
        [/\bmecanica\b/g, 'mec\u00e1nica'],
        [/\bparticulas\b/g, 'part\u00edculas'],
        [/\bdilatacion\b/g, 'dilataci\u00f3n'],
        [/\bque tema\b/g, 'qu\u00e9 tema'],
        [/\bque quieres\b/g, 'qu\u00e9 quieres'],
        [/\bQue es\b/g, 'Qu\u00e9 es'],
        [/\bQue son\b/g, 'Qu\u00e9 son'],
        [/\bQue significa\b/g, 'Qu\u00e9 significa'],
        [/\bQue debo\b/g, 'Qu\u00e9 debo'],
        [/\bQue dato\b/g, 'Qu\u00e9 dato'],
        [/\bQue ejemplo\b/g, 'Qu\u00e9 ejemplo'],
        [/\bQue duda\b/g, 'Qu\u00e9 duda'],
        [/\bQue conceptos\b/g, 'Qu\u00e9 conceptos'],
        [/\bQue parte\b/g, 'Qu\u00e9 parte'],
        [/\bQue forma\b/g, 'Qu\u00e9 forma'],
        [/\bComo se\b/g, 'C\u00f3mo se'],
        [/\bComo lo\b/g, 'C\u00f3mo lo'],
        [/\bComo funciona\b/g, 'C\u00f3mo funciona'],
        [/\bCual es\b/g, 'Cu\u00e1l es'],
        [/\bCuanto\b/g, 'Cu\u00e1nto'],
        [/\bCuales son\b/g, 'Cu\u00e1les son'],
        [/\bPor que\b/g, 'Por qu\u00e9'],
        [/\bPara que\b/g, 'Para qu\u00e9'],
        [/\bpara que\b/g, 'para qu\u00e9'],
        [/\bEn que\b/g, 'En qu\u00e9'],
        [/\ben que\b/g, 'en qu\u00e9']
    ];
    replacements.forEach(([pattern, replacement]) => {
        text = text.replace(pattern, replacement);
    });
    return text;
}

function appIconSvg(name) {
    const icons = {
        checklist: '<svg viewBox="0 0 24 24"><path d="m3 6 1.5 1.5L7 4M3 13l1.5 1.5L7 11M3 20l1.5 1.5L7 18M11 6h10M11 13h10M11 20h10"></path></svg>',
        evaluation: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="3"></rect><rect x="9" y="2" width="6" height="4" rx="1"></rect><path d="m8.5 13 2.5 2.5 4.5-5"></path></svg>',
        attendance: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"></rect><path d="M7 3v4M17 3v4M3 10h18m-13 5 3 3 5-5"></path></svg>',
        target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="5"></circle><circle cx="12" cy="12" r="1"></circle></svg>',
        layers: '<svg viewBox="0 0 24 24"><path d="m3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5"></path></svg>',
        history: '<svg viewBox="0 0 24 24"><path d="M3 11a9 9 0 1 1 2.5 7M3 4v7h7M12 7v5l3 2"></path></svg>',
        book: '<svg viewBox="0 0 24 24"><path d="M5 5.5A3.5 3.5 0 0 1 8.5 2H20v17H8.5A3.5 3.5 0 0 0 5 22V5.5Z"></path><path d="M5 5.5A3.5 3.5 0 0 1 8.5 9H20"></path><path d="M9 5h6"></path></svg>',
        check: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"></rect><path d="m8 12 3 3 5-6"></path></svg>',
        calendar: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"></rect><path d="M8 3v4"></path><path d="M16 3v4"></path><path d="M4 10h16"></path><path d="M8 14h3"></path><path d="M14 14h2"></path></svg>',
        chart: '<svg viewBox="0 0 24 24"><path d="M4 19h16"></path><path d="M7 16V9"></path><path d="M12 16V5"></path><path d="M17 16v-4"></path><path d="M6 9h2"></path><path d="M11 5h2"></path><path d="M16 12h2"></path></svg>',
        trend: '<svg viewBox="0 0 24 24"><path d="M4 18 10 12l4 4 6-8"></path><path d="M14 8h6v6"></path><path d="M4 21h16"></path></svg>',
        bot: '<svg viewBox="0 0 24 24"><rect x="5" y="7" width="14" height="11" rx="4"></rect><path d="M12 7V4"></path><circle cx="9" cy="12" r="1"></circle><circle cx="15" cy="12" r="1"></circle><path d="M9.5 15h5"></path><path d="M3 11v3"></path><path d="M21 11v3"></path></svg>',
        folder: '<svg viewBox="0 0 24 24"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H10l2 2h5.5A2.5 2.5 0 0 1 20 9.5v7A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Z"></path><path d="M4 10h16"></path></svg>',
        file: '<svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7V3Z"></path><path d="M14 3v5h5"></path><path d="M9 13h6"></path><path d="M9 17h4"></path></svg>',
        list: '<svg viewBox="0 0 24 24"><path d="M8 6h12"></path><path d="M8 12h12"></path><path d="M8 18h12"></path><path d="M4 6h.01"></path><path d="M4 12h.01"></path><path d="M4 18h.01"></path></svg>',
        clock: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"></rect><path d="M8 3v4"></path><path d="M16 3v4"></path><path d="M4 10h16"></path><circle cx="12" cy="15" r="3"></circle><path d="M12 13.5V15l1.2.8"></path></svg>',
        user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"></circle><path d="M5 20a7 7 0 0 1 14 0"></path></svg>',
        flask: '<svg viewBox="0 0 24 24"><path d="M9 3h6"></path><path d="M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"></path><path d="M8 15h8"></path></svg>',
        code: '<svg viewBox="0 0 24 24"><path d="m8 9-4 3 4 3"></path><path d="m16 9 4 3-4 3"></path><path d="m14 5-4 14"></path></svg>',
        globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18"></path><path d="M12 3a14 14 0 0 1 0 18"></path><path d="M12 3a14 14 0 0 0 0 18"></path></svg>',
        palette: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0 0 18h1.5a2 2 0 0 0 1.4-3.4 1.8 1.8 0 0 1 1.2-3.1H18a6 6 0 0 0 0-12h-6Z"></path><circle cx="7.5" cy="10" r=".7"></circle><circle cx="10" cy="7.5" r=".7"></circle><circle cx="14" cy="7.5" r=".7"></circle></svg>'
    };
    return icons[name] || icons.book;
}

function subjectIconSvg(name) {
    const icons = {
        flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4"></path><path d="M5 5h11l-2 4 2 4H5"></path></svg>',
        'book-open': '<svg viewBox="0 0 24 24"><path d="M3 5.5A3.5 3.5 0 0 1 6.5 2H11v17H6.5A3.5 3.5 0 0 0 3 22V5.5Z"></path><path d="M21 5.5A3.5 3.5 0 0 0 17.5 2H13v17h4.5A3.5 3.5 0 0 1 21 22V5.5Z"></path></svg>',
        'book-closed': '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"></rect><path d="M9 3v18"></path><path d="M12 7h4"></path></svg>',
        computer: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"></rect><path d="M8 21h8"></path><path d="M12 17v4"></path></svg>',
        atom: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.5"></circle><ellipse cx="12" cy="12" rx="9" ry="3.8"></ellipse><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)"></ellipse><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(120 12 12)"></ellipse></svg>',
        calculator: '<svg viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="2"></rect><path d="M8 6h8v4H8z"></path><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"></path></svg>',
        sigma: '<svg viewBox="0 0 24 24"><path d="M18 4H6l6 8-6 8h12"></path></svg>',
        ruler: '<svg viewBox="0 0 24 24"><path d="m4 17 13-13 3 3L7 20l-3-3Z"></path><path d="m14 7 3 3M11 10l2 2M8 13l3 3"></path></svg>',
        lightbulb: '<svg viewBox="0 0 24 24"><path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M8.5 15.5A7 7 0 1 1 15.5 15.5c-.9.7-1.5 1.4-1.5 2.5h-4c0-1.1-.6-1.8-1.5-2.5Z"></path></svg>',
        brain: '<svg viewBox="0 0 24 24"><path d="M9.5 4A3 3 0 0 0 6 7a3 3 0 0 0-1 5.8A3.5 3.5 0 0 0 9 19h1V5.5A1.5 1.5 0 0 0 9.5 4Z"></path><path d="M14.5 4A3 3 0 0 1 18 7a3 3 0 0 1 1 5.8A3.5 3.5 0 0 1 15 19h-1V5.5A1.5 1.5 0 0 1 14.5 4Z"></path><path d="M6 9h4M14 9h4M7 15h3M14 15h3"></path></svg>',
        microscope: '<svg viewBox="0 0 24 24"><path d="m9 3 5 5"></path><path d="m8 4 2-2 6 6-2 2z"></path><path d="M12 10a5 5 0 0 0-2 9"></path><path d="M5 21h14"></path><path d="M15 12h3v5h-3z"></path></svg>',
        dna: '<svg viewBox="0 0 24 24"><path d="M7 3c0 6 10 12 10 18"></path><path d="M17 3C17 9 7 15 7 21"></path><path d="M8 6h8M8 18h8M10 10h4M10 14h4"></path></svg>',
        planet: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"></circle><path d="M3 14c2 2 7 2 12 0s8-5 6-7"></path></svg>',
        rocket: '<svg viewBox="0 0 24 24"><path d="M14 4c3-2 5-1 6-1 0 1 1 3-1 6l-7 7-4-4 6-8Z"></path><path d="M8 12H4l-2 4 6 1"></path><path d="M12 16v4l-4 2-1-6"></path><circle cx="16" cy="7" r="1.5"></circle></svg>',
        languages: '<svg viewBox="0 0 24 24"><path d="M4 5h8M8 3v2M6 5c0 4 3 7 7 8"></path><path d="M11 7c-1 3-3 5-7 7"></path><path d="m14 20 3-8 3 8M15 17h4"></path></svg>',
        pencil: '<svg viewBox="0 0 24 24"><path d="m4 20 4.5-1 10-10-3.5-3.5-10 10L4 20Z"></path><path d="m13.5 7 3.5 3.5"></path></svg>',
        monument: '<svg viewBox="0 0 24 24"><path d="M3 21h18"></path><path d="M5 18h14"></path><path d="M7 8v10M12 8v10M17 8v10"></path><path d="m3 8 9-5 9 5H3Z"></path></svg>',
        music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l10-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="16" cy="16" r="3"></circle></svg>',
        activity: '<svg viewBox="0 0 24 24"><path d="M3 12h4l2-6 4 12 2-6h6"></path></svg>',
        tools: '<svg viewBox="0 0 24 24"><path d="m14 7 3-3 3 3-3 3"></path><path d="m4 20 11-11"></path><path d="m5 4 4 4-2 2-4-4 2-2Z"></path><path d="m14 14 6 6"></path></svg>',
        circuit: '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2"></circle><circle cx="18" cy="6" r="2"></circle><circle cx="6" cy="18" r="2"></circle><circle cx="18" cy="18" r="2"></circle><path d="M8 6h8M6 8v8M18 8v8M8 18h8M12 6v12"></path></svg>',
        database: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="8" ry="3"></ellipse><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5"></path><path d="M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"></path></svg>',
        sparkles: '<svg viewBox="0 0 24 24"><path d="m12 3 1.3 4.2L17 9l-3.7 1.8L12 15l-1.3-4.2L7 9l3.7-1.8L12 3Z"></path><path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z"></path><path d="m5 3 .7 1.8L7.5 5.5l-1.8.7L5 8l-.7-1.8-1.8-.7 1.8-.7L5 3Z"></path></svg>',
        star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"></path></svg>',
        leaf: '<svg viewBox="0 0 24 24"><path d="M20 4C12 4 5 7 5 14c0 4 3 6 6 6 7 0 9-8 9-16Z"></path><path d="M4 21c3-6 7-9 13-12"></path></svg>',
        heart: '<svg viewBox="0 0 24 24"><path d="M20 5.5a5 5 0 0 0-7.1 0L12 6.4l-.9-.9A5 5 0 0 0 4 12.6l8 8 8-8a5 5 0 0 0 0-7.1Z"></path></svg>',
        shield: '<svg viewBox="0 0 24 24"><path d="M12 3 20 6v6c0 5-3.4 8-8 10-4.6-2-8-5-8-10V6l8-3Z"></path><path d="m8.5 12 2.2 2.2 4.8-5"></path></svg>'
    };
    return icons[name] || appIconSvg(name);
}

function appIconHTML(name, className = 'app-icon') {
    return `<span class="${className}" aria-hidden="true">${appIconSvg(name)}</span>`;
}

function achievementIconSvg(name) {
    const icons = {
        subject: '<svg viewBox="0 0 24 24"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v16H7.5A2.5 2.5 0 0 0 5 21V5.5Z"></path><path d="M5 5.5A2.5 2.5 0 0 1 7.5 8H19"></path><path d="M9 12h6"></path></svg>',
        task: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"></rect><path d="m8 12 3 3 5-6"></path></svg>',
        done: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="m8 12.5 2.7 2.7L16 9.5"></path></svg>',
        note: '<svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7V3Z"></path><path d="M14 3v5h5"></path><path d="M9 13h6"></path><path d="M9 17h4"></path></svg>',
        ai: '<svg viewBox="0 0 24 24"><rect x="5" y="7" width="14" height="11" rx="4"></rect><path d="M12 7V4"></path><circle cx="9" cy="12" r="1"></circle><circle cx="15" cy="12" r="1"></circle><path d="M9.5 15h5"></path><path d="M3 11v3"></path><path d="M21 11v3"></path></svg>',
        streak: '<svg viewBox="0 0 24 24"><path d="M13 3s1 4-2 6c-2.4 1.6-4 3.7-4 6.4A5.5 5.5 0 0 0 12.5 21a5.8 5.8 0 0 0 5.8-5.8c0-3.3-2.2-5.4-4.1-7.2-.9-.8-1.3-2-1.2-5Z"></path><path d="M11 17c0-1.2.8-2 1.8-2.8.6.9 1.2 1.6 1.2 2.7A1.5 1.5 0 0 1 12.5 18 1.5 1.5 0 0 1 11 17Z"></path></svg>',
        level: '<svg viewBox="0 0 24 24"><path d="M12 3 15 9l6 .9-4.5 4.3 1.1 6.1L12 17.3 6.4 20.3l1.1-6.1L3 9.9 9 9l3-6Z"></path></svg>',
        attendance: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="3"></rect><path d="M9 3v4"></path><path d="M15 3v4"></path><path d="m8.5 13 2.2 2.2 4.8-5"></path></svg>',
        average: '<svg viewBox="0 0 24 24"><path d="M4 19h16"></path><path d="M7 16V9"></path><path d="M12 16V5"></path><path d="M17 16v-4"></path><path d="M6 9h2"></path><path d="M11 5h2"></path><path d="M16 12h2"></path></svg>',
        pdf: '<svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7V3Z"></path><path d="M14 3v5h5"></path><path d="M9 13h6"></path><path d="M9 17h3"></path></svg>',
        constant: '<svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 0 1 12-5"></path><path d="M17 4v5h-5"></path><path d="M19 12a7 7 0 0 1-12 5"></path><path d="M7 20v-5h5"></path></svg>',
        lock: '<svg viewBox="0 0 24 24"><rect x="6" y="10" width="12" height="10" rx="3"></rect><path d="M8.5 10V7.8a3.5 3.5 0 0 1 7 0V10"></path></svg>'
    };
    return icons[name] || icons.level;
}

function achievementIconHTML(name, unlocked) {
    const lock = unlocked ? '' : `<span class="achievement-lock" aria-hidden="true">${achievementIconSvg('lock')}</span>`;
    return `<span class="progress-achievement-icon" aria-hidden="true">${achievementIconSvg(name)}${lock}</span>`;
}

function getDashboardIconName(icon) {
    const map = {
        subjects: 'book',
        tasks: 'check',
        calendar: 'calendar',
        grades: 'chart',
        xp: 'trend',
        streak: 'trend',
        assistant: 'bot',
        level: 'trend'
    };
    return map[icon] || 'chart';
}

function getSubjectVisualIconName(icon) {
    const normalized = normalizeSubjectIcon(icon);
    return subjectBookOptions.find(option => option.value === normalized)?.iconName || 'book';
}

function getProfileStatIconName(label, icon) {
    const key = normalizeTutorText(`${label || ''} ${icon || ''}`);
    if (key.includes('materia')) return 'book';
    if (key.includes('tarea')) return 'check';
    if (key.includes('pdf')) return 'file';
    if (key.includes('xp') || key.includes('nivel')) return 'trend';
    if (key.includes('racha') || key.includes('logro')) return 'chart';
    return 'chart';
}

function openSubject(subjectName) {
    notify(`Abriendo ${subjectName}. En la siguiente version tendra su panel propio.`, 'info');
}

function openResource(resourceName) {
    notify(`Abriendo ${resourceName}. Vista simulada por ahora.`, 'info');
}

// ============================================
// NOTAS
// ============================================

function showAddGradeForm() {
    const form = document.getElementById('add-grade-form');
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
}

function hideAddGradeForm() {
    document.getElementById('add-grade-form').style.display = 'none';
}

function addGrade(event) {
    event.preventDefault();

    const subject = document.getElementById('grade-subject').value;
    const evaluation = document.getElementById('grade-evaluation').value;
    const value = parseFloat(document.getElementById('grade-value').value);

    if (value < 0 || value > 10) {
        notify('La nota debe estar entre 0 y 10.', 'error');
        return;
    }

    // Encontrar la tarjeta de la materia y agregar la nota
    const subjectEmojis = {
        'Matematica': '',
        'Fisica': '',
        'Programacion': '',
        'Ingles': ''
    };

    const gradeCard = Array.from(document.querySelectorAll('.grade-card')).find(card => {
        return card.textContent.includes(subject);
    });

    if (gradeCard) {
        const gradesList = gradeCard.querySelector('.grades-list');

        // Crear nuevo elemento de nota
        const newGrade = document.createElement('div');
        newGrade.className = 'grade-item';
        newGrade.innerHTML = `
            <span class="grade-name">${evaluation}</span>
            <span class="grade-value">${value.toFixed(1)}</span>
        `;

        // Insertar antes del promedio
        const averageItem = gradesList.querySelector('.grade-average').closest('.grade-item');
        if (averageItem) {
            gradesList.insertBefore(newGrade, averageItem);
            updateAverageGrade(gradeCard);
        }

        notify(`Nota ${value} registrada para ${subject}.`, 'success');
    }

    // Limpiar formulario
    document.getElementById('add-grade-form').reset();
    hideAddGradeForm();
}

function updateAverageGrade(gradeCard) {
    const grades = Array.from(gradeCard.querySelectorAll('.grade-item:not(:last-child) .grade-value'))
        .map(el => parseFloat(el.textContent))
        .filter(g => !isNaN(g));

    if (grades.length > 0) {
        const average = (grades.reduce((a, b) => a + b, 0) / grades.length).toFixed(2);
        gradeCard.querySelector('.grade-average').textContent = average;
    }
}

// ============================================
// ASISTENTE IA SIMULADO
// ============================================

function generateSummary() {
    const topic = document.getElementById('ai-topic').value.trim();

    if (!topic) {
        notify('Ingresa un tema para usar el asistente IA.', 'error');
        return;
    }

    const summaries = {
        default: ` Resumen de: ${topic}\n\n` +
            `Este es un resumen generado simuladamente sobre "${topic}".\n\n` +
            `Puntos principales:\n` +
            ` Definicion: Explicacion detallada del concepto\n` +
            ` Caracteristicas: Propiedades principales del tema\n` +
            ` Aplicaciones: Usos practicos en la vida real\n` +
            ` Ejemplos: Casos de estudio relevantes\n` +
            ` Importancia: Por qué es importante aprender esto\n\n` +
            `Este resumen fue generado para ayudarte a estudiar de manera eficiente. ` +
            `Utiliza este contenido como base para tu aprendizaje.`
    };

    const summary = summaries.default;

    showAIResult(' Resumen Generado', summary);
}

function generateQuestions() {
    const topic = document.getElementById('ai-topic').value.trim();

    if (!topic) {
        notify('Ingresa un tema para usar el asistente IA.', 'error');
        return;
    }

    const questions = ` Preguntas de Práctica: ${topic}\n\n` +
        `1. Cuáles son los conceptos principales de ${topic}?\n` +
        `   Respuesta: [Tu respuesta aquí]\n\n` +
        `2. ¿Cómo se aplica ${topic} en la práctica?\n` +
        `   Respuesta: [Tu respuesta aquí]\n\n` +
        `3. Cuáles son los errores comunes al estudiar ${topic}?\n` +
        `   Respuesta: [Tu respuesta aquí]\n\n` +
        `4. Explica la relacion entre ${topic} y otros temas relacionados.\n` +
        `   Respuesta: [Tu respuesta aquí]\n\n` +
        `5. Por qué es importante dominar ${topic}?\n` +
        `   Respuesta: [Tu respuesta aquí]`;

    showAIResult(' Preguntas Generadas', questions);
}

function generateFlashcards() {
    const topic = document.getElementById('ai-topic').value.trim();

    if (!topic) {
        notify('Ingresa un tema para usar el asistente IA.', 'error');
        return;
    }

    const flashcards = ` Flashcards para ${topic}\n\n` +
        `\n` +
        ` TARJETA 1                       \n` +
        `\n` +
        ` PREGUNTA:                       \n` +
        ` Qué es ${topic}?               \n` +
        `                                 \n` +
        ` RESPUESTA (Voltea):             \n` +
        ` Definicion detallada...         \n` +
        `\n\n` +
        `\n` +
        ` TARJETA 2                       \n` +
        `\n` +
        ` PREGUNTA:                       \n` +
        ` Caracteristicas de ${topic}      \n` +
        `                                 \n` +
        ` RESPUESTA (Voltea):             \n` +
        ` Listar caracteristicas clave... \n` +
        `\n\n` +
        `\n` +
        ` TARJETA 3                       \n` +
        `\n` +
        ` PREGUNTA:                       \n` +
        ` Aplicaciones prácticas          \n` +
        `                                 \n` +
        ` RESPUESTA (Voltea):             \n` +
        ` Ejemplos de uso...              \n` +
        ``;

    showAIResult(' Flashcards Generadas', flashcards);
}

function showAIResult(title, content) {
    const polishedContent = polishSpanishText(content);
    const polishedTitle = polishSpanishText(title);
    if (appendTutorMessage('bot', polishedContent, polishedTitle)) {
        return;
    }

    const outputSection = document.getElementById('ai-output-section');
    if (!outputSection) return;
    document.getElementById('result-title').textContent = polishedTitle;
    document.getElementById('result-content').textContent = polishedContent;
    outputSection.style.display = 'block';
}

function closeAIResult() {
    const outputSection = document.getElementById('ai-output-section');
    if (outputSection) outputSection.style.display = 'none';
}

function copyToClipboard() {
    const content = document.getElementById('result-content')?.textContent || '';
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(content).then(() => {
            notify('Contenido copiado al portapapeles.', 'success');
        }).catch(() => {
            fallbackCopy(content);
        });
        return;
    }

    fallbackCopy(content);
}

// ============================================
// CALENDARIO PERSONALIZADO
// ============================================

function getSavedEvents() {
    try {
        return JSON.parse(localStorage.getItem('customCalendarEvents')) || [];
    } catch (error) {
        localStorage.removeItem('customCalendarEvents');
        return [];
    }
}

function saveEvents(events) {
    localStorage.setItem('customCalendarEvents', JSON.stringify(events));
}

function addCalendarEventUI() {
    openQuickForm({
        title: 'Nuevo evento',
        submitLabel: 'Agregar evento',
        fields: [
            { name: 'title', label: 'Evento académico', placeholder: 'Ej: Examen de Matematica' },
            { name: 'day', label: 'Día del mes', type: 'number', value: '18' },
            { name: 'type', label: 'Tipo', value: 'exposición' },
            { name: 'time', label: 'Hora o detalle', value: 'Por definir' }
        ],
        onSubmit: values => {
            const event = {
                title: values.title.trim(),
                day: values.day.trim().padStart(2, '0'),
                type: values.type.trim() || 'evento',
                time: values.time.trim() || 'Por definir'
            };

            const events = getSavedEvents();
            events.push(event);
            saveEvents(events);
            renderCalendarEvent(event);
            notify(`Evento "${event.title}" agregado al calendario.`, 'success');
        }
    });
}

function renderSavedCalendarEvents() {
    getSavedEvents().forEach(renderCalendarEvent);
}

function renderCalendarEvent(event) {
    const list = document.getElementById('custom-events-list');
    if (!list) return;

    const item = document.createElement('div');
    item.className = 'event-item event-custom';
    item.innerHTML = `
        <div class="event-date">
            <span class="day">${escapeHTML(event.day)}</span>
            <span class="month">Jun</span>
        </div>
        <div class="event-content">
            <h4>${escapeHTML(event.title)}</h4>
            <p>${escapeHTML(ACEdunityTime.formatTime24ForDisplay(event.time, 'Sin hora'))}</p>
            <span class="event-badge">${escapeHTML(event.type)}</span>
        </div>
    `;

    list.appendChild(item);
}

function fallbackCopy(content) {
    const textarea = document.createElement('textarea');
    textarea.value = content;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    notify('Contenido copiado al portapapeles.', 'success');
}

function downloadResult() {
    const title = document.getElementById('result-title')?.textContent || 'Tutor';
    const content = document.getElementById('result-content')?.textContent || '';

    const element = document.createElement('a');
    element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(content));
    element.setAttribute('download', `${title}.txt`);
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
}

// ============================================
// CALENDARIO
// ============================================

function generateCalendar() {
    const miniCalendar = document.getElementById('mini-calendar');
    const now = new Date(2026, 5, 5); // Junio 5, 2026

    // Crear estructura del calendario
    let html = `
        <div style="margin-bottom: 16px;">
            <h4 style="text-align: center; margin-bottom: 12px; color: var(--text-primary);">Junio 2026</h4>
            <div style="display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px;">
    `;

    // Días de la semana
    const days = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
    days.forEach(day => {
        html += `<div style="text-align: center; font-size: 11px; font-weight: 600; color: var(--text-secondary); padding: 8px 0;">${day}</div>`;
    });

    // Días del mes
    const firstDay = new Date(2026, 5, 1).getDay();
    const daysInMonth = 30;

    // Espacios vacíos antes del primer día
    for (let i = 0; i < firstDay; i++) {
        html += `<div style="padding: 8px; text-align: center; font-size: 12px; color: var(--text-tertiary);">-</div>`;
    }

    // Días del mes
    for (let day = 1; day <= daysInMonth; day++) {
        const isToday = day === 5;
        const hasEvent = [8, 10, 12, 15, 20].includes(day);
        const bgColor = isToday ? 'var(--color-cyan)' : hasEvent ? 'var(--color-purple)' : 'transparent';
        const textColor = (isToday || hasEvent) ? 'white' : 'var(--text-primary)';

        html += `
            <div style="
                padding: 8px;
                text-align: center;
                font-size: 12px;
                font-weight: 600;
                background-color: ${bgColor};
                border-radius: 4px;
                color: ${textColor};
                cursor: pointer;
                transition: transform 200ms ease, background-color 200ms ease, color 200ms ease;
            " onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'">
                ${day}
            </div>
        `;
    }

    html += `</div></div>`;
    miniCalendar.innerHTML = html;
}

// ============================================
// MOCHILA DIGITAL
// ============================================

function downloadResource(filename) {
    notify(`Descarga simulada: ${filename}.`, 'info');
}

// ============================================
// ESPACIO PERSONAL DEL ESTUDIANTE
// ============================================

function getWorkspaceKey() {
    return `acStudyWorkspace:${currentUser?.id || 'guest'}:${academicYearManager.selected()?.id || 'unresolved'}`;
}

const gradebookResetVersion = 'period-gradebook-v1';

function renderSavedSubjects() {}

function renderSavedCalendarEvents() {}

function getEmptyWorkspace() {
    return {
        subjects: [],
        tasks: [],
        events: [],
        grades: [],
        attendance: [],
        resources: [],
        xp: 0,
        streak: 0,
        recent: []
    };
}

function loadWorkspace() {
    if (!currentUser?.email) return getEmptyWorkspace();

    try {
        const workspace = { ...getEmptyWorkspace(), ...JSON.parse(localStorage.getItem(getWorkspaceKey())) };
        if (workspace.gradebookResetVersion !== gradebookResetVersion) {
            workspace.grades = [];
            workspace.gradebookResetVersion = gradebookResetVersion;
            workspace.recent = [
                { text: 'La libreta de calificaciones inició desde cero con el nuevo sistema por periodos.', time: 'Ahora' },
                ...(workspace.recent || [])
            ].slice(0, 6);
            localStorage.setItem(getWorkspaceKey(), JSON.stringify(workspace));
        }
        return workspace;
    } catch (error) {
        localStorage.removeItem(getWorkspaceKey());
        return getEmptyWorkspace();
    }
}

function saveWorkspace(workspace) {
    if (!currentUser?.email) return;
    localStorage.setItem(getWorkspaceKey(), JSON.stringify(workspace));
}

function ensureWorkspace() {
    if (!currentUser?.email) return;
    if (!localStorage.getItem(getWorkspaceKey())) {
        saveWorkspace(getEmptyWorkspace());
    }
}

function addRecent(workspace, text) {
    workspace.recent = [
        { text, time: 'Ahora' },
        ...(workspace.recent || [])
    ].slice(0, 6);
}

function addXP(workspace, amount) {
    workspace.xp = Math.max(0, (workspace.xp || 0) + amount);
    workspace.streak = workspace.xp > 0 ? Math.max(1, workspace.streak || 0) : 0;
}

function getLevel(xp) {
    return Math.max(1, Math.floor((xp || 0) / 250) + 1);
}

function getAverageGrade(workspace) {
    if (!workspace.grades.length) return 0;
    const grouped = workspace.grades.reduce((acc, grade) => {
        const subject = grade.subject || 'General';
        acc[subject] = acc[subject] || [];
        acc[subject].push(grade);
        return acc;
    }, {});
    const subjectAverages = Object.values(grouped)
        .map(grades => getSubjectGradeSummary(grades).average)
        .filter(value => value !== null);
    if (!subjectAverages.length) return 0;
    return subjectAverages.reduce((sum, value) => sum + value, 0) / subjectAverages.length;
}

function getNextEvent(workspace) {
    return workspace.events[0] || null;
}

function refreshWorkspaceUI() {
    const workspace = loadWorkspace();
    renderDashboard(workspace);
    renderSubjects(workspace);
    renderTasks(workspace);
    renderCalendarSection(workspace);
    renderEvaluations(workspace);
    renderGrades(workspace);
    renderAttendance(workspace);
    renderProgress(workspace);
    renderBackpack(workspace);
    updateGradeSubjectOptions(workspace);
}

function legacyShowAppWithLocalWorkspace() {
    ensureWorkspace();
    showPage('app-page');
    updateDashboardGreeting();
    refreshWorkspaceUI();
    navigateTo('dashboard');
}

function legacyHandleRegisterWithLocalWorkspace(event) {
    event.preventDefault();
    clearAuthMessages();

    const name = document.getElementById('register-name').value.trim();
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value.trim();

    if (!name || !email || !password) {
        setAuthMessage('register', 'Completa nombre, correo y contraseña para crear tu cuenta.', 'error');
        return;
    }

    const users = getUsers();
    const createdAt = new Date().toISOString();
    users[email] = {
        password,
        name,
        role: 'Estudiante',
        career: 'Informatica',
        bio: 'Construyendo mi camino de aprendizaje.',
        interests: 'Organización académica, IA educativa, productividad',
        avatarStyle: 'initials',
        avatarText: '',
        createdAt,
        goals: []
    };
    saveUsers(users);

    currentUser = getPublicUser(email, users[email]);
    localStorage.setItem('currentUser', JSON.stringify(currentUser));
    saveWorkspace(getEmptyWorkspace());

    document.getElementById('register-name').value = '';
    document.getElementById('register-email').value = '';
    document.getElementById('register-password').value = '';

    showApp();
    notify('Bienvenido a AC Edunity. Empieza creando tu primera materia.', 'success');
}

function legacyHandleLoginWithLocalWorkspace(event) {
    event.preventDefault();
    clearAuthMessages();

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value.trim();
    const users = getUsers();

    if (users[email] && users[email].password === password) {
        currentUser = getPublicUser(email, users[email]);
        localStorage.setItem('currentUser', JSON.stringify(currentUser));
        ensureWorkspace();
        document.getElementById('login-email').value = '';
        document.getElementById('login-password').value = '';
        showApp();
        notify('Sesión iniciada correctamente.', 'success');
        playInterfaceSound();
    } else {
        setAuthMessage('login', 'Correo o contraseña incorrectos. Revisa tus datos o crea una cuenta nueva.', 'error');
    }
}


const FIVE_DAY_LABELS = Object.freeze([
    { key: 'sun', short: 'Dom', full: 'Domingo' },
    { key: 'mon', short: 'Lun', full: 'Lunes' },
    { key: 'tue', short: 'Mar', full: 'Martes' },
    { key: 'wed', short: 'Mié', full: 'Miércoles' },
    { key: 'thu', short: 'Jue', full: 'Jueves' },
    { key: 'fri', short: 'Vie', full: 'Viernes' },
    { key: 'sat', short: 'Sáb', full: 'Sábado' }
]);
const FIVE_DAY_BLOCK_ANCHOR_UTC = Date.UTC(2026, 6, 31);
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
let weeklyActivityRequestId = 0;

function getGuayaquilDateParts() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Guayaquil',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return {
        year: Number(values.year),
        month: Number(values.month),
        day: Number(values.day)
    };
}

function getFiveDayPlaceholders() {
    const today = getGuayaquilDateParts();
    const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
    const daysSinceAnchor = Math.floor((todayUtc - FIVE_DAY_BLOCK_ANCHOR_UTC) / DAY_IN_MILLISECONDS);
    const blockIndex = Math.floor(daysSinceAnchor / 5);
    const blockStartUtc = FIVE_DAY_BLOCK_ANCHOR_UTC + (blockIndex * 5 * DAY_IN_MILLISECONDS);

    return Array.from({ length: 5 }, (_, offset) => {
        const date = new Date(blockStartUtc + (offset * DAY_IN_MILLISECONDS));
        const label = FIVE_DAY_LABELS[date.getUTCDay()];
        return {
            activityDate: date.toISOString().slice(0, 10),
            dayKey: label.key,
            day: label.short,
            fullDay: label.full,
            points: 0,
            activityCount: 0
        };
    });
}

function normalizeFiveDayActivityRows(rows) {
    const source = Array.isArray(rows) ? rows.slice(0, 5) : [];
    const placeholders = getFiveDayPlaceholders();

    return placeholders.map((fallback, index) => {
        const row = source[index] || {};
        const knownLabel = FIVE_DAY_LABELS.find(label => label.key === row.day_key);
        return {
            activityDate: String(row.activity_date || fallback.activityDate),
            dayKey: knownLabel?.key || fallback.dayKey,
            day: String(row.day_label || knownLabel?.short || fallback.day),
            fullDay: String(row.full_day || knownLabel?.full || fallback.fullDay),
            points: Math.max(0, Number(row.points) || 0),
            activityCount: Math.max(0, Number(row.activity_count ?? row.activityCount ?? row.activitycount) || 0)
        };
    });
}

// Presentation only: mouse/keyboard/touch share the same verified daily summary.
function handleWeeklyActivityTooltip(event) {
    const grid = event.currentTarget;
    const day = event.target.closest('button.weekly-activity-day');
    if (!day || !grid?.contains(day)) return;
    if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        day.removeAttribute('data-tooltip-open');
        day.setAttribute('data-tooltip-dismissed', '');
    } else if (event.type === 'focusout') {
        if (event.relatedTarget && day.contains(event.relatedTarget)) return;
        day.removeAttribute('data-tooltip-open');
        day.removeAttribute('data-tooltip-dismissed');
    } else if (event.type === 'click') {
        const open = !day.hasAttribute('data-tooltip-open');
        grid.querySelectorAll('.weekly-activity-day').forEach(button => {
            button.removeAttribute('data-tooltip-open');
            button.removeAttribute('data-tooltip-dismissed');
        });
        day.toggleAttribute('data-tooltip-open', open);
        day.toggleAttribute('data-tooltip-dismissed', !open);
        day.focus({ preventScroll: true });
    }
}

function weeklyActivityGridHTML(rows, { loading = false } = {}) {
    const safeRows = normalizeFiveDayActivityRows(rows);
    const maxPoints = Math.max(1, ...safeRows.map(item => item.points));

    return `
        <div class="weekly-activity-grid${loading ? ' is-loading' : ''}${safeRows.some(item => item.points > 0) ? '' : ' is-empty'}" aria-label="Actividad académica en un periodo móvil de cinco días" onclick="handleWeeklyActivityTooltip(event)" onkeydown="handleWeeklyActivityTooltip(event)" onfocusout="handleWeeklyActivityTooltip(event)">
            ${safeRows.map((item, index) => {
                const height = item.points > 0 ? Math.max(22, Math.round((item.points / maxPoints) * 100)) : 0;
                const pointLabel = item.points === 1 ? 'punto' : 'puntos';
                const activityLabel = item.activityCount === 1 ? 'actividad' : 'actividades';
                const activitySummary = item.activityCount > 0
                    ? `${item.points} ${pointLabel} en ${item.activityCount} ${activityLabel}`
                    : `${item.points} ${pointLabel}`;
                const description = loading
                    ? `Cargando actividad del ${item.fullDay}`
                    : item.points > 0
                        ? `Actividad del ${item.fullDay.toLowerCase()}: ${activitySummary}`
                        : `Actividad del ${item.fullDay.toLowerCase()}: sin actividad`;
                const tooltip = loading
                    ? `Cargando ${item.fullDay}`
                    : item.points > 0
                        ? `${item.fullDay}: ${activitySummary}`
                        : `${item.fullDay}: sin actividad`;
                const tooltipId = `weekly-activity-tooltip-${index}`;

                return `
                    <button type="button" class="weekly-activity-day${!loading && item.points > 0 ? ' has-activity' : ''}" tabindex="0" aria-label="${escapeHTML(description)}" aria-describedby="${tooltipId}" data-tooltip="${escapeHTML(tooltip)}">
                        <span class="weekly-activity-track" aria-hidden="true">
                            <span class="weekly-activity-bar${item.points === 0 ? ' is-empty' : ''}" style="--weekly-bar-height:${loading ? 18 : height}%"></span>
                        </span>
                        <span class="weekly-activity-label" aria-hidden="true">${escapeHTML(item.day)}</span>
                        <span class="weekly-activity-tooltip" role="tooltip" id="${tooltipId}">
                            <strong>${escapeHTML(item.fullDay)}</strong>
                            <span>${loading ? 'Cargando actividad…' : item.points > 0 ? `${item.points} ${pointLabel}` : 'Sin actividad registrada'}</span>
                            ${!loading && item.activityCount > 0 ? `<small>${item.activityCount} ${activityLabel} ${item.activityCount === 1 ? 'registrada' : 'registradas'}</small>` : ''}
                        </span>
                    </button>
                `;
            }).join('')}
        </div>
    `;
}

function weeklyActivityInitialHTML() {
    return `
        <div class="card weekly-progress-card dashboard-panel-card" data-dashboard-module="weekly">
            <div class="panel-title">
                ${appIconHTML('chart', 'panel-icon panel-icon-chart dashboard-icon')}
                <div>
                    <h3>Progreso semanal</h3>
                    <p>Consulta tu actividad académica en un periodo móvil de cinco días.</p>
                </div>
            </div>
            <div class="weekly-activity-content" aria-live="polite" aria-busy="true">
                ${weeklyActivityGridHTML([], { loading: true })}
                <p class="chart-caption">Cargando tu actividad…</p>
            </div>
        </div>
    `;
}

function renderWeeklyActivityState(rows, status = 'ready') {
    const container = document.querySelector('.weekly-activity-content');
    if (!container) return;

    if (status === 'loading') {
        container.setAttribute('aria-busy', 'true');
        container.innerHTML = `
            ${weeklyActivityGridHTML([], { loading: true })}
            <p class="chart-caption">Cargando tu actividad…</p>
        `;
        return;
    }

    container.setAttribute('aria-busy', 'false');

    if (status === 'error') {
        container.innerHTML = `
            ${weeklyActivityGridHTML([])}
            <div class="weekly-activity-message is-error" role="alert">
                <p>No se pudo cargar tu actividad.</p>
                <button type="button" class="weekly-activity-retry" onclick="refreshActivityChart()">Reintentar</button>
            </div>
        `;
        return;
    }

    const safeRows = normalizeFiveDayActivityRows(rows);
    const hasActivity = safeRows.some(item => item.points > 0);
    container.innerHTML = `
        ${weeklyActivityGridHTML(safeRows)}
        ${hasActivity
            ? '<p class="chart-caption">Tus barras crecen con la actividad académica registrada.</p>'
            : emptyStateHTML({ icon: 'history', title: 'Tu actividad comienza aquí', description: 'Tus avances aparecerán cuando registres actividad académica.', variant: 'compact' })}
    `;
}

function waitForActivityRefresh(delay) {
    return new Promise(resolve => window.setTimeout(resolve, delay));
}

async function refreshActivityChart({ confirmMutation = false } = {}) {
    const safeUserId = String(currentUser?.id || '');
    const academicScope = academicYearManager.scope();
    const requestId = ++weeklyActivityRequestId;
    renderWeeklyActivityState([], 'loading');

    if (!safeUserId || !academicScope.yearId) {
        renderWeeklyActivityState([], 'ready');
        return [];
    }

    let latestRows = [];

    try {
        const { data, error } = await getSupabaseClient().rpc('get_five_day_activity', { p_academic_year_id: academicScope.yearId });
        if (!academicYearManager.matches(academicScope)) return [];
        if (requestId !== weeklyActivityRequestId || String(currentUser?.id || '') !== safeUserId) return [];
        if (error) throw error;
        latestRows = data;

        renderWeeklyActivityState(latestRows, 'ready');
        return normalizeFiveDayActivityRows(latestRows);
    } catch (error) {
        if (!academicYearManager.matches(academicScope)) return [];
        if (requestId !== weeklyActivityRequestId || String(currentUser?.id || '') !== safeUserId) return [];
        console.error('No se pudo cargar el progreso de cinco días.', {
            code: error?.code || null,
            message: error?.message || 'Error desconocido'
        });
        renderWeeklyActivityState([], 'error');
        return [];
    }
}

async function refreshActivityChartAfterMutation() {
    // La solicitud posterior a la mutación obtiene un id nuevo e invalida
    // cualquier respuesta inicial que siga pendiente.
    await Promise.resolve();
    return refreshActivityChart({ confirmMutation: true });
}

const ACADEMIC_ACTIVITY_TYPES = new Set([
    'task_created',
    'task_completed',
    'grade_recorded',
    'resource_added',
    'event_created',
    'attendance_recorded'
]);

async function waitForAcademicActivityEvent(sourceId, activityType, attempts = 4) {
    const safeSourceId = String(sourceId || '');
    const safeUserId = String(currentUser?.id || '');
    if (!safeSourceId || !safeUserId || !ACADEMIC_ACTIVITY_TYPES.has(activityType)) return false;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (String(currentUser?.id || '') !== safeUserId) return false;
        const { data, error } = await academicTable('user_activity_events')
            .select('id')
            .eq('user_id', safeUserId)
            .eq('source_id', safeSourceId)
            .eq('activity_type', activityType)
            .maybeSingle();

        if (error) {
            console.error('[ACTIVITY CONFIRMATION]', {
                activityType,
                code: error?.code || null,
                message: error?.message || 'Error desconocido'
            });
            return false;
        }
        if (data?.id) return true;
        if (attempt < attempts - 1) await waitForActivityRefresh(140);
    }
    return false;
}

async function refreshActivityAfterSourceMutation(sourceId, activityType) {
    const safeUserId = String(currentUser?.id || '');
    await waitForAcademicActivityEvent(sourceId, activityType, 4);
    if (!safeUserId || String(currentUser?.id || '') !== safeUserId) return [];
    return refreshActivityChartAfterMutation();
}

function clearWeeklyActivityState() {
    weeklyActivityRequestId += 1;
    renderWeeklyActivityState([], 'ready');
}

function renderDashboard(workspace) {
    const section = document.getElementById('dashboard');
    if (!section) return;

    const firstName = currentUser?.name ? currentUser.name.split(' ')[0] : 'Estudiante';
    const pending = workspace.tasks.filter(task => task.status !== 'completed').length;
    const completed = workspace.tasks.filter(task => task.status === 'completed').length;
    const nextEvent = getNextEvent(workspace);
    const average = getAverageGrade(workspace);
    const level = getLevel(workspace.xp);
    const isEmpty = !workspace.subjects.length && !workspace.tasks.length && !workspace.events.length && !(workspace.evaluations || []).length && !workspace.grades.length && !workspace.resources.length;

    section.innerHTML = `
        <div class="section-header">
            <h1>Hola ${escapeHTML(firstName)}</h1>
            <p class="subtitle">${isEmpty ? 'Bienvenido a AC Edunity. Empieza creando tu primera materia.' : 'Este es el resumen actualizado de tu espacio académico.'}</p>
        </div>

        <div class="dashboard-grid">
            ${dashboardCard('subjects', 'Materias Activas', workspace.subjects.length, workspace.subjects.length ? 'Materias creadas por ti' : 'Sin materias todavía', workspace.subjects.length ? 100 : 0)}
            ${dashboardCard('tasks', 'Tareas Pendientes', pending, `${completed} completadas`, workspace.tasks.length ? Math.round((completed / workspace.tasks.length) * 100) : 0)}
            ${dashboardCard('calendar', 'Próximo evento', nextEvent ? nextEvent.title : 'Sin eventos', nextEvent ? `${nextEvent.day} - ${nextEvent.type}` : 'Agenda tu primer examen o entrega', nextEvent ? 70 : 0)}
            ${dashboardCard('grades', 'Promedio Actual', average ? average.toFixed(2) : '--', workspace.grades.length ? `${workspace.grades.length} notas registradas` : 'Aún no hay notas', average ? average * 10 : 0)}
            ${dashboardCard('xp', 'XP Acumulado', workspace.xp || 0, `Nivel ${level}`, Math.min(100, ((workspace.xp || 0) % 250) / 2.5))}
            ${dashboardCard('streak', 'Racha de estudio', workspace.streak || 0, 'días activos', workspace.streak ? 100 : 0)}
            ${dashboardCard('AI', 'Recomendación IA', workspace.resources.length ? 'Repasa un PDF' : 'Sube un apunte', workspace.resources.length ? 'Tutor puede crear cuestionarios' : 'Sube tus apuntes y estudia con ayuda de Tutor', workspace.resources.length ? 85 : 25)}
        </div>

        <div class="dashboard-row">
            <div class="card starter-card">
                <h3>Centro del estudiante</h3>
                <ol class="starter-list">
                    <li class="${workspace.subjects.length ? 'done' : ''}">Crea una materia</li>
                    <li class="${workspace.tasks.length ? 'done' : ''}">Agrega una tarea</li>
                    <li class="${workspace.events.length ? 'done' : ''}">Agenda un examen</li>
                    <li class="${workspace.resources.length ? 'done' : ''}">Sube un apunte</li>
                    <li class="${workspace.resources.some(resource => resource.usedAI) ? 'done' : ''}">Pregunta a la IA</li>
                </ol>
            </div>

            <div class="card">
                <h3>Actividad reciente</h3>
                ${workspace.recent.length ? `
                    <ul class="activity-list">${workspace.recent.map(item => `
                        <li><span class="activity-time">${escapeHTML(item.time)}</span><span class="activity-text">${escapeHTML(item.text)}</span></li>
                    `).join('')}</ul>
                ` : emptyStateHTML('Tu actividad aparecerá cuando empieces a usar la plataforma.', 'Crear primera materia', 'addSubjectUI()')}
            </div>



            ${weeklyActivityInitialHTML()}
        </div>
    `;
    queueMicrotask(() => refreshActivityChart());
}

function dashboardCard(icon, label, value, subtext, progress) {
    return `
        <div class="stat-card">
            <div class="stat-header">${appIconHTML(getDashboardIconName(icon), `stat-icon stat-icon-${escapeHTML(icon)} dashboard-icon`)}<span class="stat-label">${escapeHTML(label)}</span></div>
            <div class="stat-value">${escapeHTML(value)}</div>
            <div class="stat-subtext">${escapeHTML(subtext)}</div>
            <div class="progress-bar"><div class="progress-fill" style="width:${Math.max(0, Math.min(100, progress))}%"></div></div>
        </div>
    `;
}

function emptyStateHTML(message, buttonText, action) {
    return `
        <div class="empty-state">
            <div class="empty-icon"></div>
            <h3>${escapeHTML(message)}</h3>
            <button class="btn-primary btn-small" onclick="${action}">${escapeHTML(buttonText)}</button>
        </div>
    `;
}

function addSubjectUI() {
    openQuickForm({
        title: 'Crear materia',
        submitLabel: 'Guardar materia',
        fields: [
            { name: 'name', label: 'Nombre de la materia', placeholder: 'Ej: Matemática' },
            { name: 'color', label: 'Color identificador', type: 'select', options: subjectColorOptions }
        ],
        onSubmit: values => {
            const workspace = loadWorkspace();
            const subject = {
                id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                name: values.name.trim(),
                color: values.color || 'Morado',
                createdAt: new Date().toISOString()
            };
            workspace.subjects.push(subject);
            addXP(workspace, 30);
            addRecent(workspace, `Creaste la materia ${subject.name}.`);
            saveWorkspace(workspace);
            refreshWorkspaceUI();
            notify(`Materia "${subject.name}" creada correctamente.`, 'success');
        }
    });
}

function renderSubjects(workspace) {
    const grid = document.querySelector('.subjects-grid');
    if (!grid) return;

    grid.innerHTML = workspace.subjects.length ? workspace.subjects.map(subject => {
        const taskCount = workspace.tasks.filter(task => task.subject === subject.name).length;
        const completed = workspace.tasks.filter(task => task.subject === subject.name && task.status === 'completed').length;
        const progress = taskCount ? Math.round((completed / taskCount) * 100) : 0;
        return `
            <div class="subject-card subject-custom">
                <div class="subject-header"><h3>${escapeHTML(subject.name)}</h3><span class="subject-icon"></span></div>
                <div class="subject-stats">
                    <div class="stat"><span class="stat-name">Progreso</span><span class="stat-num">${progress}%</span></div>
                    <div class="stat"><span class="stat-name">Tareas</span><span class="stat-num">${taskCount}</span></div>
                    <div class="stat"><span class="stat-name">Color</span><span class="stat-num">${escapeHTML(subject.color)}</span></div>
                </div>
                <div class="progress-bar"><div class="progress-fill" style="width:${progress}%"></div></div>
                <p class="last-activity">Ultima actividad: creada por el estudiante</p>
                <button class="btn-secondary btn-small" data-subject-id="${escapeHTML(subject.id)}">Acceder</button>
            </div>
        `;
    }).join('') : emptyStateHTML('No tienes materias registradas todavía.', 'Crear primera materia', 'addSubjectUI()');

    grid.querySelectorAll('[data-subject-id]').forEach(button => {
        button.addEventListener('click', () => {
            const subject = workspace.subjects.find(item => item.id === button.dataset.subjectId);
            if (subject) openSubject(subject.name);
        });
    });
}

function addTaskUI() {
    const workspace = loadWorkspace();
    const subjectOptions = workspace.subjects.length ? workspace.subjects.map(subject => subject.name) : ['General'];
    openQuickForm({
        title: 'Agregar tarea',
        submitLabel: 'Guardar tarea',
        fields: [
            { name: 'title', label: 'Tarea', placeholder: 'Ej: Taller de funciones' },
            { name: 'subject', label: 'Materia', type: 'select', options: subjectOptions },
            { name: 'due', label: 'Fecha o detalle', value: 'Proximamente' }
        ],
        onSubmit: values => {
            const fresh = loadWorkspace();
            fresh.tasks.push({
                id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                title: values.title.trim(),
                subject: values.subject,
                due: values.due.trim(),
                status: 'pending'
            });
            addXP(fresh, 15);
            addRecent(fresh, `Agregaste la tarea ${values.title.trim()}.`);
            saveWorkspace(fresh);
            refreshWorkspaceUI();
            notify('Tarea agregada correctamente.', 'success');
        }
    });
}

function renderTasks(workspace) {
    const list = document.getElementById('tasks-list');
    if (!list) return;

    list.innerHTML = workspace.tasks.length ? workspace.tasks.map(task => `
        <div class="task-item" data-status="${escapeHTML(task.status)}" data-id="${escapeHTML(task.id)}">
            <div class="task-checkbox"><input type="checkbox" onclick="toggleTask(this)" ${task.status === 'completed' ? 'checked' : ''}></div>
            <div class="task-content">
                <h4>${escapeHTML(task.title)}</h4>
                <p class="task-subject">Materia: ${escapeHTML(task.subject)}</p>
                <p class="task-date">${task.status === 'completed' ? 'Completada' : `Vence: ${escapeHTML(task.due)}`}</p>
            </div>
            <div class="task-priority ${task.status === 'completed' ? 'low' : 'medium'}">${task.status === 'completed' ? 'Completada' : 'Pendiente'}</div>
        </div>
    `).join('') : emptyStateHTML('No tienes tareas pendientes.', 'Agregar tarea', 'addTaskUI()');
}

function toggleTask(checkbox) {
    const taskItem = checkbox.closest('.task-item');
    const taskId = taskItem?.dataset.id;
    const workspace = loadWorkspace();
    const task = workspace.tasks.find(item => item.id === taskId);
    if (!task) return;

    task.status = checkbox.checked ? 'completed' : 'pending';
    if (checkbox.checked) {
        addXP(workspace, 25);
        addRecent(workspace, `Completaste la tarea ${task.title}.`);
    }
    saveWorkspace(workspace);
    refreshWorkspaceUI();
}

function filterTasks(filter, button) {
    currentTaskFilter = filter || 'all';
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    if (button) button.classList.add('active');
    renderTasks(loadWorkspace());
}

function addCalendarEventUI() {
    openQuickForm({
        title: 'Agendar evento',
        submitLabel: 'Guardar evento',
        fields: [
            { name: 'title', label: 'Evento académico', placeholder: 'Ej: Examen de Matematica' },
            { name: 'day', label: 'Fecha o día', value: 'Por definir' },
            { name: 'type', label: 'Tipo', type: 'select', options: eventTypeOptions },
            { name: 'time', label: 'Hora o detalle', value: 'Por definir' }
        ],
        onSubmit: values => {
            const workspace = loadWorkspace();
            workspace.events.push({
                id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                title: values.title.trim(),
                day: values.day.trim(),
                type: values.type,
                time: values.time.trim()
            });
            addXP(workspace, 20);
            addRecent(workspace, `Agendaste ${values.title.trim()}.`);
            saveWorkspace(workspace);
            refreshWorkspaceUI();
            notify('Evento agregado al calendario.', 'success');
        }
    });
}

function calendarAgendaActionHTML(icon, label, attribute, id, danger = false) {
    const graphic = icon === 'eye'
        ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
        : taskCardIcon(icon === 'trash' ? 'delete' : icon);
    return `<button class="calendar-agenda-action${danger ? ' calendar-agenda-danger' : ''}" type="button" ${attribute}="${escapeHTML(id)}" aria-label="${escapeHTML(label)}" data-tooltip="${escapeHTML(label)}">${graphic}</button>`;
}

function renderCalendarSection(workspace) {
    const container = document.querySelector('.calendar-container');
    if (!container) return;

    container.innerHTML = `
        <div class="calendar-mini" id="mini-calendar"></div>
        <div class="events-list">
            <h3>Agenda académica</h3>
            <div id="custom-events-list">
                ${workspace.events.length ? workspace.events.map(event => `
                    <div class="event-item event-custom">
                        <div class="event-date"><span class="day">${escapeHTML(event.day)}</span><span class="month">AC</span></div>
                        <div class="event-content"><h4>${escapeHTML(event.title)}</h4><p>${escapeHTML(ACEdunityTime.formatTime24ForDisplay(event.time, 'Sin hora'))}</p><span class="event-badge">${escapeHTML(event.type)}</span></div>
                    </div>
                `).join('') : emptyStateHTML('No tienes eventos programados.', 'Agendar evento', 'addCalendarEventUI()')}
            </div>
        </div>
    `;
    generateCalendar();
}

function getCalendarDateKey(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getEventDateKey(event) {
    const source = String(event.date || event.day || '').trim();
    const match = source.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
}

function changeCalendarMonth(offset) {
    calendarViewDate = new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth() + offset, 1);
    generateCalendar();
}

function generateCalendar() {
    const miniCalendar = document.getElementById('mini-calendar');
    if (!miniCalendar) return;

    const workspace = loadWorkspace();
    const year = calendarViewDate.getFullYear();
    const month = calendarViewDate.getMonth();
    const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const visibleCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    const todayKey = getCalendarDateKey(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

    const calendarItems = [
        ...workspace.events,
        ...(workspace.evaluations || []).filter(evaluation => evaluation.showInCalendar),
        ...(typeof getGoalsProjectsCalendarItems === 'function' ? getGoalsProjectsCalendarItems(workspace) : [])
    ];
    const eventsByDate = calendarItems.reduce((acc, event) => {
        const dateKey = getEventDateKey(event);
        if (dateKey) {
            acc[dateKey] = acc[dateKey] || [];
            acc[dateKey].push(event);
        }
        return acc;
    }, {});

    let html = `
        <div class="calendar-toolbar">
            <button class="calendar-month-btn" type="button" onclick="changeCalendarMonth(-1)" aria-label="Mes anterior">‹</button>
            <div class="calendar-title-block">
                <div class="calendar-title">${monthNames[month]} ${year}</div>
                <p>Calendario académico mensual</p>
            </div>
            <button class="calendar-month-btn" type="button" onclick="changeCalendarMonth(1)" aria-label="Mes siguiente">›</button>
        </div>
        <div class="calendar-grid calendar-grid-wide">
    `;
    ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach(day => {
        html += `<div class="calendar-day-label">${day}</div>`;
    });
    for (let i = 0; i < visibleCells; i++) {
        const day = i - firstWeekday + 1;
        if (day < 1 || day > daysInMonth) {
            html += '<div class="calendar-day muted">-</div>';
        } else {
            const dateKey = getCalendarDateKey(year, month, day);
            const dayEvents = eventsByDate[dateKey] || [];
            const title = dayEvents.map(event => event.title).join(', ');
            html += `
                <div class="calendar-day ${dayEvents.length ? 'has-event' : ''} ${dateKey === todayKey ? 'is-today' : ''}" tabindex="0" aria-label="${escapeHTML(`${day} de ${monthNames[month]} de ${year}${dayEvents.length ? `: ${dayEvents.length} actividades. ${title}` : ': sin actividades'}`)}" ${dateKey === todayKey ? 'aria-current="date"' : ''} title="${escapeHTML(title)}">
                    <span class="calendar-day-number">${day}</span>
                    ${dayEvents.length ? `<span class="calendar-event-marker">${dayEvents.length}</span>` : ''}
                </div>
            `;
        }
    }
    html += '</div>';
    miniCalendar.innerHTML = html;
}

function showAddGradeForm() {
    const workspace = loadWorkspace();
    const subjectOptions = workspace.subjects.length ? workspace.subjects.map(subject => subject.name) : ['General'];
    openQuickForm({
        title: 'Agregar nota',
        submitLabel: 'Guardar nota',
        fields: [
            { name: 'subject', label: 'Materia', type: 'select', options: subjectOptions },
            { name: 'evaluation', label: 'Evaluacion', placeholder: 'Ej: Parcial 1' },
            { name: 'value', label: 'Nota (0-10)', type: 'number', placeholder: '8.5' }
        ],
        onSubmit: values => {
            const value = Number(values.value);
            if (Number.isNaN(value) || value < 0 || value > 10) {
                notify('La nota debe estar entre 0 y 10.', 'error');
                return;
            }
            const fresh = loadWorkspace();
            fresh.grades.push({ id: String(Date.now()), subject: values.subject, evaluation: values.evaluation.trim(), value });
            addXP(fresh, 20);
            addRecent(fresh, `Registraste una nota en ${values.subject}.`);
            saveWorkspace(fresh);
            refreshWorkspaceUI();
            notify('Nota guardada correctamente.', 'success');
        }
    });
}

function hideAddGradeForm() {}

function renderGrades(workspace) {
    const container = document.querySelector('.grades-container');
    if (!container) return;

    if (!workspace.grades.length) {
        container.innerHTML = emptyStateHTML('No has registrado calificaciones.', 'Agregar calificación', 'showAddGradeForm()');
        return;
    }

    const average = getAverageGrade(workspace);
    const grouped = workspace.grades.reduce((acc, grade) => {
        const subject = grade.subject || 'General';
        acc[subject] = acc[subject] || [];
        acc[subject].push(grade);
        return acc;
    }, {});

    const subjectRows = Object.entries(grouped).map(([subject, grades]) => {
        const sortedGrades = [...grades].sort((a, b) => {
            if (gradeSortMode === 'date') return (b.date || '').localeCompare(a.date || '');
            if (gradeSortMode === 'high') return getGradeFinalValue(b) - getGradeFinalValue(a);
            if (gradeSortMode === 'low') return getGradeFinalValue(a) - getGradeFinalValue(b);
            return (a.evaluation || '').localeCompare(b.evaluation || '');
        });
        const subjectAverage = sortedGrades.reduce((sum, grade) => sum + getGradeFinalValue(grade), 0) / sortedGrades.length;
        return { subject, grades: sortedGrades, average: subjectAverage };
    }).sort((a, b) => a.subject.localeCompare(b.subject));

    if (gradeSortMode === 'high') subjectRows.sort((a, b) => b.average - a.average);
    if (gradeSortMode === 'low') subjectRows.sort((a, b) => a.average - b.average);

    container.innerHTML = `
        <div class="grades-toolbar">
            <div class="grade-summary">
                <strong>Promedio general: ${average.toFixed(2)}</strong>
                <span class="grade-status ${getGradeStatus(average).replace(' ', '-')}">${getGradeStatus(average)}</span>
            </div>
            <select onchange="setGradeSort(this.value)">
                <option value="subject" ${gradeSortMode === 'subject' ? 'selected' : ''}>Ordenar por materia</option>
                <option value="date" ${gradeSortMode === 'date' ? 'selected' : ''}>Ordenar por fecha</option>
                <option value="high" ${gradeSortMode === 'high' ? 'selected' : ''}>Nota mayor</option>
                <option value="low" ${gradeSortMode === 'low' ? 'selected' : ''}>Nota menor</option>
            </select>
        </div>
        <div class="gradebook-panel">
            <div class="gradebook-header">
                <span>Materia</span>
                <span>Calificaciónes registradas</span>
                <span>Promedio</span>
            </div>
            <div class="gradebook-body">
                ${subjectRows.map(row => `
                    <div class="gradebook-row">
                        <div class="gradebook-subject">
                            <strong>${escapeHTML(row.subject)}</strong>
                            <small>${row.grades.length} ${row.grades.length === 1 ? 'calificación' : 'calificaciones'}</small>
                        </div>
                        <div class="gradebook-scores">
                            ${row.grades.map(grade => {
                                const items = getGradeItems(grade);
                                const value = getGradeFinalValue(grade);
                                const status = getGradeStatus(value).replace(' ', '-');
                                const itemLabel = items.length === 1 ? '1 actividad' : `${items.length} actividades`;
                                return `
                                    <div class="gradebook-score ${status} ${items.length > 1 ? 'has-items' : ''}" title="${escapeHTML(grade.evaluation || 'Calificación')} - ${escapeHTML(itemLabel)}">
                                        <button class="score-action score-edit" data-grade-edit="${escapeHTML(grade.id)}" aria-label="Editar calificación">Editar</button>
                                        <span class="score-value">${formatGradeValue(value)}</span>
                                        <span class="score-label">${escapeHTML(grade.evaluation || 'Nota')}</span>
                                        <span class="score-count">${escapeHTML(itemLabel)}</span>
                                        <button class="score-action score-delete" data-grade-delete="${escapeHTML(grade.id)}" aria-label="Eliminar calificación">Eliminar</button>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                        <div class="gradebook-average">
                            <strong>${row.average.toFixed(2)}</strong>
                            <span class="grade-status ${getGradeStatus(row.average).replace(' ', '-')}">${getGradeStatus(row.average)}</span>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `;

    container.querySelectorAll('[data-grade-edit]').forEach(button => button.addEventListener('click', () => openGradeForm(button.dataset.gradeEdit)));
    container.querySelectorAll('[data-grade-delete]').forEach(button => button.addEventListener('click', () => deleteGrade(button.dataset.gradeDelete)));
}

function updateGradeSubjectOptions() {}

function addAttendanceUI() {
    openAttendanceForm();
}

const attendanceIcons = Object.freeze({
    classes: '<rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 10h18"></path>',
    present: '<circle cx="12" cy="12" r="9"></circle><path d="m8 12 2.6 2.6L16.5 9"></path>',
    absent: '<circle cx="12" cy="12" r="9"></circle><path d="m9 9 6 6M15 9l-6 6"></path>',
    late: '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
    justified: '<path d="M6 3h8l4 4v14H6z"></path><path d="M14 3v5h5M9 14l2 2 4-4"></path>',
    percent: '<circle cx="12" cy="12" r="9"></circle><path d="M12 3a9 9 0 0 1 9 9h-9zM8.5 15.5l7-7M9 9h.01M15 15h.01"></path>'
});

function attendanceIconSvg(name) {
    const paths = attendanceIcons[name] || attendanceIcons.classes;
    return `<svg class="attendance-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

function getAttendanceStatusLabel(status) {
    if (status === 'Asisti') return 'Presente';
    if (status === 'Falta') return 'Falta';
    if (status === 'Atraso') return 'Atraso';
    if (status === 'Justificado') return 'Justificado';
    return 'Pendiente';
}

function getAttendanceStatusKey(status) {
    if (status === 'Asisti') return 'present';
    if (status === 'Falta') return 'absent';
    if (status === 'Atraso') return 'late';
    if (status === 'Justificado') return 'justified';
    return 'pending';
}

function isAttendancePositive(status) {
    return status === 'Asisti' || status === 'Atraso' || status === 'Justificado';
}

function getAttendanceStats(records) {
    const total = records.length;
    const present = records.filter(item => item.status === 'Asisti').length;
    const absent = records.filter(item => item.status === 'Falta').length;
    const late = records.filter(item => item.status === 'Atraso').length;
    const justified = records.filter(item => item.status === 'Justificado').length;
    const positive = records.filter(item => isAttendancePositive(item.status)).length;
    const percentage = total ? Math.round((positive / total) * 100) : 0;
    return { total, present, absent, late, justified, positive, percentage };
}

function getAttendanceSubjectStats(workspace) {
    return getSubjectOptions(workspace).map(subject => {
        const records = workspace.attendance.filter(item => item.subject === subject);
        const stats = getAttendanceStats(records);
        return { subject, records, ...stats };
    }).filter(item => item.records.length);
}

function openAttendanceForm(attendanceId = null) {
    const workspace = loadWorkspace();
    const attendance = workspace.attendance.find(item => item.id === attendanceId);
    openQuickForm({
        title: attendance ? 'Editar asistencia' : 'Registrar asistencia',
        submitLabel: attendance ? 'Actualizar asistencia' : 'Guardar asistencia',
        closeOnlyAfterSuccess: true,
        fields: [
            { name: 'subject', label: 'Materia', type: 'select', options: getSubjectOptions(workspace), value: attendance?.subject || '' },
            { name: 'date', label: 'Fecha', type: 'date', value: normalizeDate(attendance?.date || new Date().toISOString()) },
            { name: 'status', label: 'Estado', type: 'choice-grid', options: attendanceStatusOptions, value: attendance?.status || 'Asisti' }
        ],
        onSubmit: async values => {
            const fresh = loadWorkspace();
            const subject = findSubjectByName(fresh, values.subject);

            let savedAttendanceId = attendanceId;

            try {
                const user = await getCurrentSupabaseUser();
                const attendanceData = {
                    user_id: user.id,
                    subject_id: subject?.id || null,
                    date: values.date,
                    status: values.status
                };
                console.log("[ATTENDANCE] guardando asistencia", attendanceData);

                if (attendanceId) {
                    const { data, error } = await academicTable('attendance')
                        .update(attendanceData)
                        .eq('id', attendanceId)
                        .eq('user_id', user.id)
                        .select()
                        .single();

                    if (error) {
                        console.error("[ATTENDANCE ERROR]", error);
                        logSupabaseError('attendance update', error);
                        throw error;
                    }
                    console.log("[ATTENDANCE] guardado correcto", data);
                    replaceWorkspaceItem('attendance', mapSavedAttendanceRow(data));
                    pushRecentMessage(`Editaste asistencia en ${values.subject}.`);
                } else {
                    const { data, error } = await academicTable('attendance')
                        .insert(attendanceData)
                        .select()
                        .single();

                    if (error) {
                        console.error("[ATTENDANCE ERROR]", error);
                        logSupabaseError('attendance insert', error);
                        throw error;
                    }
                    console.log("[ATTENDANCE] guardado correcto", data);
                    savedAttendanceId = data?.id || '';
                    replaceWorkspaceItem('attendance', mapSavedAttendanceRow(data));
                    updateProfileProgress(values.status === 'Asisti' ? 10 : 4, { bumpStreak: values.status === 'Asisti' }).catch(error => logSupabaseError('attendance profile progress', error));
                    pushRecentMessage(`Registraste asistencia en ${values.subject}.`);
                }

                refreshAttendanceViews();
                if (!attendanceId) refreshActivityAfterSourceMutation(savedAttendanceId, 'attendance_recorded').catch(error => logSupabaseError('attendance activity refresh', error));
                notify(attendanceId ? 'Asistencia actualizada.' : 'Asistencia registrada.', 'success');
                return true;
            } catch (error) {
                console.error("[ATTENDANCE ERROR]", error);
                notify(error.message || 'No se pudo guardar la asistencia.', 'error');
                return false;
            }
        }
    });
}

async function deleteAttendance(attendanceId) {
    const deleteKey = `attendance:${attendanceId}`;
    if (!beginWorkspaceDelete(deleteKey)) return;
    const workspace = loadWorkspace();
    const attendance = workspace.attendance.find(item => item.id === attendanceId);
    try {
        const user = await getCurrentSupabaseUser();
        const { error } = await academicTable('attendance')
            .delete()
            .eq('id', attendanceId)
            .eq('user_id', user.id);

        if (error) {
            logSupabaseError('attendance delete', error);
            throw error;
        }

        if (attendance) pushRecentMessage(`Eliminaste asistencia de ${attendance.subject}.`);
        removeWorkspaceItems('attendance', item => item.id === attendanceId);
        refreshAttendanceViews();
        notify('Registro de asistencia eliminado.', 'info');
    } catch (error) {
        notify(error.message || 'No se pudo eliminar la asistencia.', 'error');
    } finally {
        finishWorkspaceDelete(deleteKey);
    }
}

function filterAttendance(filter, button) {
    currentAttendanceFilter = filter || 'all';
    document.querySelectorAll('#attendance .filter-btn').forEach(btn => btn.classList.remove('active'));
    if (button) button.classList.add('active');
    renderAttendance(loadWorkspace());
}

const ATTENDANCE_TIME_ZONE = 'America/Guayaquil';

function getAttendanceTodayParts(referenceDate = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: ATTENDANCE_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(referenceDate);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const year = Number(values.year);
    const month = Number(values.month);
    const day = Number(values.day);
    return {
        year,
        month,
        day,
        iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    };
}

function getAttendanceCalendarDays(records, referenceDate = new Date()) {
    const today = getAttendanceTodayParts(referenceDate);
    const year = today.year;
    const month = today.month;
    const firstDay = new Date(Date.UTC(year, month - 1, 1));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const offset = (firstDay.getUTCDay() + 6) % 7;
    const cells = [];

    for (let i = 0; i < offset; i += 1) {
        cells.push({ empty: true });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
        const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const record = records.find(item => normalizeDate(item.date) === iso);
        cells.push({ day, record, isToday: iso === today.iso, iso });
    }
    return cells;
}

function renderAttendance(workspace) {
    const container = document.getElementById('attendance-container');
    if (!container) return;

    if (!workspace.attendance.length) {
        container.innerHTML = emptyStateHTML('Todavía no registras asistencias. Comienza agregando tu primera clase.', '+ Registrar asistencia', 'addAttendanceUI()');
        return;
    }

    const stats = getAttendanceStats(workspace.attendance);
    const subjectStats = getAttendanceSubjectStats(workspace);
    const filterTabs = [
        ['all', 'Todos'],
        ['present', 'Presentes'],
        ['absent', 'Faltas'],
        ['late', 'Atrasos'],
        ['justified', 'Justificados']
    ];
    const filteredRecords = workspace.attendance
        .map(item => ({ ...item, statusKey: getAttendanceStatusKey(item.status) }))
        .filter(item => currentAttendanceFilter === 'all' || item.statusKey === currentAttendanceFilter)
        .sort((a, b) => normalizeDate(b.date).localeCompare(normalizeDate(a.date)));
    const calendarDays = getAttendanceCalendarDays(workspace.attendance);
    const lowSubject = subjectStats.find(item => item.percentage < 80);
    const bestSubject = subjectStats.find(item => item.percentage >= 90 && item.total >= 3);

    container.innerHTML = `
        <div class="attendance-overview">
            ${attendanceStatCard('classes', 'Clases', stats.total)}
            ${attendanceStatCard('present', 'Asistencias', stats.present)}
            ${attendanceStatCard('absent', 'Faltas', stats.absent)}
            ${attendanceStatCard('late', 'Atrasos', stats.late)}
            ${attendanceStatCard('percent', 'Asistencia general', `${stats.percentage}%`)}
        </div>

        <div class="attendance-alert ${lowSubject ? 'warning' : 'success'}">
            <strong>${lowSubject ? `Tu asistencia en ${escapeHTML(lowSubject.subject)} bajó de 80%.` : 'Llevas una buena racha de asistencia.'}</strong>
            <span>${lowSubject ? 'Revisa tus faltas y registra justificaciones si corresponde.' : (bestSubject ? `Excelente avance en ${escapeHTML(bestSubject.subject)}.` : 'Sigue registrando tus clases para medir tu progreso.')}</span>
        </div>

        <div class="attendance-layout">
            <section class="attendance-panel attendance-history-panel">
                <div class="attendance-panel-head">
                    <div>
                        <h3>Historial de asistencia</h3>
                        <p>Filtra tus clases por estado.</p>
                    </div>
                </div>
                <div class="attendance-filter task-filter-modern">
                    ${filterTabs.map(([key, label]) => `
                        <button class="filter-btn ${currentAttendanceFilter === key ? 'active' : ''}" type="button" data-attendance-filter="${key}">
                            ${label}
                        </button>
                    `).join('')}
                </div>
                <div class="attendance-grid">
                    ${filteredRecords.length ? filteredRecords.map(item => {
                        const key = getAttendanceStatusKey(item.status);
                        return `
                            <article class="attendance-card attendance-${key}">
                                <div class="attendance-card-icon" aria-hidden="true">${attendanceIconSvg(key)}</div>
                                <div class="attendance-card-main">
                                    <h3>${escapeHTML(item.subject || 'General')}</h3>
                                    <span class="attendance-status">${escapeHTML(getAttendanceStatusLabel(item.status))}</span>
                                    <p class="attendance-date">${escapeHTML(item.date || 'Sin fecha')}</p>
                                    <p class="attendance-note">${key === 'present' ? 'Clase asistida correctamente.' : key === 'absent' ? 'Clase marcada como falta.' : key === 'late' ? 'Llegada tarde registrada.' : 'Registro justificado.'}</p>
                                </div>
                                <div class="card-actions">
                                    <button class="btn-secondary btn-small" data-attendance-edit="${escapeHTML(item.id)}">Editar</button>
                                    <button class="btn-danger btn-small" data-attendance-delete="${escapeHTML(item.id)}">Eliminar</button>
                                </div>
                            </article>
                        `;
                    }).join('') : emptyStateHTML({ title: 'No hay registros en este filtro', description: 'Prueba con otro estado de asistencia.', icon: false, variant: 'compact', kind: 'filtered', primaryAction: { label: 'Mostrar todos', action: "filterAttendance('all')" } })}
                </div>
            </section>

            <aside class="attendance-side">
                <section class="attendance-panel attendance-calendar-panel">
                    <h3>Calendario del mes</h3>
                    <div class="attendance-calendar-weekdays"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
                    <div class="attendance-calendar-grid">
                        ${calendarDays.map(cell => cell.empty ? '<span class="attendance-day empty"></span>' : `<span class="attendance-day ${cell.isToday ? 'is-today' : ''} ${cell.record ? `day-${getAttendanceStatusKey(cell.record.status)}` : ''}" data-attendance-date="${cell.iso}"${cell.isToday ? ' aria-current="date"' : ''}>${cell.day}</span>`).join('')}
                    </div>
                </section>

                <section class="attendance-panel attendance-subject-panel">
                    <h3>Seguimiento por materia</h3>
                    ${subjectStats.length ? subjectStats.map(item => `
                        <div class="attendance-subject-row">
                            <div>
                                <strong>${escapeHTML(item.subject)}</strong>
                                <span>${item.total} clases - ${item.present} presentes - ${item.absent} faltas</span>
                            </div>
                            <em>${item.percentage}%</em>
                            <div class="progress-bar"><div class="progress-fill" style="width:${item.percentage}%"></div></div>
                        </div>
                    `).join('') : '<p class="muted-panel">Cuando registres clases, aparecerán aquí.</p>'}
                </section>
            </aside>
        </div>
    `;

    container.querySelectorAll('[data-attendance-filter]').forEach(button => button.addEventListener('click', () => filterAttendance(button.dataset.attendanceFilter, button)));
    container.querySelectorAll('[data-attendance-edit]').forEach(button => button.addEventListener('click', () => openAttendanceForm(button.dataset.attendanceEdit)));
    container.querySelectorAll('[data-attendance-delete]').forEach(button => button.addEventListener('click', () => deleteAttendance(button.dataset.attendanceDelete)));
}

function refreshAttendanceCalendarToday() {
    const section = document.getElementById('attendance');
    if (!section || !section.classList.contains('active')) return;
    renderAttendance(loadWorkspace());
}

window.addEventListener('pageshow', refreshAttendanceCalendarToday);
window.addEventListener('focus', refreshAttendanceCalendarToday);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshAttendanceCalendarToday();
});

function attendanceStatCard(type, label, value) {
    return `
        <div class="attendance-stat-card stat-${type}">
            <span class="attendance-stat-icon" aria-hidden="true">${attendanceIconSvg(type)}</span>
            <div>
                <strong>${escapeHTML(value)}</strong>
                <p>${escapeHTML(label)}</p>
            </div>
        </div>
    `;
}

function addResourceUI() {
    const workspace = loadWorkspace();
    const subjectOptions = workspace.subjects.length ? workspace.subjects.map(subject => subject.name) : ['General'];
    openQuickForm({
        title: 'Subir apunte simulado',
        submitLabel: 'Guardar apunte',
        fields: [
            { name: 'title', label: 'Título', placeholder: 'Ej: Apunte de biologia' },
            { name: 'subject', label: 'Materia', type: 'select', options: subjectOptions },
            { name: 'content', label: 'Contenido del apunte', type: 'textarea', placeholder: 'Escribe aquí el contenido del apunte...' }
        ],
        onSubmit: values => {
            const fresh = loadWorkspace();
            fresh.resources.push({
                id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                title: values.title.trim(),
                subject: values.subject,
                content: values.content.trim(),
                usedAI: false
            });
            addXP(fresh, 20);
            addRecent(fresh, `Subiste el apunte ${values.title.trim()}.`);
            saveWorkspace(fresh);
            refreshWorkspaceUI();
            notify('Apunte guardado en la mochila digital.', 'success');
        }
    });
}

function renderBackpack(workspace) {
    const section = document.getElementById('backpack');
    const container = document.querySelector('.backpack-container');
    if (!section || !container) return;

    const header = section.querySelector('.section-header');
    if (header && !header.querySelector('[data-action="add-resource"]')) {
        header.insertAdjacentHTML('beforeend', '<button class="btn-primary btn-small" data-action="add-resource" onclick="addResourceUI()">+ Subir apunte</button>');
    }

    container.innerHTML = workspace.resources.length ? workspace.resources.map(resource => `
        <div class="resource-card">
            ${appIconHTML('file', 'resource-icon resource-pdf-icon pdf-icon material-icon')}
            <h4>${escapeHTML(resource.title)}</h4>
            <p class="resource-type">${escapeHTML(resource.subject)}  Apunte simulado</p>
            <p class="resource-date">${escapeHTML(resource.content).slice(0, 120)}${resource.content.length > 120 ? '...' : ''}</p>
            <div class="resource-actions resource-actions-grid">
                <button class="btn-secondary btn-small" data-resource-view="${escapeHTML(resource.id)}">Ver</button>
                <button class="btn-secondary btn-small" data-resource-ai="${escapeHTML(resource.id)}">Preguntar a la IA</button>
            </div>
        </div>
    `).join('') : emptyStateHTML('No has subido apuntes todavía.', 'Subir primer apunte', 'addResourceUI()');

    container.querySelectorAll('[data-resource-view]').forEach(button => {
        button.addEventListener('click', () => {
            const resource = workspace.resources.find(item => item.id === button.dataset.resourceView);
            if (resource) openResource(resource.title);
        });
    });

    container.querySelectorAll('[data-resource-ai]').forEach(button => {
        button.addEventListener('click', () => askAIAboutResource(button.dataset.resourceAi));
    });
}

function askAIAboutResource(resourceId) {
    const workspace = loadWorkspace();
    const resource = workspace.resources.find(item => item.id === resourceId);
    if (!resource) return;

    resource.usedAI = true;
    addXP(workspace, 30);
    addRecent(workspace, `Usaste la IA con el apunte ${resource.title}.`);
    saveWorkspace(workspace);
    refreshWorkspaceUI();

    navigateTo('ai-assistant');
    const topic = document.getElementById('ai-topic');
    if (topic) {
        topic.value = `Analiza este apunte de ${resource.subject}: ${resource.title}\n\n${resource.content}`;
    }
    showAIResult('Análisis IA del apunte', buildAIResponse('explicacion', topic?.value || resource.content));
    notify('El apunte fue cargado en el asistente IA.', 'success');
}

function getAIInput() {
    return document.getElementById('ai-topic')?.value.trim() || '';
}

function buildAIResponse(type, topic) {
    const reference = topic.length > 380 ? `${topic.slice(0, 380)}...` : topic;
    const prefix = topic.includes('Analiza este apunte') ? 'Usando el apunte cargado como referencia simulada' : 'Usando el tema escrito por el estudiante';

    if (type === 'questions') {
        return `${prefix}:\n\n1. Cuál es la idea principal?\n2. Qué conceptos debes memorizar?\n3. Cómo se aplica en un ejemplo?\n4. Qué duda le preguntarias al profesor?\n\nReferencia:\n${reference}`;
    }

    if (type === 'flashcards') {
        return `${prefix}:\n\nTarjeta 1\nPregunta: Qué significa el contenido?\nRespuesta: Explicalo con tus palabras.\n\nTarjeta 2\nPregunta: Cuál es el dato mas importante?\nRespuesta: Identifica la información central.\n\nTarjeta 3\nPregunta: Cómo lo usarias?\nRespuesta: Crea un ejemplo corto.\n\nReferencia:\n${reference}`;
    }

    if (type === 'simple') {
        return `${prefix}:\n\nExplicación sencilla:\nLee el contenido, ubica la información mas importante y practica con un ejemplo propio.\n\nReferencia:\n${reference}`;
    }

    return `${prefix}:\n\nResumen:\nEl contenido se organiza en información principal, ejemplos y posibles preguntas de examen.\n\nReferencia:\n${reference}`;
}

function generateSummary() {
    const topic = getAIInput();
    if (!topic) {
        notify('Ingresa un tema o pega un texto corto para resumir.', 'error');
        return;
    }
    showAIResult('Resumen generado', buildAIResponse('summary', topic));
}

function generateQuestions() {
    const topic = getAIInput();
    if (!topic) {
        notify('Ingresa un tema o carga un apunte desde la mochila digital.', 'error');
        return;
    }
    showAIResult('Preguntas de práctica', buildAIResponse('questions', topic));
}

function generateFlashcards() {
    const topic = getAIInput();
    if (!topic) {
        notify('Ingresa un tema o carga un apunte desde la mochila digital.', 'error');
        return;
    }
    showAIResult('Flashcards generadas', buildAIResponse('flashcards', topic));
}

function generateSimpleExplanation() {
    const topic = getAIInput();
    if (!topic) {
        notify('Ingresa un tema o carga un apunte desde la mochila digital.', 'error');
        return;
    }
    showAIResult('Explicación sencilla', buildAIResponse('simple', topic));
}

// ============================================
// GESTIÓN ACADÉMICA AVANZADA
// ============================================

let gradeSortMode = 'subject';

const subjectColorMap = {
    Morado: '#7c3aed',
    Azul: '#2563eb',
    Rosado: '#ec4899',
    Cian: '#06b6d4',
    Verde: '#22c55e',
    Amarillo: '#f59e0b',
    Rojo: '#ef4444',
    Naranja: '#f97316'
};

const subjectColorOptions = [
    { value: 'Azul', label: 'Azul', tone: '#2563eb' },
    { value: 'Morado', label: 'Morado', tone: '#7c3aed' },
    { value: 'Verde', label: 'Verde', tone: '#22c55e' },
    { value: 'Rojo', label: 'Rojo', tone: '#ef4444' },
    { value: 'Naranja', label: 'Naranja', tone: '#f97316' },
    { value: 'Amarillo', label: 'Amarillo', tone: '#f59e0b' },
    { value: 'Rosado', label: 'Rosa', tone: '#ec4899' }
];

const subjectBookOptions = [
    { value: 'math', label: 'Matemáticas', iconName: 'chart' },
    { value: 'chemistry', label: 'Química', iconName: 'flask' },
    { value: 'history', label: 'Historia', iconName: 'globe' },
    { value: 'programming', label: 'Programación', iconName: 'code' },
    { value: 'robotics', label: 'Robótica', iconName: 'bot' },
    { value: 'literature', label: 'Literatura', iconName: 'book' },
    { value: 'sports', label: 'Educación física', iconName: 'trend' },
    { value: 'art', label: 'Arte', iconName: 'palette' },
    { value: 'biology', label: 'Biología', iconName: 'globe' },
    { value: 'book-blue', label: 'Libro clásico', iconName: 'book' },
    { value: 'chart', label: 'Gráfico o estadísticas', iconName: 'chart' },
    { value: 'globe', label: 'Globo', iconName: 'globe' },
    { value: 'flag', label: 'Bandera', iconName: 'flag' },
    { value: 'book-open', label: 'Libro abierto', iconName: 'book-open' },
    { value: 'book-closed', label: 'Libro cerrado', iconName: 'book-closed' },
    { value: 'code', label: 'Código', iconName: 'code' },
    { value: 'computer', label: 'Computadora', iconName: 'computer' },
    { value: 'robot', label: 'Robot', iconName: 'bot' },
    { value: 'atom', label: 'Átomo', iconName: 'atom' },
    { value: 'flask', label: 'Matraz de laboratorio', iconName: 'flask' },
    { value: 'calculator', label: 'Calculadora', iconName: 'calculator' },
    { value: 'sigma', label: 'Símbolo matemático', iconName: 'sigma' },
    { value: 'ruler', label: 'Regla o geometría', iconName: 'ruler' },
    { value: 'lightbulb', label: 'Bombilla o ideas', iconName: 'lightbulb' },
    { value: 'brain', label: 'Cerebro', iconName: 'brain' },
    { value: 'microscope', label: 'Microscopio', iconName: 'microscope' },
    { value: 'dna', label: 'ADN', iconName: 'dna' },
    { value: 'planet', label: 'Planeta', iconName: 'planet' },
    { value: 'rocket', label: 'Cohete', iconName: 'rocket' },
    { value: 'languages', label: 'Idiomas o letras', iconName: 'languages' },
    { value: 'pencil', label: 'Escritura o lápiz', iconName: 'pencil' },
    { value: 'monument', label: 'Historia o monumento', iconName: 'monument' },
    { value: 'music', label: 'Música', iconName: 'music' },
    { value: 'activity', label: 'Actividad física', iconName: 'activity' },
    { value: 'tools', label: 'Ingeniería o herramientas', iconName: 'tools' },
    { value: 'circuit', label: 'Circuito o electrónica', iconName: 'circuit' },
    { value: 'database', label: 'Base de datos', iconName: 'database' },
    { value: 'ai', label: 'Inteligencia artificial', iconName: 'sparkles' },
    { value: 'folder', label: 'Carpeta', iconName: 'folder' },
    { value: 'calendar', label: 'Calendario', iconName: 'calendar' },
    { value: 'star', label: 'Estrella', iconName: 'star' },
    { value: 'leaf', label: 'Hoja o naturaleza', iconName: 'leaf' },
    { value: 'health', label: 'Corazón o salud', iconName: 'heart' },
    { value: 'shield', label: 'Escudo', iconName: 'shield' }
];

let subjectFilterText = '';
let subjectSortMode = 'name';
let backpackFilterText = '';
let backpackSubjectFilter = 'all';
let backpackTypeFilter = 'all';
let backpackSortMode = 'recent';

const taskPriorityOptions = [
    { value: 'alta', label: 'Importante' },
    { value: 'media', label: 'Normal' },
    { value: 'baja', label: 'Más tarde' }
];

const taskStatusOptions = [
    { value: 'pending', label: 'Pendiente ahora' },
    { value: 'upcoming', label: 'Próxima / más tarde' },
    { value: 'completed', label: 'Completada' }
];

let currentTaskFilter = 'all';

const eventTypeOptions = [
    { value: 'examen', label: 'Examen' },
    { value: 'tarea', label: 'Tarea' },
    { value: 'exposición', label: 'Exposición' },
    { value: 'recordatorio', label: 'Recordatorio' }
];

const attendanceStatusOptions = [
    { value: 'Asisti', label: 'Presente', tone: '#00c875', iconClass: 'choice-icon-present', attendanceIcon: 'present' },
    { value: 'Falta', label: 'Falta', tone: '#fd71af', iconClass: 'choice-icon-absent', attendanceIcon: 'absent' },
    { value: 'Atraso', label: 'Atraso', tone: '#ffc800', iconClass: 'choice-icon-late', attendanceIcon: 'late' },
    { value: 'Justificado', label: 'Justificado', tone: '#49ccf9', iconClass: 'choice-icon-justified', attendanceIcon: 'justified' }
];

let currentAttendanceFilter = 'all';

function createId() {
    return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getSubjectOptions(workspace) {
    return workspace.subjects.length ? workspace.subjects.map(subject => subject.name) : ['General'];
}

async function getCurrentSupabaseUser() {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.getUser();
    if (error) {
        logSupabaseError('auth getUser', error);
        throw error;
    }
    if (!data.user) throw new Error('Inicia sesión para guardar datos en Supabase.');

    if (!currentUser || currentUser.id !== data.user.id) {
        currentUser = getPublicUserFromAuth(data.user, profileState);
        localStorage.setItem('currentUser', JSON.stringify(currentUser));
    }

    return data.user;
}

function findSubjectByName(workspace, subjectName = '') {
    const normalized = normalizeTutorText(subjectName);
    if (!normalized || normalized === 'general') return null;
    return workspace.subjects.find(subject => normalizeTutorText(subject.name) === normalized) || null;
}

function getSubjectNameById(subjects, subjectId = '') {
    return subjects.find(subject => subject.id === subjectId)?.name || '';
}

function getSubjectAverage(workspace, subjectName) {
    const grades = workspace.grades.filter(grade => grade.subject === subjectName);
    if (!grades.length) return 0;
    return grades.reduce((sum, grade) => sum + Number(grade.value || 0), 0) / grades.length;
}

function getGradeStatus(value) {
    if (value >= 9) return 'excelente';
    if (value >= 7) return 'aprobado';
    return 'necesita mejorar';
}

function getTaskStatusLabel(status) {
    if (status === 'completed') return 'Completada';
    if (status === 'overdue') return 'Vencida';
    if (status === 'upcoming') return 'Próxima / más tarde';
    return 'Pendiente ahora';
}

function getTaskPriorityLabel(priority) {
    if (priority === 'alta') return 'Alta';
    if (priority === 'baja') return 'Baja';
    if (priority === 'normal') return 'Normal';
    return 'Media';
}

function normalizeDate(value) {
    if (!value) return '';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10);
}

function getTodayStart() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
}

function parseTaskDate(value) {
    if (!value) return null;
    const parsed = new Date(`${normalizeDate(value)}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getTaskDaysRemaining(task) {
    const dueDate = parseTaskDate(task.due);
    if (!dueDate) return null;
    return Math.ceil((dueDate.getTime() - getTodayStart().getTime()) / 86400000);
}

function getTaskVisualStatus(task) {
    if (task.status === 'completed') return 'completed';
    const days = getTaskDaysRemaining(task);
    if (days === null) return 'pending';
    if (days < 0) return 'overdue';
    if (days <= 3) return 'upcoming';
    return 'pending';
}

function getTaskDaysText(task) {
    const days = getTaskDaysRemaining(task);
    if (days === null) return 'Sin fecha limite';
    if (task.status === 'completed') return 'Completada';
    if (days < 0) return `Venció hace ${Math.abs(days)} ${Math.abs(days) === 1 ? 'día' : 'días'}`;
    if (days === 0) return 'Vence hoy';
    if (days === 1) return 'Falta 1 día';
    return `Faltan ${days} días`;
}

function getTaskPriorityClass(priority) {
    if (priority === 'alta') return 'high';
    if (priority === 'baja') return 'low';
    if (priority === 'normal') return 'normal';
    return 'medium';
}

function isEventSoon(event) {
    const dateValue = `${event.date || event.day || ''}T${event.time || '00:00'}`;
    const eventDate = new Date(dateValue);
    if (Number.isNaN(eventDate.getTime())) return false;
    const now = new Date();
    const diff = eventDate.getTime() - now.getTime();
    return diff >= 0 && diff <= 1000 * 60 * 60 * 48;
}

function addSubjectUI() {
    openSubjectForm();
}

function openSubjectForm(subjectId = null) {
    const workspace = loadWorkspace();
    const subject = workspace.subjects.find(item => item.id === subjectId);

    openQuickForm({
        title: subject ? 'Editar materia' : 'Crear materia',
        submitLabel: subject ? 'Actualizar materia' : 'Guardar materia',
        fields: [
            { name: 'name', label: 'Nombre de la materia', value: subject?.name || '', placeholder: 'Ej: Matemática' },
            { name: 'icon', label: 'Icono o etiqueta', value: subject?.icon || '', placeholder: 'Ej: FIS, PROG' },
            { name: 'color', label: 'Color identificador', type: 'select', options: subjectColorOptions, value: subject?.color || 'Morado' }
        ],
        onSubmit: values => {
            const fresh = loadWorkspace();
            if (subjectId) {
                const item = fresh.subjects.find(entry => entry.id === subjectId);
                if (item) {
                    const oldName = item.name;
                    item.name = values.name.trim();
                    item.icon = values.icon.trim() || '';
                    item.color = values.color || 'Morado';
                    fresh.tasks.forEach(task => {
                        if (task.subject === oldName) task.subject = item.name;
                    });
                    fresh.grades.forEach(grade => {
                        if (grade.subject === oldName) grade.subject = item.name;
                    });
                    fresh.resources.forEach(resource => {
                        if (resource.subject === oldName) resource.subject = item.name;
                    });
                    addRecent(fresh, `Editaste la materia ${item.name}.`);
                }
            } else {
                fresh.subjects.push({
                    id: createId(),
                    name: values.name.trim(),
                    icon: values.icon.trim() || '',
                    color: values.color || 'Morado',
                    createdAt: new Date().toISOString()
                });
                addXP(fresh, 30);
                addRecent(fresh, `Creaste la materia ${values.name.trim()}.`);
            }
            saveWorkspace(fresh);
            refreshWorkspaceUI();
            notify(subjectId ? 'Materia actualizada.' : 'Materia creada correctamente.', 'success');
        }
    });
}

function deleteSubject(subjectId) {
    const workspace = loadWorkspace();
    const subject = workspace.subjects.find(item => item.id === subjectId);
    if (!subject) return;

    workspace.subjects = workspace.subjects.filter(item => item.id !== subjectId);
    workspace.tasks = workspace.tasks.filter(task => task.subject !== subject.name);
    workspace.grades = workspace.grades.filter(grade => grade.subject !== subject.name);
    workspace.resources = workspace.resources.filter(resource => resource.subject !== subject.name);
    addRecent(workspace, `Eliminaste la materia ${subject.name}.`);
    saveWorkspace(workspace);
    refreshWorkspaceUI();
    notify('Materia eliminada junto con sus datos relacionados.', 'info');
}

function renderSubjects(workspace) {
    const grid = document.querySelector('.subjects-grid');
    if (!grid) return;

    grid.innerHTML = workspace.subjects.length ? workspace.subjects.map(subject => {
        const taskCount = workspace.tasks.filter(task => task.subject === subject.name).length;
        const completed = workspace.tasks.filter(task => task.subject === subject.name && task.status === 'completed').length;
        const progress = taskCount ? Math.round((completed / taskCount) * 100) : 0;
        const average = getSubjectAverage(workspace, subject.name);
        const color = subjectColorMap[subject.color] || subjectColorMap.Morado;
        return `
            <div class="subject-card subject-custom ac-colored-card" style="--subject-color:${color}">
                <div class="subject-header">
                    <h3><span class="subject-icon"></span> ${escapeHTML(subject.name)}</h3>
                    <span class="subject-chip">${escapeHTML(subject.color || 'Morado')}</span>
                </div>
                <div class="subject-stats">
                    <div class="stat"><span class="stat-name">Progreso</span><span class="stat-num">${progress}%</span></div>
                    <div class="stat"><span class="stat-name">Tareas</span><span class="stat-num">${taskCount}</span></div>
                    <div class="stat"><span class="stat-name">Promedio</span><span class="stat-num">${average ? average.toFixed(2) : '--'}</span></div>
                </div>
                <div class="progress-bar"><div class="progress-fill" style="width:${progress}%; background:linear-gradient(90deg, ${color}, #06b6d4)"></div></div>
                <p class="last-activity">${taskCount ? `${completed} de ${taskCount} tareas completadas` : 'Sin tareas relacionadas todavía'}</p>
                <div class="card-actions">
                    <button class="btn-secondary btn-small" data-subject-edit="${escapeHTML(subject.id)}">Editar</button>
                    <button class="btn-danger btn-small" data-subject-delete="${escapeHTML(subject.id)}">Eliminar</button>
                </div>
            </div>
        `;
    }).join('') : emptyStateHTML('No tienes materias registradas todavía.', 'Crear primera materia', 'addSubjectUI()');

    grid.querySelectorAll('[data-subject-edit]').forEach(button => button.addEventListener('click', () => openSubjectForm(button.dataset.subjectEdit)));
    grid.querySelectorAll('[data-subject-delete]').forEach(button => button.addEventListener('click', () => deleteSubject(button.dataset.subjectDelete)));
}

function addTaskUI() {
    openTaskForm();
}

function openTaskForm(taskId = null) {
    const workspace = loadWorkspace();
    const task = workspace.tasks.find(item => item.id === taskId);
    openQuickForm({
        title: task ? 'Editar tarea' : 'Crear tarea',
        submitLabel: task ? 'Actualizar tarea' : 'Guardar tarea',
        fields: [
            { name: 'title', label: 'Título', value: task?.title || '', placeholder: 'Ej: Taller de funciones' },
            { name: 'subject', label: 'Materia', type: 'select', options: getSubjectOptions(workspace), value: task?.subject || '' },
            { name: 'description', label: 'Descripción', type: 'textarea', value: task?.description || '', placeholder: 'Detalles de la tarea' },
            { name: 'due', label: 'Fecha límite', type: 'date', value: normalizeDate(task?.due) },
            { name: 'dueTime', label: 'Hora límite', type: 'time12', value: task?.dueTime || '', required: false, help: 'Selecciona la hora y especifica AM o PM.' },
            { name: 'priority', label: 'Prioridad', type: 'select', options: taskPriorityOptions, value: task?.priority || 'media' }
        ],
        onSubmit: values => {
            const fresh = loadWorkspace();
            if (taskId) {
                const item = fresh.tasks.find(entry => entry.id === taskId);
                if (item) {
                    Object.assign(item, values, {
                        title: values.title.trim(),
                        description: values.description.trim(),
                        due: values.due,
                        priority: values.priority || 'media',
                        emailReminder: values.emailReminder === 'yes',
                        email: values.email.trim(),
                        status: item.status === 'completed' ? 'completed' : 'pending'
                    });
                }
                addRecent(fresh, `Editaste la tarea ${values.title.trim()}.`);
            } else {
                fresh.tasks.push({
                    id: createId(),
                    title: values.title.trim(),
                    subject: values.subject,
                    description: values.description.trim(),
                    due: values.due,
                    priority: values.priority || 'media',
                    emailReminder: values.emailReminder === 'yes',
                    email: values.email.trim(),
                    status: 'pending'
                });
                addXP(fresh, 15);
                addRecent(fresh, `Agregaste la tarea ${values.title.trim()}.`);
            }
            saveWorkspace(fresh);
            refreshWorkspaceUI();
            notify(taskId ? 'Tarea actualizada.' : 'Tarea creada correctamente.', 'success');
        }
    });
}

function deleteTask(taskId) {
    const workspace = loadWorkspace();
    const task = workspace.tasks.find(item => item.id === taskId);
    workspace.tasks = workspace.tasks.filter(item => item.id !== taskId);
    if (task) addRecent(workspace, `Eliminaste la tarea ${task.title}.`);
    saveWorkspace(workspace);
    refreshWorkspaceUI();
    notify('Tarea eliminada.', 'info');
}

function completeTask(taskId) {
    const workspace = loadWorkspace();
    const task = workspace.tasks.find(item => item.id === taskId);
    if (!task) return;
    task.status = 'completed';
    addXP(workspace, 25);
    addRecent(workspace, `Completaste la tarea ${task.title}.`);
    saveWorkspace(workspace);
    refreshWorkspaceUI();
    notify('Tarea marcada como completada.', 'success');
}

function getTaskGoogleCalendarUrl(task) {
    const date = normalizeDate(task.due) || normalizeDate(new Date().toISOString());
    const details = [
        task.description || 'Tarea académica creada en AC Edunity.',
        `Materia: ${task.subject || 'General'}`,
        `Prioridad: ${getTaskPriorityLabel(task.priority || 'media')}`
    ].join('\n');

    return getGoogleCalendarUrl({ title: task.title, date, time: task.dueTime || '08:00', calendarDetails: details });
}

function openTaskInGoogleCalendar(taskId) {
    const workspace = loadWorkspace();
    const task = workspace.tasks.find(item => item.id === taskId);
    if (!task) return;
    const opened = window.open(getTaskGoogleCalendarUrl(task), '_blank');
    if (!opened) {
        notify('Permite ventanas emergentes para abrir Google Calendar.', 'info');
        return null;
    }
    try { opened.opener = null; } catch (_) { /* Browser isolation may prevent access. */ }
    ACGoogleCalendarManual.markOpened('task', taskId);
    return opened;
}

function taskCardIcon(name) {
    const paths = {
        edit: '<path d="m4 20 4.5-1L20 7.5 16.5 4 5 15.5 4 20Zm10-13 3.5 3.5"/>',
        delete: '<path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/>',
        priority: '<path d="M5 21V4m0 1h13l-3 4 3 4H5"/>',
        bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
        calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 11h18"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || paths.calendar}</svg>`;
}

function renderTasks(workspace) {
    const list = document.getElementById('tasks-list');
    if (!list) return;

    if (!workspace.tasks.length) {
        list.innerHTML = emptyStateHTML('No tienes tareas todavía. Crea tu primera tarea para organizar tus estudios.', '+ Crear tarea', 'addTaskUI()');
        return;
    }

    const counts = {
        all: workspace.tasks.length,
        pending: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'pending').length,
        upcoming: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'upcoming').length,
        completed: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'completed').length,
        overdue: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'overdue').length
    };
    const filteredTasks = workspace.tasks
        .map(task => ({ ...task, visualStatus: getTaskVisualStatus(task) }))
        .filter(task => currentTaskFilter === 'all' || task.visualStatus === currentTaskFilter)
        .sort((a, b) => {
            if (a.visualStatus === 'overdue' && b.visualStatus !== 'overdue') return -1;
            if (a.visualStatus !== 'overdue' && b.visualStatus === 'overdue') return 1;
            const dateA = parseTaskDate(a.due)?.getTime() || Number.MAX_SAFE_INTEGER;
            const dateB = parseTaskDate(b.due)?.getTime() || Number.MAX_SAFE_INTEGER;
            return dateA - dateB;
        });

    const filterTabs = [
        ['all', 'Todas'],
        ['pending', 'Pendientes'],
        ['upcoming', 'Próximas'],
        ['completed', 'Completadas'],
        ['overdue', 'Vencidas']
    ];
    const taskReadOnly = Boolean(academicYearManager.state.historical);

    list.innerHTML = `
        <div class="task-filter task-filter-modern">
            ${filterTabs.map(([key, label]) => `
                <button class="filter-btn ${currentTaskFilter === key ? 'active' : ''}" type="button" data-task-filter="${key}">
                    ${label}<span>${counts[key]}</span>
                </button>
            `).join('')}
        </div>
        <div class="task-summary-strip">
            <div><strong>${counts.pending}</strong><span>Pendientes</span></div>
            <div><strong>${counts.upcoming}</strong><span>Próximas</span></div>
            <div><strong>${counts.completed}</strong><span>Completadas</span></div>
            <div><strong>${counts.overdue}</strong><span>Vencidas</span></div>
        </div>
                <div class="task-board task-list-modern">
            ${filteredTasks.length ? filteredTasks.map(task => {
                const visualStatus = task.visualStatus;
                const priorityClass = getTaskPriorityClass(task.priority || 'media');
                const taskSubject = workspace.subjects.find(subject => subject.id === task.subjectId || subject.name === task.subject);
                const subjectColor = getAcademicColorValue(taskSubject?.color);
                const description = task.description || 'Sin descripción registrada.';
                const taskActionId = escapeHTML(task.id);
                return `
                    <article class="task-item task-card-premium" style="${getAcademicCardStyle(subjectColor)}" data-status="${escapeHTML(visualStatus)}" data-id="${taskActionId}">
                        <div class="task-card__header">
                            <label class="task-card__check" title="${task.status === 'completed' ? 'Marcar como pendiente' : 'Marcar como completada'}">
                                <input type="checkbox" aria-label="${task.status === 'completed' ? 'Marcar como pendiente' : 'Completar tarea'}: ${escapeHTML(task.title)}" onclick="toggleTask(this)" ${task.status === 'completed' ? 'checked' : ''} ${taskReadOnly ? 'disabled' : ''}>
                                <span aria-hidden="true"></span>
                            </label>
                            <div class="task-card__heading">
                                <div class="task-card__title-row">
                                    <h4>${escapeHTML(task.title)}</h4>
                                    <span class="task-card__state" data-state="${escapeHTML(visualStatus)}">${escapeHTML(getTaskStatusLabel(visualStatus))}</span>
                                </div>
                                <p class="task-card__subject">${escapeHTML(task.subject || 'General')}</p>
                            </div>
                        </div>
                        <div class="task-card__description">
                            <p>${escapeHTML(description.length > 220 ? `${description.slice(0, 200)}…` : description)}</p>
                            ${description.length > 220 ? `<details><summary>Ver descripción completa</summary><p>${escapeHTML(description)}</p></details>` : ''}
                        </div>
                        <div class="task-card__info">
                            <div class="task-card__fact">${taskCardIcon('calendar')}<span><small>Fecha</small><strong>${escapeHTML(task.due || 'Sin fecha')}</strong></span></div>
                            <div class="task-card__fact">${taskCardIcon('clock')}<span><small>Tiempo</small><strong>${escapeHTML(getTaskDaysText(task))}</strong></span></div>
                            <div class="task-card__fact" data-priority="${priorityClass}">${taskCardIcon('priority')}<span><small>Prioridad</small><strong>${escapeHTML(getTaskPriorityLabel(task.priority || 'media'))}</strong></span></div>
                            <div class="task-card__fact" data-reminders="${task.remindersEnabled === true}">${taskCardIcon('bell')}<span><small>Recordatorios</small><strong>${task.remindersEnabled === true ? 'Activos' : 'Desactivados'}</strong></span></div>
                        </div>
                        <div class="task-card__actions" role="group" aria-label="Acciones de ${escapeHTML(task.title)}">
                            <button class="task-card__action" type="button" data-task-edit="${taskActionId}" aria-label="Editar" data-tooltip="Editar" ${taskReadOnly ? 'disabled' : ''}>${taskCardIcon('edit')}</button>
                            <button class="task-card__action task-card__action--delete" type="button" data-task-delete="${taskActionId}" aria-label="Eliminar" data-tooltip="Eliminar" ${taskReadOnly ? 'disabled' : ''}>${taskCardIcon('delete')}</button>
                            ${ACGoogleCalendarManual.render('task', task.id, { compact: true })}
                        </div>
                    </article>
                `;
            }).join('') : emptyStateHTML({ title: 'No hay tareas en este filtro', description: 'Prueba con otro estado para encontrar tus tareas.', icon: false, variant: 'compact', kind: 'filtered', primaryAction: { label: 'Mostrar todas', action: "filterTasks('all')" } })}
        </div>
    `;

    list.querySelectorAll('[data-task-filter]').forEach(button => button.addEventListener('click', () => filterTasks(button.dataset.taskFilter, button)));
    list.querySelectorAll('[data-task-edit]').forEach(button => button.addEventListener('click', () => openTaskForm(button.dataset.taskEdit)));
    list.querySelectorAll('[data-task-delete]').forEach(button => button.addEventListener('click', () => openTaskDeleteDialog(button.dataset.taskDelete, button)));
}

function addCalendarEventUI() {
    openEventForm();
}

function toGoogleCalendarDate(date, time) {
    if (!date) return '';
    const cleanTime = time || '08:00';
    return `${date.replaceAll('-', '')}T${cleanTime.replace(':', '')}00`;
}

function addMinutesToTime(time, minutes) {
    const [hours = 8, mins = 0] = (time || '08:00').split(':').map(Number);
    const date = new Date(2026, 0, 1, hours, mins + minutes, 0);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function getNextCalendarDate(date) {
    const parsed = new Date(`${date}T12:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return date.replaceAll('-', '');
    parsed.setUTCDate(parsed.getUTCDate() + 1);
    return parsed.toISOString().slice(0, 10).replaceAll('-', '');
}

function getGoogleCalendarUrl(event) {
    const start = event.allDay ? event.date.replaceAll('-', '') : toGoogleCalendarDate(event.date, event.time || '08:00');
    // UTC arithmetic is only a calendar clock; the URL still uses local time and ctz.
    const endClock = event.allDay ? null : new Date(`${event.date}T${(event.time || '08:00').slice(0, 5)}:00Z`);
    if (endClock) endClock.setUTCHours(endClock.getUTCHours() + 1);
    const end = event.allDay ? getNextCalendarDate(event.date) : endClock.toISOString().slice(0, 19).replaceAll('-', '').replaceAll(':', '');
    const details = event.calendarDetails || [
        event.description || 'Evento creado desde AC Edunity.',
        event.subject ? `Materia: ${event.subject}.` : '',
        `Tipo: ${event.type || 'Evento académico'}.`
    ].filter(Boolean).join('\n');
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.title || 'Evento AC Edunity',
        dates: `${start}/${end}`,
        details,
        trp: 'true'
    });
    if (!event.allDay) params.set('ctz', event.timeZone || 'America/Guayaquil');
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function openGoogleCalendarForEvent(event) {
    if (!event?.date) {
        notify('Agrega una fecha antes de abrir Google Calendar.', 'error');
        return null;
    }

    const calendarUrl = getGoogleCalendarUrl(event);
    const calendarWindow = window.open(calendarUrl, '_blank');
    if (!calendarWindow) {
        notify('Permite ventanas emergentes para abrir Google Calendar.', 'error');
        return null;
    }

    try {
        calendarWindow.opener = null;
    } catch (error) {
        // La pestaña ya se abrió directamente; algunos navegadores aíslan su referencia.
    }
    notify('Google Calendar se abrio con el evento listo para guardar.', 'info');
    return calendarWindow;
}

function openAgendaItemInGoogleCalendar(item) {
    if (!item?.date) {
        notify('Este elemento no tiene una fecha válida para Google Calendar.', 'error');
        return null;
    }
    const opened = openGoogleCalendarForEvent({
        title: item.title,
        date: item.date,
        time: item.time || '',
        allDay: item.allDay === true || !item.time,
        calendarDetails: item.calendarDetails || item.description || 'Elemento académico gestionado desde AC Edunity.',
        type: item.calendarType || item.kind || 'Elemento académico',
        timeZone: 'America/Guayaquil'
    });
    if (opened) ACGoogleCalendarManual.markOpened(item.kind, item.entityId);
    return opened;
}

function openGoogleCalendarEvent(eventId) {
    const workspace = loadWorkspace();
    const event = workspace.events.find(item => item.id === eventId);
    if (!event) return;
    const opened = openGoogleCalendarForEvent(event);
    if (opened) ACGoogleCalendarManual.markOpened('event', eventId);
    return opened;
}
function openEventForm(eventId = null) {
    const workspace = loadWorkspace();
    const event = workspace.events.find(item => item.id === eventId);
    const formOwnerId = String(currentUser?.id || '');
    openQuickForm({
        title: event ? 'Editar evento' : 'Crear evento',
        submitLabel: event ? 'Actualizar evento' : 'Guardar evento',
        closeOnlyAfterSuccess: true,
        fields: [
            { name: 'title', label: 'Título del evento', value: event?.title || '', placeholder: 'Ej: Examen final' },
            { name: 'type', label: 'Tipo', type: 'select', options: eventTypeOptions, value: event?.type || 'recordatorio' },
            { name: 'subject', label: 'Materia', type: 'select', options: getSubjectOptions(workspace), value: event?.subject || 'General' },
            { name: 'date', label: 'Fecha', type: 'date', value: normalizeDate(event?.date) },
            { name: 'time', label: 'Hora', type: 'time12', value: event?.time || '08:00' },
            { name: 'description', label: 'Descripción', type: 'textarea', rows: 3, value: event?.description || '', required: false, placeholder: 'Detalle del evento' },
            {
                label: 'Notificaciones',
                type: 'notification-options',
                options: [
                    {
                        name: 'googleCalendar',
                        label: 'Activar notificaciones por Google Calendar',
                        help: 'Se abrirá Google Calendar con los datos del evento para que puedas guardarlo y configurar sus notificaciones.',
                        checked: false
                    },
                    {
                        name: 'emailReminders',
                        label: 'Activar notificaciones por correo de AC Edunity',
                        help: 'Recibirás recordatorios por correo 24 horas y 2 horas antes del evento.',
                        checked: event?.remindersEnabled === true
                    }
                ]
            }
        ],
        onSubmit: async values => {
            const saveStartedAt = performance.now();
            const fresh = loadWorkspace();
            const subject = findSubjectByName(fresh, values.subject);
            const authUserId = String(currentUser?.id || '');
            if (!authUserId || (formOwnerId && formOwnerId !== authUserId)) {
                notify('La sesión cambió. Abre nuevamente el formulario.', 'error');
                return false;
            }

            const payload = {
                title: values.title.trim(),
                type: values.type,
                subject: values.subject,
                subjectId: subject?.id || '',
                date: values.date,
                day: values.date,
                time: values.time,
                description: values.description?.trim() || '',
                googleCalendar: values.googleCalendar === 'yes',
                emailReminders: values.emailReminders === 'yes'
            };
            let savedEventId = eventId;
            const googleCalendarWindow = payload.googleCalendar
                ? openGoogleCalendarForEvent(payload)
                : null;

            try {
                const eventData = {
                    user_id: authUserId,
                    subject_id: subject?.id || null,
                    title: payload.title,
                    type: payload.type,
                    event_date: payload.date,
                    event_time: payload.time || null,
                    description: payload.description,
                    reminders_enabled: payload.emailReminders
                };
                const sb = getSupabaseClient();

                if (eventId) {
                    const { data, error } = await academicTable('events')
                        .update(eventData)
                        .eq('id', eventId)
                        .eq('user_id', authUserId)
                        .select('*')
                        .single();

                    if (error) {
                        logSupabaseError('events update', error);
                        throw error;
                    }
                    replaceWorkspaceItem('events', mapSavedEventRow(data));
                    pushRecentMessage(`Editaste el evento ${payload.title}.`);
                } else {
                    const { data, error } = await academicTable('events')
                        .insert(eventData)
                        .select('*')
                        .single();

                    if (error) {
                        logSupabaseError('events insert', error);
                        throw error;
                    }
                    savedEventId = data?.id || savedEventId;
                    replaceWorkspaceItem('events', mapSavedEventRow(data));
                    updateProfileProgress(20, { bumpStreak: true }).catch(error => logSupabaseError('event profile progress', error));
                    pushRecentMessage(`Agendaste ${payload.title}.`);
                }

                if (googleCalendarWindow && currentUser?.id === authUserId) ACGoogleCalendarManual.markOpened('event', savedEventId);
                refreshEventViews();
                if (!eventId) refreshActivityAfterSourceMutation(savedEventId, 'event_created').catch(error => logSupabaseError('event activity refresh', error));
                const durationMs = Math.round(performance.now() - saveStartedAt);
                console.info('[EVENTS] Guardado local confirmado', {
                    operation: eventId ? 'update' : 'insert',
                    durationMs,
                    googleCalendarRequested: payload.googleCalendar,
                    googleCalendarOpened: Boolean(googleCalendarWindow),
                    emailReminders: payload.emailReminders
                });

                if (payload.googleCalendar && payload.emailReminders && googleCalendarWindow) {
                    notify('Evento guardado. Google Calendar se abrió y los recordatorios por correo están activados.', 'success');
                } else if (payload.emailReminders) {
                    notify('Evento guardado. Recordatorios por correo activados.', 'success');
                } else if (payload.googleCalendar && googleCalendarWindow) {
                    notify('Evento guardado. Google Calendar se abrió en otra pestaña.', 'success');
                } else if (payload.googleCalendar) {
                    notify('Evento guardado. Habilita ventanas emergentes para abrir Google Calendar.', 'info');
                } else {
                    notify('Evento guardado correctamente.', 'success');
                }
                return true;
            } catch (error) {
                logSupabaseError(eventId ? 'events update' : 'events insert', error);
                notify('No se pudo guardar el evento en AC Edunity.', 'error');
                return false;
            }
        }
    });
}

async function deleteEvent(eventId) {
    const deleteKey = `event:${eventId}`;
    if (!beginWorkspaceDelete(deleteKey)) return false;
    const workspace = loadWorkspace();
    const event = workspace.events.find(item => item.id === eventId);
    try {
        const user = await getCurrentSupabaseUser();
        const { data, error } = await academicTable('events')
            .delete()
            .eq('id', eventId)
            .eq('user_id', user.id).select('id').maybeSingle();

        if (error) {
            logSupabaseError('events delete', error);
            throw error;
        }

        if (!data?.id) throw new Error('No se encontró el evento seleccionado.');
        if (currentUser?.id !== user.id) return true;
        const deleteMessage = ACGoogleCalendarManual.afterDelete('event', eventId);
        if (event) pushRecentMessage(`Eliminaste el evento ${event.title}.`);
        removeWorkspaceItems('events', item => item.id === eventId);
        refreshEventViews();
        notify(deleteMessage, 'info');
        return true;
    } catch (error) {
        notify(error.message || 'No se pudo eliminar el evento.', 'error');
        return false;
    } finally {
        finishWorkspaceDelete(deleteKey);
    }
}

function renderCalendarSection(workspace) {
    const container = document.querySelector('.calendar-container');
    if (!container) return;

    const evaluationEvents = (workspace.evaluations || [])
        .filter(evaluation => evaluation.showInCalendar)
        .map(evaluation => ({ ...evaluation, kind: 'evaluation', calendarType: `Evaluación · ${evaluation.type}` }));
    const planningEvents = typeof getGoalsProjectsCalendarItems === 'function'
        ? getGoalsProjectsCalendarItems(workspace)
        : [];
    const events = [
        ...workspace.events.map(event => ({ ...event, kind: 'event', calendarType: event.type })),
        ...evaluationEvents,
        ...planningEvents
    ].sort((a, b) => `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`));
    const subjectsById = new Map((workspace.subjects || []).map(subject => [subject.id, subject]));
    container.innerHTML = `
        <div class="calendar-side">
            <div class="calendar-sync-card">
                <span class="calendar-sync-icon"></span>
                <h3>Conecta tus fechas con Google Calendar</h3>
                <p>Crea eventos en AC Edunity y abre Google Calendar para guardarlos con notificaciones en correo y celular.</p>
                <button class="btn-primary btn-small" type="button" onclick="addCalendarEventUI()">+ Crear evento</button>
            </div>
            <div class="calendar-mini" id="mini-calendar"></div>
        </div>
        <div class="events-list">
            <h3>Agenda académica</h3>
            <div id="custom-events-list">
                ${events.length ? events.map(event => {
                    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(event.date || '') ? new Date(`${event.date}T12:00:00-05:00`) : null;
                    const eventMonth = eventDate ? new Intl.DateTimeFormat('es-EC', { month: 'short', timeZone: 'America/Guayaquil' }).format(eventDate).replace('.', '').toUpperCase() : 'AC';
                    const dateLabel = eventDate ? new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Guayaquil' }).format(eventDate) : event.date || 'Sin fecha';
                    const subject = subjectsById.get(event.subjectId);
                    return `
                        <div class="event-item event-custom ${event.kind === 'evaluation' ? 'event-evaluation' : ''} ${isEventSoon(event) ? 'event-soon' : ''}" ${subject ? `style="${getAcademicCardStyle(subject.color)}"` : ''}>
                            <div class="event-date"><span class="day">${escapeHTML((event.date || event.day || '--').slice(-2))}</span><span class="month">${escapeHTML(eventMonth)}</span></div>
                            <div class="event-content">
                                <h4>${escapeHTML(event.title)}</h4>
                                <p class="calendar-agenda-datetime">${escapeHTML(dateLabel)} · ${escapeHTML(ACEdunityTime.formatTime24ForDisplay(event.time, 'Sin hora'))}</p>
                                <div class="calendar-agenda-tags"><span class="event-badge">${escapeHTML(event.calendarType || event.type)}</span>${subject || event.subject ? `<span class="calendar-agenda-subject">${escapeHTML(subject?.name || event.subject)}</span>` : ''}</div>
                                ${isEventSoon(event) ? '<p class="event-alert">Evento cercano</p>' : ''}
                            </div>
                            <div class="card-actions gcal-card-actions">
                                    ${event.kind === 'evaluation'
                                        ? `${calendarAgendaActionHTML('eye', 'Ver evaluación', 'data-calendar-evaluation', event.id)}${ACGoogleCalendarManual.renderCalendarRemove('evaluation', event.id)}${ACGoogleCalendarManual.render('evaluation', event.id)}`
                                        : event.kind !== 'event'
                                            ? `${calendarAgendaActionHTML('eye', 'Ver en Metas y Proyectos', 'data-calendar-planning', event.projectId || '')}${ACGoogleCalendarManual.renderCalendarRemove(event.kind, event.entityId)}${ACGoogleCalendarManual.render(event.kind, event.entityId)}`
                                            : `${calendarAgendaActionHTML('edit', 'Editar', 'data-event-edit', event.id)}${ACGoogleCalendarManual.renderCalendarRemove('event', event.id)}${ACGoogleCalendarManual.render('event', event.id)}${calendarAgendaActionHTML('trash', 'Eliminar evento', 'data-event-delete', event.id, true)}`}
                            </div>
                        </div>
                    `;
                }).join('') : emptyStateHTML('No tienes eventos programados.', 'Agendar evento', 'addCalendarEventUI()')}
            </div>
        </div>
    `;
    generateCalendar();
    container.querySelectorAll('[data-event-edit]').forEach(button => button.addEventListener('click', () => openEventForm(button.dataset.eventEdit)));
    container.querySelectorAll('[data-event-delete]').forEach(button => button.addEventListener('click', () => deleteEvent(button.dataset.eventDelete)));
    container.querySelectorAll('[data-calendar-evaluation]').forEach(button => button.addEventListener('click', () => openEvaluationDetail(button.dataset.calendarEvaluation)));
    container.querySelectorAll('[data-calendar-planning]').forEach(button => button.addEventListener('click', () => {
        navigateTo('goals-projects');
        const projectId = button.dataset.calendarPlanning;
        if (projectId && typeof openProjectDetail === 'function') openProjectDetail(projectId);
    }));
}

function showAddGradeForm() {
    openGradeForm();
}

function getGradeItems(grade) {
    if (Array.isArray(grade?.items) && grade.items.length) {
        return grade.items
            .map(item => ({
                activity: item.activity || item.name || '',
                date: item.date || '',
                value: Number(item.value)
            }))
            .filter(item => !Number.isNaN(item.value));
    }

    if (grade && grade.value !== undefined && grade.value !== '') {
        return [{
            activity: grade.evaluation || 'Calificación',
            date: grade.date || '',
            value: Number(grade.value)
        }].filter(item => !Number.isNaN(item.value));
    }

    return [];
}

function getGradeFinalValue(grade) {
    const items = getGradeItems(grade);
    if (!items.length) return Number(grade?.value || 0);
    return items.reduce((sum, item) => sum + Number(item.value || 0), 0) / items.length;
}

function getFirstGradeItemDate(items = []) {
    return items.find(item => item.date)?.date || '';
}

function formatGradeValue(value) {
    const numeric = Number(value || 0);
    return numeric.toFixed(numeric % 1 === 0 ? 0 : 2).replace(/\.00$/, '');
}

const gradePeriods = [
    { value: 'p1', label: 'Periodo 1' },
    { value: 'p2', label: 'Periodo 2' },
    { value: 'p3', label: 'Periodo 3' }
];

const gradeCategories = [
    { value: 'partial1', label: 'Parcial 1' },
    { value: 'partial2', label: 'Parcial 2' },
    { value: 'exam', label: 'Examen del periodo' }
];

function getGradePeriod(grade) {
    return grade?.period || 'p1';
}

function getGradeCategory(grade) {
    if (grade?.category) return grade.category;
    const text = `${grade?.evaluation || ''}`.toLowerCase();
    if (text.includes('examen')) return 'exam';
    if (text.includes('parcial 2') || text.includes('parcial dos')) return 'partial2';
    return 'partial1';
}

function getGradeCategoryLabel(category) {
    return gradeCategories.find(item => item.value === category)?.label || 'Parcial 1';
}

function getGradePeriodLabel(period) {
    return gradePeriods.find(item => item.value === period)?.label || 'Periodo 1';
}

function getGradeEvaluationGroup(period, category) {
    const categoryLabel = category === 'exam' ? 'Examen' : getGradeCategoryLabel(category);
    return `${categoryLabel} - ${getGradePeriodLabel(period)}`;
}

function averageNumbers(values) {
    const valid = values.filter(value => value !== null && !Number.isNaN(Number(value)));
    if (!valid.length) return null;
    return valid.reduce((sum, value) => sum + Number(value), 0) / valid.length;
}

function getCategoryGrades(grades, period, category) {
    return grades.filter(grade => getGradePeriod(grade) === period && getGradeCategory(grade) === category);
}

function getCategoryAverage(grades, period, category) {
    const values = getCategoryGrades(grades, period, category).map(getGradeFinalValue);
    return averageNumbers(values);
}

function calculatePeriodAverage(partial1, partial2, exam) {
    const partialAverage = averageNumbers([partial1, partial2]);
    if (partialAverage !== null && exam !== null) return partialAverage * 0.70 + exam * 0.30;
    if (partialAverage !== null) return partialAverage;
    if (exam !== null) return exam;
    return null;
}

function getSubjectGradeSummary(grades) {
    const periods = gradePeriods.map(period => {
        const partial1 = getCategoryAverage(grades, period.value, 'partial1');
        const partial2 = getCategoryAverage(grades, period.value, 'partial2');
        const exam = getCategoryAverage(grades, period.value, 'exam');
        const average = calculatePeriodAverage(partial1, partial2, exam);
        return { ...period, partial1, partial2, exam, average };
    });
    const average = averageNumbers(periods.map(period => period.average));
    return { periods, average };
}

function openGradeForm(gradeId = null, defaults = {}) {
    const workspace = loadWorkspace();
    const grade = workspace.grades.find(item => item.id === gradeId);
    const selectedPeriod = grade ? getGradePeriod(grade) : (defaults.period || 'p1');
    const selectedCategory = grade ? getGradeCategory(grade) : (defaults.category || 'partial1');
    const selectedSubject = grade?.subject || defaults.subject || '';
    const suggestedEvaluation = getGradeEvaluationGroup(selectedPeriod, selectedCategory);
    const subjectOptions = getSubjectOptions(workspace).map(option => {
        const value = typeof option === 'string' ? option : option.value;
        const label = typeof option === 'string' ? option : option.label;
        return `<option value="${escapeHTML(value)}" ${String(selectedSubject) === String(value) ? 'selected' : ''}>${escapeHTML(label)}</option>`;
    }).join('');
    const periodOptions = gradePeriods.map(option => `<option value="${option.value}" ${selectedPeriod === option.value ? 'selected' : ''}>${option.label}</option>`).join('');
    const categoryOptions = gradeCategories.map(option => `<option value="${option.value}" ${selectedCategory === option.value ? 'selected' : ''}>${option.label}</option>`).join('');
    const items = getGradeItems(grade);
    const initialItems = items.length ? items : [{ activity: '', date: '', value: '' }];

    const existingModal = document.querySelector('.quick-modal');
    if (existingModal) existingModal.remove();

    const modal = document.createElement('div');
    modal.className = 'quick-modal';
    modal.innerHTML = `
        <div class="quick-modal-card grade-modal-card" role="dialog" aria-modal="true" aria-label="${grade ? 'Editar calificación' : 'Registrar calificación'}">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">x</button>
            <h3>${grade ? 'Editar calificación' : 'Registrar calificación'}</h3>
            <form class="quick-modal-form grade-modal-form">
                <label>
                    <span>Materia</span>
                    <select name="subject" required>${subjectOptions}</select>
                </label>
                <div class="grade-period-row">
                    <label>
                        <span>Periodo</span>
                        <select name="period" required>${periodOptions}</select>
                    </label>
                    <label>
                        <span>Tipo de nota</span>
                        <select name="category" required>${categoryOptions}</select>
                    </label>
                </div>
                <input type="hidden" name="evaluation" value="${escapeHTML(suggestedEvaluation)}">
                <div class="grade-items-builder">
                    <div class="grade-items-head">
                        <strong>Casilleros de actividades</strong>
                        <button type="button" class="btn-secondary btn-small" id="add-grade-item">+ Agregar casillero</button>
                    </div>
                    <div class="grade-items-list">
                        ${initialItems.map(item => `
                            <div class="grade-item-row">
                                <input name="itemActivity" value="${escapeHTML(item.activity || '')}" placeholder="Actividad: divisiones, suma, lectura..." required>
                                <input name="itemDate" type="date" value="${escapeHTML(normalizeDate(item.date))}">
                                <input name="itemValue" type="number" min="0" max="10" step="0.01" value="${item.value !== '' ? escapeHTML(String(item.value)) : ''}" placeholder="Nota" required>
                                <button type="button" class="remove-grade-item" aria-label="Quitar casillero">x</button>
                            </div>
                        `).join('')}
                    </div>
                    <div class="grade-calculated-average">Promedio: <strong>--</strong></div>
                </div>
                <label>
                    <span>Observacion</span>
                    <textarea name="observation" rows="3" placeholder="Comentario opcional">${escapeHTML(grade?.observation || '')}</textarea>
                </label>
                <div class="quick-modal-actions">
                    <button class="btn-primary btn-small" type="submit">${grade ? 'Actualizar calificación' : 'Guardar calificación'}</button>
                </div>
            </form>
        </div>
    `;

    const closeModal = () => modal.remove();
    const list = modal.querySelector('.grade-items-list');
    const averageOutput = modal.querySelector('.grade-calculated-average strong');
    const formElement = modal.querySelector('form');
    const syncEvaluationGroup = () => {
        formElement.evaluation.value = getGradeEvaluationGroup(formElement.period.value, formElement.category.value);
    };
    const rowTemplate = () => {
        const row = document.createElement('div');
        row.className = 'grade-item-row';
        row.innerHTML = `
            <input name="itemActivity" placeholder="Actividad: divisiones, suma, lectura..." required>
            <input name="itemDate" type="date">
            <input name="itemValue" type="number" min="0" max="10" step="0.01" placeholder="Nota" required>
            <button type="button" class="remove-grade-item" aria-label="Quitar casillero">x</button>
        `;
        return row;
    };

    const updateAveragePreview = () => {
        const values = Array.from(list.querySelectorAll('[name="itemValue"]'))
            .map(input => Number(input.value))
            .filter(value => !Number.isNaN(value));
        averageOutput.textContent = values.length ? (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2) : '--';
    };

    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.classList.contains('quick-modal-close')) closeModal();
        if (event.target.id === 'add-grade-item') {
            list.appendChild(rowTemplate());
            updateAveragePreview();
        }
        if (event.target.classList.contains('remove-grade-item')) {
            if (list.children.length > 1) event.target.closest('.grade-item-row').remove();
            updateAveragePreview();
        }
    });

    modal.addEventListener('input', event => {
        if (event.target.name === 'itemValue') updateAveragePreview();
    });

    formElement.addEventListener('change', event => {
        if (event.target.name === 'period' || event.target.name === 'category') syncEvaluationGroup();
    });

    formElement.addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const submitButton = form.querySelector('button[type="submit"]');
        const originalButtonText = submitButton ? submitButton.textContent : '';
        const activities = Array.from(form.querySelectorAll('[name="itemActivity"]'));
        const dates = Array.from(form.querySelectorAll('[name="itemDate"]'));
        const values = Array.from(form.querySelectorAll('[name="itemValue"]'));
        const gradeItems = activities.map((input, index) => ({
            activity: input.value.trim(),
            date: dates[index].value,
            value: Number(values[index].value)
        })).filter(item => item.activity && !Number.isNaN(item.value));

        if (!gradeItems.length || gradeItems.some(item => item.value < 0 || item.value > 10)) {
            notify('Completa los casilleros con notas entre 0 y 10.', 'error');
            return;
        }

        const value = gradeItems.reduce((sum, item) => sum + item.value, 0) / gradeItems.length;
        const fresh = loadWorkspace();
        const subject = findSubjectByName(fresh, form.subject.value);
        const evaluationGroup = getGradeEvaluationGroup(form.period.value, form.category.value);
        form.evaluation.value = evaluationGroup;
        const payload = {
            subject: form.subject.value,
            period: form.period.value,
            category: form.category.value,
            evaluation: evaluationGroup,
            value,
            date: gradeItems[0]?.date || '',
            observation: form.observation.value.trim(),
            items: gradeItems
        };

        if (submitButton) {
            submitButton.disabled = true;
            submitButton.textContent = 'Guardando...';
        }

        try {
            const user = await getCurrentSupabaseUser();
            const gradePayload = {
                user_id: user.id,
                subject_id: subject?.id || null,
                period: payload.period,
                category: payload.category,
                evaluation: payload.evaluation,
                final_value: Number(value.toFixed(2)),
                observation: payload.observation
            };
            console.log("[GRADES] guardando calificación", gradePayload);

            let savedGrade = null;
            if (gradeId) {
                const { data, error } = await academicTable('grades')
                    .update(gradePayload)
                    .eq('id', gradeId)
                    .eq('user_id', user.id)
                    .select()
                    .single();

                if (error) {
                    console.error("[GRADES ERROR]", error);
                    logSupabaseError('grades update', error);
                    throw error;
                }
                savedGrade = data;
                console.log("[GRADES] guardado correcto", data);

                const { error: deleteItemsError } = await academicTable('grade_items')
                    .delete()
                    .eq('grade_id', gradeId);

                if (deleteItemsError) {
                    console.error("[GRADES ERROR]", deleteItemsError);
                    logSupabaseError('grade_items delete before update', deleteItemsError);
                    throw deleteItemsError;
                }
                pushRecentMessage(`Editaste una calificación de ${payload.subject}.`);
            } else {
                const { data, error } = await academicTable('grades')
                    .insert(gradePayload)
                    .select()
                    .single();

                if (error) {
                    console.error("[GRADES ERROR]", error);
                    logSupabaseError('grades insert', error);
                    throw error;
                }
                savedGrade = data;
                console.log("[GRADES] guardado correcto", data);
                updateProfileProgress(20, { bumpStreak: true }).catch(error => logSupabaseError('grade profile progress', error));
                pushRecentMessage(`Registraste una calificación en ${payload.subject}.`);
            }

            const gradeItemPayload = gradeItems.map(item => ({
                grade_id: savedGrade.id,
                activity: item.activity,
                item_date: item.date || null,
                value: item.value
            }));
            console.log("[GRADE_ITEMS] guardando nota individual", gradeItemPayload);

            if (gradeItemPayload.length) {
                const { error: itemsError } = await academicTable('grade_items')
                    .insert(gradeItemPayload);

                if (itemsError) {
                    console.error("[GRADES ERROR]", itemsError);
                    logSupabaseError('grade_items insert', itemsError);
                    throw itemsError;
                }
            }

            replaceWorkspaceItem('grades', mapSavedGradeRow(savedGrade, gradeItems));
            refreshGradeViews();
            if (!gradeId) refreshActivityAfterSourceMutation(savedGrade?.id, 'grade_recorded').catch(error => logSupabaseError('grade activity refresh', error));
            closeModal();
            notify(gradeId ? 'Calificación actualizada.' : 'Calificación registrada.', 'success');
        } catch (error) {
            console.error("[GRADES ERROR]", error);
            notify(error.message || 'No se pudo guardar la calificación.', 'error');
        } finally {
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent = originalButtonText;
            }
        }
    });

    document.body.appendChild(modal);
    updateAveragePreview();
    modal.querySelector('input, textarea, select')?.focus();
}

async function deleteGrade(gradeId) {
    const deleteKey = `grade:${gradeId}`;
    if (!beginWorkspaceDelete(deleteKey)) return;
    const workspace = loadWorkspace();
    const grade = workspace.grades.find(item => item.id === gradeId);
    try {
        const user = await getCurrentSupabaseUser();
        const { error } = await academicTable('grades')
            .delete()
            .eq('id', gradeId)
            .eq('user_id', user.id);

        if (error) {
            console.error("[GRADES ERROR]", error);
            logSupabaseError('grades delete', error);
            throw error;
        }

        if (grade) pushRecentMessage(`Eliminaste una calificación de ${grade.subject}.`);
        removeWorkspaceItems('grades', item => item.id === gradeId);
        refreshGradeViews();
        notify('Calificación eliminada.', 'info');
    } catch (error) {
        console.error("[GRADES ERROR]", error);
        notify(error.message || 'No se pudo eliminar la calificación.', 'error');
    } finally {
        finishWorkspaceDelete(deleteKey);
    }
}

function openGradeBucket(subject, period, category) {
    const workspace = loadWorkspace();
    const grades = workspace.grades.filter(grade => (
        (grade.subject || 'General') === subject &&
        getGradePeriod(grade) === period &&
        getGradeCategory(grade) === category
    ));

    if (!grades.length) {
        openGradeForm(null, { subject, period, category });
        return;
    }

    const existingModal = document.querySelector('.quick-modal');
    if (existingModal) existingModal.remove();

    const modal = document.createElement('div');
    modal.className = 'quick-modal';
    modal.innerHTML = `
        <div class="quick-modal-card grade-bucket-card" role="dialog" aria-modal="true" aria-label="Calificaciónes registradas">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">x</button>
            <div class="grade-bucket-header">
                <div>
                    <h3>${escapeHTML(getGradeCategoryLabel(category))}</h3>
                    <p>${escapeHTML(subject)} - ${escapeHTML(getGradePeriodLabel(period))}</p>
                </div>
                <button class="btn-primary btn-small" type="button" data-grade-bucket-add>+ Agregar nota</button>
            </div>
            <div class="grade-bucket-list">
                ${grades.map(grade => {
                    const items = getGradeItems(grade);
                    const value = getGradeFinalValue(grade);
                    return `
                        <div class="grade-bucket-item">
                            <div>
                                <strong>${escapeHTML(grade.evaluation || 'Calificación')}</strong>
                                <span>${items.length} ${items.length === 1 ? 'casillero' : 'casilleros'} - Promedio ${formatGradeValue(value)}</span>
                            </div>
                            <div class="grade-bucket-actions">
                                <button class="btn-secondary btn-small" type="button" data-grade-bucket-edit="${escapeHTML(grade.id)}">Editar</button>
                                <button class="btn-danger btn-small" type="button" data-grade-bucket-delete="${escapeHTML(grade.id)}">Eliminar</button>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;

    const closeModal = () => modal.remove();
    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.classList.contains('quick-modal-close')) closeModal();
        if (event.target.closest('[data-grade-bucket-add]')) {
            closeModal();
            openGradeForm(null, { subject, period, category });
        }
        const editButton = event.target.closest('[data-grade-bucket-edit]');
        if (editButton) {
            closeModal();
            openGradeForm(editButton.dataset.gradeBucketEdit);
        }
        const deleteButton = event.target.closest('[data-grade-bucket-delete]');
        if (deleteButton) {
            closeModal();
            deleteGrade(deleteButton.dataset.gradeBucketDelete);
        }
    });

    document.body.appendChild(modal);
}

function setGradeSort(mode) {
    gradeSortMode = mode;
    renderGrades(loadWorkspace());
}

function renderGrades(workspace) {
    const container = document.querySelector('.grades-container');
    if (!container) return;

    if (!workspace.grades.length) {
        container.innerHTML = emptyStateHTML('No has registrado calificaciones.', 'Agregar calificación', 'showAddGradeForm()');
        return;
    }

    const average = getAverageGrade(workspace);
    const grouped = workspace.grades.reduce((acc, grade) => {
        const subject = grade.subject || 'General';
        acc[subject] = acc[subject] || [];
        acc[subject].push(grade);
        return acc;
    }, {});

    const subjectRows = Object.entries(grouped).map(([subject, grades]) => {
        const summary = getSubjectGradeSummary(grades);
        return { subject, grades, summary, average: summary.average };
    }).sort((a, b) => a.subject.localeCompare(b.subject));

    if (gradeSortMode === 'high') subjectRows.sort((a, b) => (b.average || 0) - (a.average || 0));
    if (gradeSortMode === 'low') subjectRows.sort((a, b) => (a.average || 0) - (b.average || 0));

    const renderCell = (row, period, periodIndex, category = null) => {
        const value = category ? getCategoryAverage(row.grades, period.value, category) : period.average;
        const grades = category ? getCategoryGrades(row.grades, period.value, category) : [];
        const status = value === null ? 'empty' : getGradeStatus(value).replace(' ', '-');
        const label = category ? getGradeCategoryLabel(category) : period.label;
        const title = category ? `${row.subject} - ${period.label} - ${label}` : `${row.subject} - ${period.label}`;
        const cellType = category || 'period-average';
        return `
            <td class="grade-table-cell period-${periodIndex + 1} ${escapeHTML(cellType)}">
                <button class="period-grade-cell ${status}" type="button" data-grade-add="true" data-subject="${escapeHTML(row.subject)}" data-period="${escapeHTML(period.value)}" data-category="${escapeHTML(category || 'partial1')}" title="${escapeHTML(title)}">
                    <strong>${value === null ? '--' : formatGradeValue(value)}</strong>
                    <span>${category ? (grades.length ? `${grades.length} nota${grades.length === 1 ? '' : 's'}` : 'Agregar') : 'Periodo'}</span>
                </button>
            </td>
        `;
    };

    const renderMobilePeriod = (row, period) => {
        const categories = ['partial1', 'partial2', 'exam'];
        return `
            <section class="mobile-grade-period" aria-label="${escapeHTML(period.label)}">
                <h4>${escapeHTML(period.label)}</h4>
                <div class="mobile-grade-categories">
                    ${categories.map(category => {
                        const value = period[category];
                        const label = category === 'exam' ? 'Examen' : getGradeCategoryLabel(category);
                        return `
                            <button class="mobile-grade-category-row ${value === null ? 'empty' : ''}" type="button" data-grade-add="true" data-subject="${escapeHTML(row.subject)}" data-period="${escapeHTML(period.value)}" data-category="${escapeHTML(category)}" aria-label="Abrir ${escapeHTML(label)} de ${escapeHTML(period.label)}">
                                <span>${escapeHTML(label)}</span>
                                <strong>${value === null ? '--' : formatGradeValue(value)}</strong>
                            </button>
                        `;
                    }).join('')}
                </div>
                <div class="mobile-grade-period-average">
                    <span>Promedio del periodo</span>
                    <strong>${period.average === null ? '--' : period.average.toFixed(2)}</strong>
                </div>
            </section>
        `;
    };

    container.innerHTML = `
        <div class="grades-toolbar">
            <div class="grade-summary">
                <strong><span class="grade-summary-label">Promedio general:</span> <span class="grade-summary-value">${average.toFixed(2)}</span></strong>
                <span class="grade-status ${getGradeStatus(average).replace(' ', '-')}">${getGradeStatus(average)}</span>
            </div>
            <div class="grade-formula-note">Fórmula: promedio de parciales 70% + examen 30%.</div>
            <select aria-label="Ordenar calificaciones" onchange="setGradeSort(this.value)">
                <option value="subject" ${gradeSortMode === 'subject' ? 'selected' : ''}>Ordenar por materia</option>
                <option value="high" ${gradeSortMode === 'high' ? 'selected' : ''}>Promedio mayor</option>
                <option value="low" ${gradeSortMode === 'low' ? 'selected' : ''}>Promedio menor</option>
            </select>
        </div>
        <div class="period-gradebook-panel grades-table-wrapper">
            <table class="period-gradebook-table">
                <colgroup>
                    <col class="subject-column">
                    <col class="average-column">
                    ${gradePeriods.map(() => `
                        <col class="period-average-column">
                        <col class="partial-column">
                        <col class="partial-column">
                        <col class="exam-column">
                    `).join('')}
                </colgroup>
                <thead>
                    <tr class="period-header-row">
                        <th class="period-head subject-head" scope="col">Asignatura</th>
                        <th class="period-head average-head" scope="col">Promedio</th>
                        <th class="period-head period-average-head period-1" scope="col">Periodo 1</th>
                        <th class="period-head partial-head period-1" scope="col">Parcial 1</th>
                        <th class="period-head partial-head period-1" scope="col">Parcial 2</th>
                        <th class="period-head exam-head period-1" scope="col">Examen</th>
                        <th class="period-head period-average-head period-2" scope="col">Periodo 2</th>
                        <th class="period-head partial-head period-2" scope="col">Parcial 1</th>
                        <th class="period-head partial-head period-2" scope="col">Parcial 2</th>
                        <th class="period-head exam-head period-2" scope="col">Examen</th>
                        <th class="period-head period-average-head period-3" scope="col">Periodo 3</th>
                        <th class="period-head partial-head period-3" scope="col">Parcial 1</th>
                        <th class="period-head partial-head period-3" scope="col">Parcial 2</th>
                        <th class="period-head exam-head period-3" scope="col">Examen</th>
                    </tr>
                </thead>
                <tbody>
                    ${subjectRows.map(row => `
                        <tr class="period-subject-row">
                            <th class="period-subject-cell" scope="row">
                                <strong>${escapeHTML(row.subject)}</strong>
                                <small class="period-subject-count">${row.grades.length} ${row.grades.length === 1 ? 'calificación' : 'calificaciones'}</small>
                                <div class="mobile-grade-overview ${row.average === null ? 'empty' : getGradeStatus(row.average).replace(' ', '-')}">
                                    <div>
                                        <span>Promedio general</span>
                                        <strong>${row.average === null ? '--' : row.average.toFixed(2)}</strong>
                                    </div>
                                    <small>${row.average === null ? 'Sin datos' : getGradeStatus(row.average)}</small>
                                </div>
                                <div class="mobile-grade-periods">
                                    ${row.summary.periods.map(period => renderMobilePeriod(row, period)).join('')}
                                </div>
                            </th>
                            <td class="period-average-cell ${row.average === null ? 'empty' : getGradeStatus(row.average).replace(' ', '-')}">
                                <strong>${row.average === null ? '--' : row.average.toFixed(2)}</strong>
                                <span>${row.average === null ? 'Sin datos' : getGradeStatus(row.average)}</span>
                            </td>
                            ${row.summary.periods.map((period, periodIndex) => `
                                ${renderCell(row, period, periodIndex)}
                                ${renderCell(row, period, periodIndex, 'partial1')}
                                ${renderCell(row, period, periodIndex, 'partial2')}
                                ${renderCell(row, period, periodIndex, 'exam')}
                            `).join('')}
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;

    container.querySelectorAll('[data-grade-add]').forEach(button => {
        button.addEventListener('click', () => openGradeBucket(
            button.dataset.subject,
            button.dataset.period,
            button.dataset.category
        ));
    });
}
function addResourceUI() {
    openResourceForm();
}

function openResourceForm(resourceId = null) {
    const workspace = loadWorkspace();
    const resource = workspace.resources.find(item => item.id === resourceId);
    openQuickForm({
        title: resource ? 'Editar PDF simulado' : 'Subir PDF simulado',
        submitLabel: resource ? 'Actualizar recurso' : 'Guardar recurso',
        closeOnlyAfterSuccess: true,
        fields: [
            { name: 'title', label: 'Título del recurso', value: resource?.title || '', placeholder: 'Ej: Guía de estudio' },
            { name: 'subject', label: 'Materia', type: 'select', options: getSubjectOptions(workspace), value: resource?.subject || '' },
            { name: 'file', label: 'Archivo PDF simulado', type: 'file', accept: '.pdf', required: !resource },
            { name: 'description', label: 'Descripción del apunte', type: 'textarea', value: resource?.description || resource?.content || '', placeholder: 'Describe de qué trata el PDF' }
        ],
        onSubmit: values => {
            const fresh = loadWorkspace();
            const fileName = values.file?.name || resource?.fileName || `${values.title.trim()}.pdf`;
            const payload = {
                title: values.title.trim(),
                subject: values.subject,
                fileName,
                description: values.description.trim(),
                content: values.description.trim(),
                type: 'PDF simulado'
            };

            if (resourceId) {
                const item = fresh.resources.find(entry => entry.id === resourceId);
                if (item) Object.assign(item, payload);
                addRecent(fresh, `Editaste el recurso ${payload.title}.`);
            } else {
                fresh.resources.push({ id: createId(), usedAI: false, ...payload });
                addXP(fresh, 20);
                addRecent(fresh, `Subiste el PDF simulado ${payload.title}.`);
            }
            saveWorkspace(fresh);
            refreshWorkspaceUI();
            notify(resourceId ? 'Recurso actualizado.' : 'PDF simulado guardado.', 'success');
        }
    });
}

async function deleteResource(resourceId) {
    const deleteKey = `resource:${resourceId}`;
    if (!beginWorkspaceDelete(deleteKey)) return false;
    const workspace = loadWorkspace();
    const resource = workspace.resources.find(item => item.id === resourceId);
    try {
        const user = await getCurrentSupabaseUser();
        const { error } = await academicTable('resources')
            .delete()
            .eq('id', resourceId)
            .eq('user_id', user.id);

        if (error) {
            logSupabaseError('resources delete', error);
            throw error;
        }

        if (resource) pushRecentMessage(`Eliminaste el recurso ${resource.title}.`);
        removeWorkspaceItems('resources', item => item.id === resourceId);
        refreshResourceViews();
        notify('Recurso eliminado.', 'info');
        return true;
    } catch (error) {
        notify(error.message || 'No se pudo eliminar el recurso.', 'error');
        return false;
    } finally {
        finishWorkspaceDelete(deleteKey);
    }
}

function renderBackpack(workspace) {
    const section = document.getElementById('backpack');
    const container = document.querySelector('.backpack-container');
    if (!section || !container) return;

    const header = section.querySelector('.section-header');
    if (header && !header.querySelector('[data-action="add-resource"]')) {
        header.insertAdjacentHTML('beforeend', '<button class="btn-primary btn-small" data-action="add-resource" onclick="addResourceUI()">+ Subir PDF simulado</button>');
    }

    container.innerHTML = workspace.resources.length ? workspace.resources.map(resource => `
        <div class="resource-card">
            ${appIconHTML('file', 'resource-icon resource-pdf-icon pdf-icon material-icon')}
            <h4>${escapeHTML(resource.title)}</h4>
            <p class="resource-type">${escapeHTML(resource.subject)}  ${escapeHTML(resource.fileName || 'PDF simulado')}</p>
            <p class="resource-date">${escapeHTML(resource.description || resource.content || 'Sin descripción').slice(0, 130)}${(resource.description || resource.content || '').length > 130 ? '...' : ''}</p>
            <div class="resource-actions resource-actions-grid">
                <button class="btn-secondary btn-small" data-resource-view="${escapeHTML(resource.id)}">Ver</button>
                <button class="btn-secondary btn-small" data-resource-ai="${escapeHTML(resource.id)}">Preguntar a la IA</button>
                <button class="btn-secondary btn-small" data-resource-practice="${escapeHTML(resource.id)}">Practicar con PDF</button>
                <button class="btn-secondary btn-small" data-resource-edit="${escapeHTML(resource.id)}">Editar</button>
                <button class="btn-danger btn-small" data-resource-delete="${escapeHTML(resource.id)}">Eliminar</button>
            </div>
        </div>
    `).join('') : emptyStateHTML('No has subido apuntes todavía.', 'Subir primer PDF', 'addResourceUI()');

    container.querySelectorAll('[data-resource-view]').forEach(button => button.addEventListener('click', () => viewResource(button.dataset.resourceView)));
    container.querySelectorAll('[data-resource-ai]').forEach(button => button.addEventListener('click', () => askAIAboutResource(button.dataset.resourceAi)));
    container.querySelectorAll('[data-resource-practice]').forEach(button => button.addEventListener('click', () => practiceWithResource(button.dataset.resourcePractice)));
    container.querySelectorAll('[data-resource-edit]').forEach(button => button.addEventListener('click', () => openResourceForm(button.dataset.resourceEdit)));
    container.querySelectorAll('[data-resource-delete]').forEach(button => button.addEventListener('click', () => deleteResource(button.dataset.resourceDelete)));
}

function viewResource(resourceId) {
    const resource = loadWorkspace().resources.find(item => item.id === resourceId);
    if (!resource) return;
    showAIResult(`Vista simulada: ${resource.title}`, `Archivo: ${resource.fileName}\nMateria: ${resource.subject}\n\nDescripción:\n${resource.description || resource.content || 'Sin descripción'}\n\nNota: en una versión real aquí se abriría el PDF desde almacenamiento en Supabase, Hostinger o un backend propio.`);
    navigateTo('ai-assistant');
}

function markResourceAIUsed(resourceId, actionText) {
    const workspace = loadWorkspace();
    const resource = workspace.resources.find(item => item.id === resourceId);
    if (!resource) return null;
    resource.usedAI = true;
    addXP(workspace, 30);
    addRecent(workspace, actionText);
    saveWorkspace(workspace);
    refreshWorkspaceUI();
    return resource;
}

function askAIAboutResource(resourceId) {
    const resource = markResourceAIUsed(resourceId, 'Preguntaste a la IA sobre un PDF.');
    if (!resource) return;
    navigateTo('ai-assistant');
    setAIContextFromResource(resource);
    showAIResult('Respuesta de Tutor', buildResourceAIResponse(resource, 'summary'));
}

function practiceWithResource(resourceId) {
    const resource = markResourceAIUsed(resourceId, 'Iniciaste práctica con un PDF.');
    if (!resource) return;
    navigateTo('ai-assistant');
    setAIContextFromResource(resource);
    showAIResult('Zona de práctica con PDF', buildResourceAIResponse(resource, 'quiz'));
    notify('PDF cargado en la zona de estudio IA.', 'success');
}

function setAIContextFromResource(resource) {
    const topic = document.getElementById('ai-topic');
    if (!topic) return null;

    const resourceTitle = String(resource?.title || 'Recurso PDF').trim();
    const resourceFileName = String(resource?.fileName || 'PDF').trim();
    topic.value = `Recurso: ${resourceTitle}\nArchivo: ${resourceFileName}\n\n`;
    topic.focus();
    topic.setSelectionRange(topic.value.length, topic.value.length);
    return topic;
}

function buildResourceAIResponse(resource, type) {
    const base = `Basado en tu PDF de ${resource.subject}, "${resource.title}" (${resource.fileName}), `;
    const description = resource.description || resource.content || 'sin descripción detallada';

    if (type === 'quiz') {
        return `${base}aquí tienes 5 preguntas de practica:\n\n1. Cuál es la idea principal del PDF?\n2. Qué concepto se repite mas en el apunte?\n3. Cómo explicarias este tema a un companero?\n4. Qué ejemplo practico puedes crear?\n5. Qué pregunta podria aparecer en un examen?\n\nReferencia simulada: ${description}`;
    }
    if (type === 'open') {
        return `${base}aquí tienes preguntas abiertas:\n\n1. Explica con tus palabras el tema central.\n2. Relaciona el contenido con una clase anterior.\n3. Escribe una conclusion corta.\n\nReferencia simulada: ${description}`;
    }
    if (type === 'truefalse') {
        return `${base}practica verdadero/falso:\n\n1. El apunte tiene una idea principal identificable. (V)\n2. No es necesario repasar ejemplos. (F)\n3. Las definiciones ayudan a organizar el estudio. (V)\n4. El contenido no se puede convertir en preguntas. (F)\n\nReferencia simulada: ${description}`;
    }
    if (type === 'flashcards') {
        return `${base}flashcards sugeridas:\n\nTarjeta 1: Tema central / ${resource.title}\nTarjeta 2: Materia / ${resource.subject}\nTarjeta 3: Punto clave / ${description.slice(0, 100)}...`;
    }
    if (type === 'simple') {
        return `${base}explicacion sencilla:\n\nEste PDF puede estudiarse separando primero el tema, luego las ideas importantes y finalmente practicando con preguntas cortas.\n\nReferencia simulada: ${description}`;
    }
    return `${base}resumen simulado:\n\nEl recurso contiene información util para estudiar ${resource.subject}. Conviene convertirlo en preguntas, flashcards y ejemplos para reforzar el aprendizaje.\n\nReferencia simulada: ${description}`;
}

function getResourceFromAIInput() {
    const text = getAIInput();
    const title = (text.match(/PDF simulado: (.*)/) || [])[1]?.split('\n')[0];
    if (!title) return null;
    return loadWorkspace().resources.find(resource => resource.title === title) || null;
}

let currentTutorPdf = null;
let currentTutorTopic = '';

function getStoredTutorTopic() {
    return getTutorStorageValue('acStudyTutorTopic');
}

function setTutorTopic(topic) {
    currentTutorTopic = String(topic || '').trim();
    if (typeof tutorState !== 'undefined') {
        tutorState.topic = currentTutorTopic;
    }
    if (currentTutorTopic) {
        setTutorStorageValue('acStudyTutorTopic', currentTutorTopic);
    }
}

function normalizeTutorText(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function isTutorHistoryNearBottom(messages, threshold = 120) {
    if (!messages) return false;
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight <= threshold;
}

function scrollTutorHistoryToEnd(messages, shouldScroll = true) {
    if (!messages || !shouldScroll) return;

    requestAnimationFrame(() => {
        messages.scrollTo({
            top: messages.scrollHeight,
            behavior: 'smooth'
        });
    });
}

function formatTutorInlineMarkdown(value) {
    return escapeHTML(String(value || ''))
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
}

function renderTutorMarkdown(value, prepared = false) {
    if (!prepared && typeof window !== 'undefined' && window.ACTutorMath) {
        return window.ACTutorMath.markdown(value, text => renderTutorMarkdown(text, true));
    }
    const lines = String(value || '').replace(/\r\n?/g, '\n').split('\n');
    const output = [];
    let paragraph = [];
    let listType = '';
    let listItems = [];

    const flushParagraph = () => {
        if (!paragraph.length) return;
        output.push(`<p>${paragraph.map(formatTutorInlineMarkdown).join('<br>')}</p>`);
        paragraph = [];
    };

    const flushList = () => {
        if (!listType || !listItems.length) return;
        output.push(`<${listType}>${listItems.map(item => `<li>${formatTutorInlineMarkdown(item)}</li>`).join('')}</${listType}>`);
        listType = '';
        listItems = [];
    };

    lines.forEach(line => {
        const trimmed = line.trim();
        const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
        const unorderedItem = trimmed.match(/^[-*]\s+(.+)$/);
        const orderedItem = trimmed.match(/^\d+[.)]\s+(.+)$/);

        if (!trimmed) {
            flushParagraph();
            flushList();
            return;
        }

        if (/^_{3,}$|^-{3,}$|^\*{3,}$/.test(trimmed)) {
            flushParagraph();
            flushList();
            output.push('<hr>');
            return;
        }

        if (heading) {
            flushParagraph();
            flushList();
            const level = heading[1].length === 1 ? 'h3' : 'h4';
            output.push(`<${level}>${formatTutorInlineMarkdown(heading[2])}</${level}>`);
            return;
        }

        if (unorderedItem || orderedItem) {
            flushParagraph();
            const nextListType = unorderedItem ? 'ul' : 'ol';
            if (listType && listType !== nextListType) flushList();
            listType = nextListType;
            listItems.push((unorderedItem || orderedItem)[1]);
            return;
        }

        flushList();
        paragraph.push(trimmed);
    });

    flushParagraph();
    flushList();
    return output.join('');
}

function appendTutorMessage(type, content, title = '') {
    const messages = document.getElementById('tutor-messages');
    if (!messages) return false;

    const shouldFollowLatest = isTutorHistoryNearBottom(messages);
    const message = document.createElement('div');
    const isUser = type === 'user';
    message.className = `tutor-message ${isUser ? 'tutor-user' : 'tutor-bot'}`;

    const displayContent = isUser ? String(content || '') : polishSpanishText(content);
    const displayTitle = isUser ? String(title || '') : polishSpanishText(title);
    const safeContent = isUser
        ? `<p>${escapeHTML(displayContent).replace(/\n/g, '<br>')}</p>`
        : renderTutorMarkdown(displayContent);
    const safeTitle = displayTitle ? `<strong class="tutor-message-title">${escapeHTML(displayTitle)}</strong>` : '';
    message.innerHTML = `${safeTitle}${safeContent || '<p></p>'}`;

    messages.appendChild(message);
    if (!isUser) window.ACTutorMath?.typeset(message);
    scrollTutorHistoryToEnd(messages, shouldFollowLatest);
    return true;
}

function appendTutorPracticeCards(topic) {
    const messages = document.getElementById('tutor-messages');
    if (!messages) return false;

    const cleanTopic = escapeHTML(topic || 'tu tema');
    const lowerTopic = String(topic || '').toLowerCase();
    const isLimits = /limite|limites/.test(lowerTopic);
    const questions = isLimits
        ? [
            'Que significa que una funcion se acerque a un valor?',
            'Cuando existe un limite por izquierda y por derecha?',
            'Cómo reconocerias una discontinuidad en una grafica?',
            'Resuelve un ejemplo sencillo usando sustitucion directa.',
            'Explica con tus palabras para qué sirven los limites.'
        ]
        : [
            `Que es ${topic} con tus propias palabras?`,
            `Cuál es la idea principal de ${topic}?`,
            `Menciona un ejemplo practico de ${topic}.`,
            `Que parte de ${topic} te parece mas dificil y por que?`,
            `Cómo explicarias ${topic} a un companero en un minuto?`
        ];

    const message = document.createElement('div');
    message.className = 'tutor-message tutor-bot tutor-practice-response';
    message.innerHTML = `
        <strong>Practica sobre ${cleanTopic}</strong>
        <p>Responde estas tarjetas una por una. Cuando termines, puedes pedirme que revise tus respuestas.</p>
        <div class="tutor-practice-grid">
            ${questions.map((question, index) => `
                <article class="tutor-practice-card">
                    <span>${index + 1}</span>
                    <p>${escapeHTML(question)}</p>
                </article>
            `).join('')}
        </div>
    `;

    const shouldFollowLatest = isTutorHistoryNearBottom(messages);
    messages.appendChild(message);
    scrollTutorHistoryToEnd(messages, shouldFollowLatest);
    return true;
}

function generateTutorAnswer() {
    const topic = getAIInput();
    if (!topic) {
        notify('Escribe una pregunta o pega un texto.', 'error');
        return;
    }

    const answer = buildAIResponse('tutor', topic);
    appendTutorMessage('user', topic);
    showAIResult('Tutor', answer);

    const input = document.getElementById('ai-topic');
    if (input) {
        input.value = '';
        input.focus();
    }
}

function extractStudyTopic(prompt) {
    return normalizeTutorText(prompt)
        .replace(/pdf simulado cargado:[\s\S]*/g, '')
        .replace(/ayudame a|ayudame|por favor|porfa|explicame|explica|dime|hazme|hacer|investiga|ensename|dame|un resumen de|resumen de/g, '')
        .replace(/paso a paso|lo paso a paso|con detalle|detalladamente/g, '')
        .replace(/que es|que son|cual es|sobre|acerca de|este pdf|del pdf|de este pdf|mi pdf/g, '')
        .replace(/conceptos|concepto|debo aprender|aprender|del tema|tema/g, '')
        .replace(/\b(el|la|los|las|un|una|unos|unas|de|del)\b/g, ' ')
        .replace(/[?.,;:!]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function isTutorFollowUp(prompt) {
    const text = normalizeTutorText(prompt);
    return Boolean(currentTutorTopic) && /(utilizarlo|usarlo|aplicarlo|eso|esto|lo anterior|vida cotidiana|ocasiones|ejemplo|sirve|para qué|cuando se usa|donde se usa|como se usa|ejercicios|conceptos|debo aprender|tema)/.test(text);
}

function isConceptRequest(prompt) {
    return /(concepto|conceptos|ideas clave|puntos clave|debo aprender|que debo aprender|aprender del tema)/.test(normalizeTutorText(prompt));
}

function isEmptyTutorTopic(topic) {
    const clean = normalizeTutorText(topic)
        .replace(/el tema que estas estudiando|tema que estas estudiando/g, '')
        .replace(/\b(tema|concepto|conceptos|dame|quiero|saber|aprender)\b/g, '')
        .trim();
    return clean.length < 3;
}

function getTutorConcepts(topic) {
    const plain = normalizeTutorText(topic);

    if (/interes compuesto|interes|compuesto/.test(plain)) {
        setTutorTopic('interes compuesto');
        return `Conceptos que debes aprender sobre interes compuesto:\n\n1. Capital inicial:\nEs el dinero con el que empiezas una inversion, ahorro o deuda.\n\n2. Tasa de interes:\nEs el porcentaje que se aplica en cada periodo. Por ejemplo, 10% se escribe como 0.10.\n\n3. Tiempo o periodos:\nEs la cantidad de veces que se aplica el interes. Puede ser en anos, meses o dias, segun el caso.\n\n4. Monto final:\nEs el dinero total que queda despues de aplicar el interes compuesto.\n\n5. Fórmula:\nA = P(1 + r)^t\nP es capital inicial, r es tasa, t es tiempo y A es monto final.\n\n6. Interes sobre interes:\nEs la idea mas importante: los intereses ganados se suman al capital y luego tambien generan nuevos intereses.\n\n7. Diferencia con interes simple:\nEn interes simple, el interes siempre se calcula sobre el capital inicial. En interes compuesto, se calcula sobre el capital mas los intereses acumulados.\n\n8. Uso real:\nSe usa en ahorros, inversiones, prestamos, tarjetas de credito y planes de retiro.\n\nSi dominas esos conceptos, ya puedes resolver ejercicios basicos de interes compuesto.`;
    }

    if (/limite|limites/.test(plain)) {
        setTutorTopic('limites');
        return `Conceptos que debes aprender sobre limites:\n\n1. Funcion:\nEs la expresion o regla que estas analizando.\n\n2. Variable x:\nEs el valor que se acerca a un numero determinado.\n\n3. Valor al que se acerca la funcion:\nEs el resultado que la funcion va tomando cuando x se aproxima al punto.\n\n4. Limite lateral izquierdo:\nAnaliza que pasa cuando x se acerca desde valores menores.\n\n5. Limite lateral derecho:\nAnaliza que pasa cuando x se acerca desde valores mayores.\n\n6. Existencia del limite:\nEl limite existe si el lado izquierdo y el lado derecho llegan al mismo valor.\n\n7. Continuidad:\nUna funcion es continua si no presenta saltos, huecos o cortes en el punto analizado.\n\n8. Uso real:\nLos limites sirven para entender continuidad, derivadas, graficas y cambios en funciones.`;
    }

    return `Para darte conceptos correctos necesito el tema exacto.\n\nEscribe, por ejemplo:\n- Dame conceptos de interes compuesto\n- Dame conceptos de limites\n- Dame conceptos de fotosintesis\n\nAsi te respondo con conceptos reales del tema, no con una plantilla general.`;
}

function getTutorExplanation(topic, originalPrompt) {
    const normalized = topic || currentTutorTopic || 'el tema que estas estudiando';
    const plainTopic = normalizeTutorText(normalized);
    const prompt = normalizeTutorText(originalPrompt);
    const pdfName = currentTutorPdf?.name || '';
    const pdfTopic = pdfName ? pdfName.replace(/\.pdf$/i, '').replace(/[-_]/g, ' ') : '';

    if (isConceptRequest(originalPrompt)) {
        if (currentTutorTopic && isEmptyTutorTopic(topic)) {
            return getTutorConcepts(currentTutorTopic);
        }
        if (!isEmptyTutorTopic(normalized)) {
            return getTutorConcepts(normalized);
        }
        return getTutorConcepts('');
    }

    if (currentTutorPdf && /ejercicio|ejercicios|pregunta|preguntas|practica|practicar/.test(prompt)) {
        const pdfPlain = normalizeTutorText(`${pdfTopic} ${prompt}`);
        if (/limite|limites/.test(pdfPlain)) {
            setTutorTopic('limites');
            return `Ejercicios de practica basados en el PDF "${pdfName}":\n\n1. Concepto basico:\nExplica con tus palabras que significa que una funcion se acerque a un valor.\n\n2. Limite directo:\nSi f(x) = x + 3, cual es el limite cuando x se acerca a 2?\nRespuesta esperada: 5.\n\n3. Limites laterales:\nSi por la izquierda la funcion se acerca a 4 y por la derecha tambien se acerca a 4, el limite existe? Cuál es?\nRespuesta esperada: Si existe, y es 4.\n\n4. Caso donde no existe:\nSi por la izquierda la funcion se acerca a 2 y por la derecha se acerca a 6, existe el limite?\nRespuesta esperada: No existe, porque los dos lados no llegan al mismo valor.\n\n5. Aplicacion grafica:\nMira una grafica y observa hacia donde se acercan los valores de y cuando x se acerca al punto indicado.\n\nConsejo:\nPara resolver limites, primero intenta sustitucion directa. Si no funciona, revisa la grafica, simplifica la expresion o analiza los lados.`;
        }

        return `Ejercicios de practica basados en el PDF "${pdfName}":\n\n1. Explica el tema principal del PDF con tus palabras.\n2. Escribe tres conceptos importantes que aparezcan en el documento.\n3. Crea un ejemplo relacionado con ${pdfTopic || normalized}.\n4. Responde: para qué sirve este tema en clase?\n5. Resume el contenido en cinco lineas.\n\nCuando respondas, puedo ayudarte a revisar si esta correcto.`;
    }

    if (currentTutorPdf && /explica|explicame|que es|que son|entender|no entiendo/.test(prompt)) {
        const pdfPlain = normalizeTutorText(`${pdfTopic} ${prompt}`);
        if (/limite|limites/.test(pdfPlain)) {
            setTutorTopic('limites');
            return `Te explico el PDF "${pdfName}" de forma sencilla.\n\nEl tema es limites.\n\nUn limite sirve para saber a que valor se acerca una funcion cuando x se acerca a un numero. No se trata siempre de reemplazar y ya; muchas veces se trata de observar el comportamiento de la funcion cerca de ese punto.\n\nEjemplo sencillo:\nImagina que x se acerca a 2. Si al mirar la funcion, los valores de y se acercan a 5, entonces decimos que el limite es 5.\n\nLo mas importante:\n1. Mira el numero al que se acerca x.\n2. Observa a que valor se acerca la funcion.\n3. Revisa si por la izquierda y por la derecha se llega al mismo resultado.\n4. Si ambos lados coinciden, el limite existe.\n\nPara que sirve:\nLos limites sirven para entender continuidad, derivadas, graficas y cambios. Son una base importante del calculo.`;
        }
    }

    if (currentTutorPdf && /resumen|resume|resumir|pdf|apunte/.test(prompt)) {
        const sourceTopic = pdfTopic || normalized;
        if (/limite|limites/.test(normalizeTutorText(`${sourceTopic} ${prompt}`))) {
            setTutorTopic('limites');
            return `Resumen del PDF "${pdfName}":\n\nTema central:\nEl PDF trata sobre limites, un concepto de matematica que explica a que valor se acerca una funcion cuando la variable se aproxima a un numero.\n\nQue es un limite:\nUn limite sirve para estudiar el comportamiento de una funcion cerca de un punto. No siempre importa el valor exacto en ese punto; lo importante es hacia donde se acerca la funcion.\n\nIdea principal:\nSi x se acerca a un numero y los valores de la funcion se acercan a un mismo resultado, entonces ese resultado es el limite.\n\nLimites laterales:\n1. Limite por la izquierda: observa que pasa cuando x se acerca desde valores menores.\n2. Limite por la derecha: observa que pasa cuando x se acerca desde valores mayores.\n3. Si los dos lados llegan al mismo numero, el limite existe.\n4. Si llegan a numeros diferentes, el limite no existe.\n\nEjemplo:\nSi cuando x se acerca a 2, la funcion se acerca a 5 por ambos lados, entonces el limite es 5.\n\nPara que sirve:\nLos limites se usan para entender continuidad, cambios en funciones, derivadas, graficas y problemas donde una funcion se acerca a un valor sin tocarlo exactamente.\n\nResumen final:\nEl PDF explica que los limites ayudan a analizar tendencias. La clave es mirar que pasa cerca de un punto, comparar izquierda y derecha, y confirmar si ambos lados llegan al mismo valor.`;
        }

        return `Resumen del PDF "${pdfName}":\n\nTema central:\nEl documento se enfoca en ${sourceTopic}. Presenta conceptos principales, ejemplos y puntos que el estudiante debe organizar para estudiar mejor.\n\nIdeas principales:\n1. El tema se puede dividir en definicion, caracteristicas y ejemplos.\n2. Las partes importantes son los conceptos que se repiten o que aparecen como base para ejercicios.\n3. Los ejemplos ayudan a comprobar si el contenido fue entendido.\n4. Las preguntas de repaso sirven para practicar antes de una prueba.\n\nResumen corto:\nEste PDF explica ${sourceTopic} de manera introductoria. La idea principal es entender que significa el tema, reconocer sus elementos mas importantes y aplicarlo en ejercicios o situaciones de clase.\n\nConclusiones:\n- Identifica las definiciones clave.\n- Separa ejemplos de teoria.\n- Practica con preguntas cortas.\n- Explica el tema con tus propias palabras para comprobar que lo entendiste.\n\nPregunta de practica:\nCuál es la idea principal de ${sourceTopic} y que ejemplo podrias resolver para demostrarlo?`;
    }

    if (/interes compuesto|interes|compuesto/.test(plainTopic)) {
        setTutorTopic('interes compuesto');
        if (/ejercicio|ejercicios|practica|practicar|respuesta|respuestas|comprobar|resolver/.test(prompt)) {
            return `Claro. Aqui tienes 5 ejercicios de interes compuesto para resolver. Primero intenta hacerlos tu, y al final te dejo las respuestas para comprobar.\n\nFórmula:\nA = P(1 + r)^t\n\nDonde:\nA = monto final\nP = capital inicial\nr = tasa de interes en decimal\nt = tiempo o numero de periodos\n\nEjercicios:\n\n1. Una persona deposita 100 dolares al 10% anual durante 2 anos. Cuanto dinero tendra al final?\n\n2. Si inviertes 250 dolares al 8% anual durante 3 anos, cual sera el monto final?\n\n3. Un estudiante ahorra 500 dolares en una cuenta que genera 5% anual durante 4 anos. Cuanto tendra despues de ese tiempo?\n\n4. Una deuda de 300 dolares crece con interes compuesto del 12% anual durante 2 anos. Cual sera el monto final?\n\n5. Si una inversion de 1000 dolares crece al 6% anual durante 5 anos, cual sera el monto final aproximado?\n\nRespuestas para comprobar:\n\n1. A = 100(1 + 0.10)^2 = 121.00 dolares.\n\n2. A = 250(1 + 0.08)^3 = 314.93 dolares aproximadamente.\n\n3. A = 500(1 + 0.05)^4 = 607.75 dolares aproximadamente.\n\n4. A = 300(1 + 0.12)^2 = 376.32 dolares.\n\n5. A = 1000(1 + 0.06)^5 = 1338.23 dolares aproximadamente.\n\nCómo comprobarlos:\nConvierte el porcentaje a decimal, suma 1, eleva al tiempo y multiplica por el capital inicial.`;
        }

        if (/vida cotidiana|ocasiones|utilizar|usar|sirve|aplicar|aplicarlo/.test(prompt)) {
            return `El interes compuesto se usa en muchas situaciones de la vida cotidiana porque explica como crece una cantidad cuando se acumulan intereses sobre intereses.\n\nOcasiones donde se utiliza:\n1. Ahorros bancarios:\nSi guardas dinero en una cuenta que genera intereses, cada periodo el banco calcula intereses sobre el dinero inicial mas lo que ya ganaste.\n\n2. Inversiones:\nCuando inviertes en fondos, certificados o planes de ahorro, el dinero puede crecer con interes compuesto si las ganancias se reinvierten.\n\n3. Prestamos:\nAlgunos prestamos calculan intereses sobre saldos acumulados. Por eso, si se deja una deuda sin abonar a tiempo, puede aumentar mas rapido.\n\n4. Tarjetas de credito:\nSi dejas una deuda pendiente, los intereses pueden sumarse al saldo y luego generar mas intereses. Esto hace que la deuda crezca.\n\n5. Planes de retiro:\nMientras mas temprano empiezas a ahorrar, mas tiempo tiene el interes compuesto para hacer crecer el dinero.\n\nEjemplo de vida diaria:\nSi ahorras 100 dolares al 10% anual y no retiras las ganancias, despues del primer ano tienes 110. En el segundo ano ya no ganas interes sobre 100, sino sobre 110. Por eso crece mas rapido.\n\nConclusion:\nEl interes compuesto sirve para entender como crece el dinero con el tiempo, tanto para ganar mas en ahorros e inversiones como para evitar que una deuda aumente demasiado.`;
        }

        return `Interes compuesto\n\nQue es:\nEl interes compuesto es una forma de calcular ganancias o deudas donde los intereses se suman al capital inicial y despues tambien generan nuevos intereses. Por eso se dice que es "interes sobre interes".\n\nFormula principal:\nMonto final = Capital inicial x (1 + tasa) ^ tiempo\n\nTambien se puede escribir asi:\nA = P(1 + r)^t\n\nDonde:\nP = capital inicial, es decir, el dinero con el que empiezas.\nr = tasa de interes por periodo, escrita en decimal. Por ejemplo, 10% = 0.10.\nt = numero de periodos.\nA = monto final despues de aplicar el interes compuesto.\n\nCómo funciona:\nSi inviertes 100 dolares al 10% anual durante 3 anos:\nAno 1: 100 x 1.10 = 110\nAno 2: 110 x 1.10 = 121\nAno 3: 121 x 1.10 = 133.10\n\nResultado:\nAl final tendrias 133.10 dolares. La ganancia no fue solo 30, porque cada ano el interes se calculo sobre una cantidad mas grande.\n\nEn que se usa:\n1. Ahorros e inversiones.\n2. Prestamos y deudas.\n3. Tarjetas de credito.\n4. Cuentas bancarias.\n5. Crecimiento de dinero en el tiempo.\n\nDiferencia con interes simple:\nEn el interes simple, el interes siempre se calcula sobre el capital inicial.\nEn el interes compuesto, el interes se calcula sobre el capital inicial mas los intereses acumulados.\n\nEjemplo rapido:\nSi tienes 200 dolares al 5% durante 2 anos:\nA = 200(1 + 0.05)^2\nA = 200(1.05)^2\nA = 200 x 1.1025\nA = 220.50\n\nConclusion:\nEl interes compuesto es importante porque muestra como el dinero puede crecer mas rapido con el tiempo. Mientras mayor sea la tasa o mas largo sea el tiempo, mas grande sera el monto final.`;
    }

    if (/térmica|termodinamica|calor|temperatura/.test(plainTopic)) {
        return `La térmica es una parte de la física que estudia el calor, la temperatura y como la energía se transfiere entre los cuerpos.\n\nExplicación sencilla:\nCuando un cuerpo esta caliente, sus particulas se mueven con mas energía. Cuando esta frio, se mueven con menos energía. La térmica ayuda a entender como cambia esa energía y por que el calor pasa de un cuerpo caliente a uno mas frio.\n\nConceptos importantes:\n1. Temperatura: indica que tan caliente o frio esta un cuerpo.\n2. Calor: es energía que se transfiere por diferencia de temperatura.\n3. Equilibrio termico: ocurre cuando dos cuerpos llegan a la misma temperatura.\n4. Dilatacion: algunos materiales aumentan su tamano cuando se calientan.\n\nEjemplo:\nSi pones una cuchara fria dentro de una taza de cafe caliente, la cuchara se calienta porque recibe energía térmica del cafe.\n\nEn resumen:\nLa térmica explica como se comporta el calor y como afecta a los objetos.`;
    }

    if (/limite|limites/.test(plainTopic)) {
        setTutorTopic('limites');
        return `Un limite en matematica describe a que valor se acerca una funcion cuando la variable se aproxima a un numero.\n\nExplicación sencilla:\nNo siempre importa el valor exacto de la funcion en un punto. A veces importa hacia donde se acerca. Eso es un limite.\n\nEjemplo:\nSi x se acerca a 2 y la funcion se acerca a 5, decimos que el limite es 5.\n\nPara entender limites:\n1. Mira a que numero se acerca x.\n2. Observa a que valor se acerca la funcion.\n3. Revisa el comportamiento por la izquierda y por la derecha.\n4. Si ambos lados llegan al mismo valor, el limite existe.\n\nEn resumen:\nLos limites sirven para estudiar continuidad, derivadas y cambios en funciones.`;
    }

    if (/física/.test(plainTopic)) {
        return `La física es la ciencia que estudia la materia, la energía, el movimiento, las fuerzas y los fenomenos naturales.\n\nExplicación sencilla:\nLa física intenta responder preguntas como: por que cae un objeto, como se mueve un carro, como viaja la luz o como se transfiere el calor.\n\nRamas importantes:\n1. Mecanica: estudia movimiento y fuerzas.\n2. Termica: estudia calor y temperatura.\n3. Electricidad: estudia cargas y corriente electrica.\n4. Optica: estudia la luz.\n\nEjemplo:\nCuando lanzas una pelota, la física explica su velocidad, su trayectoria y por que vuelve a caer.\n\nEn resumen:\nLa física ayuda a entender como funciona el mundo que nos rodea.`;
    }

    if (isEmptyTutorTopic(normalized)) {
        return `Necesito que me digas el tema exacto para responder bien.\n\nPor ejemplo:\n- Qué es el interes compuesto?\n- Dame conceptos de limites\n- Explicame la fotosintesis\n- Dame ejercicios de ecuaciones\n\nAsi puedo darte una respuesta real sobre el tema, no una plantilla generica.`;
    }

    setTutorTopic(normalized);
    return fallbackInteligente(normalized, detectTutorIntent(originalPrompt));
}

function buildAIResponse(type, topic) {
    const resource = getResourceFromAIInput();
    if (resource) {
        if (type === 'questions') return buildResourceAIResponse(resource, 'quiz');
        if (type === 'flashcards') return buildResourceAIResponse(resource, 'flashcards');
        if (type === 'simple') return buildResourceAIResponse(resource, 'simple');
        if (type === 'open') return buildResourceAIResponse(resource, 'open');
        if (type === 'truefalse') return buildResourceAIResponse(resource, 'truefalse');
        return buildResourceAIResponse(resource, 'summary');
    }

    const reference = topic.length > 380 ? `${topic.slice(0, 380)}...` : topic;
    if (type === 'tutor') {
        const contextReference = isTutorFollowUp(reference)
            ? `${currentTutorTopic}. Pregunta del estudiante: ${reference}`
            : reference;
        const extractedTopic = isTutorFollowUp(reference)
            ? currentTutorTopic
            : extractStudyTopic(reference);
        return getTutorExplanation(extractedTopic, contextReference);
    }
    if (currentTutorPdf && type === 'summary') {
        return getTutorExplanation(extractStudyTopic(reference), reference);
    }
    if (type === 'quiz') {
        return `Cuestionario simulado sobre ${reference}:\n\n1. Explica el tema con tus palabras.\n2. Qué ejemplo puedes resolver?\n3. Cuál es el error mas comun?\n4. Cómo lo explicarias en clase?\n5. Qué debes repasar antes del examen?`;
    }
    if (type === 'open') {
        return `Preguntas abiertas:\n\n1. Explica ${reference} con tus palabras.\n2. Crea un ejemplo propio.\n3. Relaciona el tema con una situacion real.`;
    }
    if (type === 'truefalse') {
        return `Verdadero/Falso:\n\n1. El tema tiene conceptos clave que se pueden resumir. (V)\n2. No hace falta practicar. (F)\n3. Crear preguntas ayuda a estudiar. (V)\n4. Las flashcards sirven para repasar rapido. (V)`;
    }
    if (type === 'flashcards') {
        return `Flashcards:\n\nTarjeta 1\nPregunta: Qué es ${reference}?\nRespuesta: Escribe una definicion corta.\n\nTarjeta 2\nPregunta: Cuál es un ejemplo?\nRespuesta: Crea un caso practico.\n\nTarjeta 3\nPregunta: Qué debo recordar?\nRespuesta: La información principal y sus aplicaciones.`;
    }
    if (type === 'simple') {
        return `Explicación sencilla:\n\nPiensa en este tema como una idea principal con varias piezas alrededor. Primero entiende la definicion, luego mira ejemplos y finalmente practica respondiendo preguntas.`;
    }
    return `Resumen:\n\nEl contenido sobre ${reference} puede organizarse en definiciones, ideas clave, ejemplos y preguntas de practica. Para estudiar mejor, conviertelo en una lista corta y repasala con flashcards.`;
}

function generateQuiz() {
    const topic = getAIInput();
    if (!topic) {
        notify('Ingresa un tema o pega un texto corto.', 'error');
        return;
    }
    showAIResult('Cuestionario generado', buildAIResponse('quiz', topic));
}

function generatePracticeCards() {
    const input = document.getElementById('ai-topic');
    const typedTopic = getAIInput();
    const topic = typedTopic || tutorState.lastTopic || tutorState.topic || '';

    if (!topic) {
        notify('Escribe un tema o pega un texto corto para practicar.', 'error');
        return;
    }

    appendTutorMessage('user', `Practicar: ${topic}`);
    appendTutorPracticeCards(extractStudyTopic(topic) || topic);

    if (input) {
        input.value = '';
        input.focus();
    }
}

function generateOpenQuestions() {
    const topic = getAIInput();
    if (!topic) {
        notify('Ingresa un tema o pega un texto corto.', 'error');
        return;
    }
    showAIResult('Preguntas abiertas', buildAIResponse('open', topic));
}

function generateTrueFalse() {
    const topic = getAIInput();
    if (!topic) {
        notify('Ingresa un tema o pega un texto corto.', 'error');
        return;
    }
    showAIResult('Verdadero/Falso', buildAIResponse('truefalse', topic));
}

// ============================================
// TUTOR EDUCATIVO SIMULADO CON CONTEXTO
// Punto central para conectar el asistente con un servicio externo mas adelante.
// ============================================

const TUTOR_STORAGE_PREFIX = 'ac_edunity_tutor';
const TUTOR_LEGACY_STORAGE_KEYS = [
    'acStudyTutorHistory',
    'acStudyTutorPendingQuestion',
    'acStudyTutorTopic',
    'acStudyTutorSubtopic',
    'acStudyLastTutorResponse',
    'acStudyTutorMode'
];
let activeTutorUserId = '';
let tutorAuthGeneration = 0;
let tutorRequestOwnerId = '';

const tutorState = {
    mode: 'explain',
    topic: '',
    messages: [],
    lastTopic: '',
    lastIntent: '',
    lastAnswer: '',
    lastUserMessage: '',
    turnCount: 0,
    history: [],
    pendingQuestion: null
};
let lastTopic = '';
let lastSubtopic = '';
let lastIntent = '';
let chatHistory = tutorState.history;
let lastTutorResponse = '';
let tutorRequestInProgress = false;

function normalizeTutorUserId(userId) {
    const normalized = String(userId || '').trim().toLowerCase();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(normalized)
        ? normalized
        : '';
}

function getTutorStorageKey(userId) {
    const normalizedUserId = normalizeTutorUserId(userId);
    return normalizedUserId ? `${TUTOR_STORAGE_PREFIX}_history_${normalizedUserId}` : '';
}

function getTutorScopedStorageKey(userId, storageName) {
    const normalizedUserId = normalizeTutorUserId(userId);
    if (!normalizedUserId) return '';
    if (storageName === 'acStudyTutorHistory') return getTutorStorageKey(normalizedUserId);

    const areaByStorageName = {
        acStudyTutorPendingQuestion: 'pending',
        acStudyTutorTopic: 'topic',
        acStudyTutorSubtopic: 'subtopic',
        acStudyLastTutorResponse: 'last_response',
        acStudyTutorMode: 'mode'
    };
    const area = areaByStorageName[storageName];
    return area ? `${TUTOR_STORAGE_PREFIX}_${area}_${normalizedUserId}` : '';
}

function removeLegacyTutorStorage() {
    try {
        TUTOR_LEGACY_STORAGE_KEYS.forEach(key => localStorage.removeItem(key));
    } catch (error) {
        // El historial heredado se ignora si el almacenamiento no está disponible.
    }
}

function getTutorStorageValue(storageName, userId = activeTutorUserId) {
    const key = getTutorScopedStorageKey(userId, storageName);
    if (!key) return '';
    try {
        return localStorage.getItem(key) || '';
    } catch (error) {
        return '';
    }
}

function setTutorStorageValue(storageName, value, userId = activeTutorUserId) {
    const normalizedUserId = normalizeTutorUserId(userId);
    const key = getTutorScopedStorageKey(normalizedUserId, storageName);
    if (!key || normalizedUserId !== activeTutorUserId) return false;
    try {
        localStorage.setItem(key, String(value ?? ''));
        return true;
    } catch (error) {
        return false;
    }
}

function getTutorHistory(userId = activeTutorUserId) {
    const key = getTutorStorageKey(userId);
    if (!key) return [];
    try {
        const history = JSON.parse(localStorage.getItem(key) || '[]');
        if (!Array.isArray(history)) return [];
        return history
            .filter(item => item && ['user', 'assistant'].includes(item.role) && String(item.content || '').trim())
            .map(item => ({ ...item, content: String(item.content).slice(0, 12000) }))
            .slice(-16);
    } catch (error) {
        return [];
    }
}

function saveTutorHistory(userId = activeTutorUserId) {
    const normalizedUserId = normalizeTutorUserId(userId);
    const key = getTutorStorageKey(normalizedUserId);
    if (!key || normalizedUserId !== activeTutorUserId) return false;
    try {
        localStorage.setItem(key, JSON.stringify(tutorState.history.slice(-16)));
        return true;
    } catch (error) {
        return false;
    }
}

function getTutorPendingQuestion(userId = activeTutorUserId) {
    const key = getTutorScopedStorageKey(userId, 'acStudyTutorPendingQuestion');
    if (!key) return null;
    try {
        return JSON.parse(localStorage.getItem(key) || 'null');
    } catch (error) {
        return null;
    }
}

function saveTutorPendingQuestion(userId = activeTutorUserId) {
    const normalizedUserId = normalizeTutorUserId(userId);
    const key = getTutorScopedStorageKey(normalizedUserId, 'acStudyTutorPendingQuestion');
    if (!key || normalizedUserId !== activeTutorUserId) return false;
    try {
        if (tutorState.pendingQuestion) {
            localStorage.setItem(key, JSON.stringify(tutorState.pendingQuestion));
        } else {
            localStorage.removeItem(key);
        }
        return true;
    } catch (error) {
        return false;
    }
}

function renderTutorConversation() {
    const messages = document.getElementById('tutor-messages');
    if (!messages) return;

    messages.innerHTML = '';
    if (!activeTutorUserId || !tutorState.history.length) {
        messages.innerHTML = `
            <div class="tutor-message tutor-bot">
                <strong>Tutor</strong>
                <p>${activeTutorUserId
                    ? 'Puedes escribirme un tema, pegar un texto corto o pedirme explicaciones, ejercicios, flashcards o preguntas de práctica.'
                    : 'Inicia sesión para usar tu historial privado del Tutor.'}</p>
            </div>
        `;
        applyTutorSuggestionPreference();
        return;
    }

    tutorState.history.forEach(item => {
        appendTutorMessage(item.role === 'user' ? 'user' : 'bot', item.content, item.role === 'assistant' ? 'Tutor' : '');
    });
    messages.scrollTop = messages.scrollHeight;
    applyTutorSuggestionPreference();
}

function resetTutorConversationMemory() {
    tutorState.history = [];
    tutorState.messages = [];
    tutorState.lastTopic = '';
    tutorState.lastIntent = '';
    tutorState.lastAnswer = '';
    tutorState.lastUserMessage = '';
    tutorState.turnCount = 0;
    tutorState.topic = '';
    tutorState.pendingQuestion = null;
    tutorState.mode = 'explain';
    lastTopic = '';
    lastIntent = '';
    lastSubtopic = '';
    chatHistory = tutorState.history;
    lastTutorResponse = '';
    currentTutorTopic = '';
}

function setTutorAuthenticatedUser(user) {
    const nextUserId = normalizeTutorUserId(user?.id);
    if (nextUserId === activeTutorUserId) return;

    tutorAuthGeneration += 1;
    tutorRequestInProgress = false;
    tutorRequestOwnerId = '';
    resetTutorConversationMemory();
    activeTutorUserId = nextUserId;
    renderTutorConversation();

    if (!activeTutorUserId) return;

    tutorState.history = getTutorHistory(activeTutorUserId);
    tutorState.pendingQuestion = getTutorPendingQuestion(activeTutorUserId);
    tutorState.topic = getTutorStorageValue('acStudyTutorTopic') || '';
    tutorState.lastTopic = tutorState.topic;
    tutorState.mode = getTutorStorageValue('acStudyTutorMode') || 'explain';
    lastTopic = tutorState.topic;
    lastSubtopic = getTutorStorageValue('acStudyTutorSubtopic') || '';
    lastTutorResponse = getTutorStorageValue('acStudyLastTutorResponse') || '';
    currentTutorTopic = tutorState.topic;
    chatHistory = tutorState.history;
    renderTutorConversation();

    const label = document.getElementById('tutor-mode-label');
    if (label) {
        label.textContent = `Modo ${getTutorModeName(tutorState.mode)}`;
        label.dataset.mode = tutorState.mode;
    }
}

function rememberTutorTopic(topic) {
    const cleanTopic = String(topic || '').trim();
    if (!cleanTopic) return;
    tutorState.topic = cleanTopic;
    tutorState.lastTopic = cleanTopic;
    lastTopic = cleanTopic;
    currentTutorTopic = cleanTopic;
    setTutorStorageValue('acStudyTutorTopic', cleanTopic);
}

function rememberTutorSubtopic(subtopic) {
    const cleanSubtopic = String(subtopic || '').trim();
    if (!cleanSubtopic) return;
    lastSubtopic = cleanSubtopic;
    setTutorStorageValue('acStudyTutorSubtopic', cleanSubtopic);
}

function setTutorMode(mode, button) {
    tutorState.mode = mode || 'explain';
    tutorState.lastIntent = tutorState.mode;
    lastIntent = tutorState.mode;
    setTutorStorageValue('acStudyTutorMode', tutorState.mode);

    document.querySelectorAll('.tutor-tabs button').forEach(tab => tab.classList.remove('active'));
    if (button) button.classList.add('active');

    const label = document.getElementById('tutor-mode-label');
    if (label) {
        label.textContent = `Modo ${getTutorModeName(tutorState.mode)}`;
        label.dataset.mode = tutorState.mode;
    }

    if (button && tutorState.mode !== 'explain') {
        handleTutorModeAction(tutorState.mode);
    }
}

function getTutorModeName(mode) {
    const names = {
        explain: 'explicar',
        practice: 'practicar',
        review: 'repasar',
        flashcards: 'flashcards',
        exam: 'examen'
    };
    return names[mode] || 'explicar';
}

function clearTutorChat() {
    const messages = document.getElementById('tutor-messages');
    if (!messages || !activeTutorUserId) return;

    const userId = activeTutorUserId;
    const keys = TUTOR_LEGACY_STORAGE_KEYS
        .map(storageName => getTutorScopedStorageKey(userId, storageName))
        .filter(Boolean);

    resetTutorConversationMemory();

    try {
        keys.forEach(key => localStorage.removeItem(key));
    } catch (error) {
        // Solo se elimina el estado del Tutor perteneciente a la cuenta activa.
    }

    messages.innerHTML = `
        <div class="tutor-message tutor-bot">
            <strong>Tutor</strong>
            <p>Chat limpio. Escribe un tema o una pregunta y empezamos desde cero.</p>
        </div>
    `;

    const label = document.getElementById('tutor-mode-label');
    if (label) {
        label.textContent = 'Modo explicar';
        label.dataset.mode = tutorState.mode;
    }
    applyTutorSuggestionPreference();
}

function resetTutorState() {
    resetTutorConversationMemory();
    renderTutorConversation();
}

function addTutorHistory(role, content, userId = activeTutorUserId) {
    const normalizedUserId = normalizeTutorUserId(userId);
    if (!normalizedUserId || normalizedUserId !== activeTutorUserId) return false;
    if (!['user', 'assistant'].includes(role) || !String(content || '').trim()) return false;

    tutorState.history.push({
        role,
        content,
        topic: tutorState.topic,
        mode: tutorState.mode,
        at: new Date().toISOString()
    });
    tutorState.history = tutorState.history.slice(-16);
    chatHistory = tutorState.history;
    tutorState.messages.push({ role, content });
    tutorState.messages = tutorState.messages.slice(-12);
    if (role === 'user') {
        tutorState.lastUserMessage = content;
    }
    if (role === 'assistant') {
        tutorState.lastAnswer = content;
    }
    saveTutorHistory(normalizedUserId);
    applyTutorSuggestionPreference();
    return true;
}

function normalizeTutorTopic(topic) {
    const text = normalizeTutorText(topic);
    const mappedTopics = [
        { pattern: /(calor especifico)/, topic: 'calor especifico' },
        { pattern: /(calor latente)/, topic: 'calor latente' },
        { pattern: /(física térmica|térmica|termodinamica|calor y temperatura|calor|temperatura|calorimetria)/, topic: 'física térmica' },
        { pattern: /(funciones geometricas|funcion geometrica|geometria con funciones)/, topic: 'funciones geometricas' },
        { pattern: /(funciones cuadraticas|funcion cuadratica|parabola|parabolas)/, topic: 'funciones cuadraticas' },
        { pattern: /(funciones lineales|funcion lineal|recta|rectas)/, topic: 'funciones lineales' },
        { pattern: /(funciones inversas|funcion inversa|inversa|inversas)/, topic: 'funciones inversas' },
        { pattern: /(interes compuesto|interes compuestos)/, topic: 'interes compuesto' },
        { pattern: /(multiplicacion|multiplicaciones|multiplicar|tabla de multiplicar)/, topic: 'multiplicaciones' },
        { pattern: /(matriz|matrices)/, topic: 'matrices' },
        { pattern: /(base de datos|bases de datos|sql)/, topic: 'SQL y bases de datos' },
        { pattern: /\bhtml\b/, topic: 'HTML' },
        { pattern: /\bcss\b/, topic: 'CSS' },
        { pattern: /(javascript|java script|\bjs\b)/, topic: 'JavaScript' },
        { pattern: /(porcentaje|porcentajes)/, topic: 'porcentajes' },
        { pattern: /(movimiento rectilineo|mru|movimiento)/, topic: 'movimiento rectilineo' },
        { pattern: /(energía|energía mecanica|energía cinetica|energía potencial)/, topic: 'energía' },
        { pattern: /(fuerza|leyes de newton)/, topic: 'fuerza' },
        { pattern: /(redes|red informatica|internet)/, topic: 'redes' }
    ];
    const match = mappedTopics.find(item => item.pattern.test(text));
    return match ? match.topic : text.trim();
}

function detectTutorTopic(message) {
    const text = normalizeTutorText(message);
    const knownTopic = normalizeTutorTopic(text);
    const isOnlyAction = /^(dame|hazme|quiero|necesito|puedes|ahora|otra|otro|explica|explicame)?\s*(ejemplos?|ejercicios?|preguntas?|resumen|repaso|flashcards|tarjetas|cuestionario|examen|conceptos?|usos?|aplicaciones?)\b/.test(text);

    if (isTutorFollowUp(message) || isOnlyAction) {
        return tutorState.lastTopic || tutorState.topic || currentTutorTopic || '';
    }

    if (knownTopic && knownTopic !== text) return knownTopic;

    const extracted = text
        .replace(/ayudame|por favor|porfa|explicame|explica|dime|hazme|hacer|dame|quiero|necesito|puedes|me puedes/g, ' ')
        .replace(/que es|que son|definicion|define|resumen|resumir|ejemplos|ejemplo|ejercicios|ejercicio|preguntas|pregunta|flashcards|cuestionario|conceptos|concepto|tema|del tema|debo aprender|pasos|paso a paso|para estudiar|para examen/g, ' ')
        .replace(/\b(el|la|los|las|un|una|unos|unas|de|del|en|para|con|sobre|acerca|mi|este|esta|esto|eso)\b/g, ' ')
        .replace(/[?.,;:!]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (extracted.length >= 3) return normalizeTutorTopic(extracted);
    return tutorState.lastTopic || tutorState.topic || '';
}

function isTutorFollowUp(message) {
    const text = normalizeTutorText(message);
    return /(eso|esto|lo anterior|sobre eso|de eso|ese tema|este tema|lo que dijiste|lo puedo usar|en que situaciones|vida cotidiana|dame ejemplos|otro ejemplo|explicame mejor|hazme ejercicios|dame ejercicios|como se usa|para qué sirve|cuando se usa|aplicaciones|usos|y ejemplos|ahora dame|tambien dame|continua|sigue)/.test(text);
}

function isFollowUpQuestion(message) {
    return isTutorFollowUp(message);
}

function updateTutorDemoContext(message) {
    const detectedTopic = detectTutorTopic(message);
    const followUp = isFollowUpQuestion(message);

    if (detectedTopic && (!followUp || !tutorState.lastTopic)) {
        rememberTutorTopic(detectedTopic);
    }

    const intent = detectTutorIntent(message);
    tutorState.lastIntent = intent;
    lastIntent = intent;
    return {
        topic: tutorState.lastTopic || tutorState.topic || detectedTopic,
        intent,
        isFollowUp: followUp
    };
}

function buildTutorFlashcards(topic) {
    const cleanTopic = topic || 'tu tema';
    if (normalizeTutorText(cleanTopic).includes('multiplic')) {
        return `Flashcards de multiplicaciones:\n\n1. Pregunta: Qué significa multiplicar?\nRespuesta: Sumar varias veces el mismo numero.\n\n2. Pregunta: Cuanto es 6 x 4?\nRespuesta: 24.\n\n3. Pregunta: Qué estrategia ayuda?\nRespuesta: Separar decenas y unidades para calcular mejor.`;
    }
    if (normalizeTutorText(cleanTopic).includes('física')) {
        return `Flashcards de física térmica:\n\n1. Pregunta: Qué es calor?\nRespuesta: Energía que se transfiere por diferencia de temperatura.\n\n2. Pregunta: Qué mide la temperatura?\nRespuesta: Qué tan caliente o frio esta un cuerpo.\n\n3. Pregunta: Qué es equilibrio térmico?\nRespuesta: Cuando dos cuerpos alcanzan la misma temperatura.`;
    }
    return `Flashcards de ${cleanTopic}:\n\n1. Pregunta: Qué es ${cleanTopic}?\nRespuesta: Es el concepto principal que debes comprender.\n\n2. Pregunta: Para que sirve?\nRespuesta: Para resolver actividades, explicar ideas y aplicar el tema en ejemplos.\n\n3. Pregunta: Cómo lo estudio?\nRespuesta: Lee la definicion, revisa un ejemplo y practica con preguntas.`;
}

function buildTutorExam(topic) {
    const cleanTopic = topic || 'tu tema';
    if (normalizeTutorText(cleanTopic).includes('multiplic')) {
        return `Mini examen de multiplicaciones:\n\n1. Resuelve 12 x 4.\n2. Resuelve 25 x 3.\n3. Explica por que 5 x 6 es igual a 6 x 5.\n4. Resuelve 18 x 5.\n5. Escribe un problema cotidiano que use multiplicacion.`;
    }
    if (normalizeTutorText(cleanTopic).includes('física')) {
        return `Mini examen de física térmica:\n\n1. Cuál es la diferencia entre calor y temperatura?\n2. Qué significa equilibrio térmico?\n3. Da un ejemplo de transferencia de calor en casa.\n4. Qué pasa cuando el hielo recibe calor?\n5. Para que sirve estudiar los cambios de estado?`;
    }
    return `Mini examen de ${cleanTopic}:\n\n1. Define el tema con tus palabras.\n2. Menciona dos conceptos importantes.\n3. Da un ejemplo sencillo.\n4. Explica para qué sirve.\n5. Crea una pregunta que podria salir en clase.`;
}

function handleTutorModeAction(mode) {
    const topic = tutorState.lastTopic || tutorState.topic || '';
    if (!topic) {
        appendTutorMessage('bot', 'Primero dime que tema quieres estudiar.', 'Tutor');
        return;
    }

    const actions = {
        practice: `Dame ejercicios de ${topic}`,
        review: `Repasa ${topic}`,
        flashcards: `Flashcards de ${topic}`,
        exam: `Examen de ${topic}`
    };

    sendTutorMessage(actions[mode] || `Explicame ${topic}`, getTutorModeName(mode));
}

function showTutorThinking() {
    const messages = document.getElementById('tutor-messages');
    if (!messages) return null;

    const thinking = document.createElement('div');
    thinking.className = 'tutor-message tutor-bot tutor-thinking';
    thinking.innerHTML = '<strong>Tutor</strong><p>Pensando...</p>';
    const shouldFollowLatest = isTutorHistoryNearBottom(messages);
    messages.appendChild(thinking);
    scrollTutorHistoryToEnd(messages, shouldFollowLatest);
    return thinking;
}

function setTutorSendingState(isSending) {
    const sendButton = document.querySelector('#ai-assistant .tutor-send');
    const input = document.getElementById('ai-topic');

    if (sendButton) {
        sendButton.disabled = Boolean(isSending);
        sendButton.classList.toggle('is-loading', Boolean(isSending));
        sendButton.textContent = isSending ? 'Pensando...' : 'Enviar';
    }

    if (input) {
        input.setAttribute('aria-busy', String(Boolean(isSending)));
    }
}

function detectTutorIntent(message) {
    const text = normalizeTutorText(message);

    if (tutorState.pendingQuestion && !/(otra pregunta|hazme preguntas|preguntas|cuestionario|examen|flashcards|resumen|explica|ejercicio)/.test(text)) {
        return 'answer-check';
    }
    if (/flashcard|tarjeta|tarjetas/.test(text)) return 'flashcards';
    if (/formula|formulas|ecuacion|regla/.test(text)) return 'formula';
    if (/cuestionario|examen|preparar examen|evaluacion/.test(text)) return 'exam';
    if (/pregunta|preguntas|practicar|practica/.test(text)) return 'practice';
    if (/ejercicio|ejercicios|resolver|problema|problemas/.test(text)) return 'exercises';
    if (/resumen|resume|resumir|repasar|repaso/.test(text)) return 'review';
    if (/ejemplo|ejemplos|vida cotidiana|utilizar|usar|aplicar|sirve|uso/.test(text)) return 'example';
    if (/paso|pasos|procedimiento|como se resuelve/.test(text)) return 'steps';
    if (/concepto|conceptos|ideas clave|puntos clave|debo aprender/.test(text)) return 'concepts';
    if (/que es|que son|definicion|define/.test(text)) return 'definition';
    if (/que es|definicion|define|explicame|explica|no entiendo|ayuda/.test(text)) return 'explain';

    if (tutorState.mode === 'practice') return 'practice';
    if (tutorState.mode === 'review') return 'review';
    if (tutorState.mode === 'flashcards') return 'flashcards';
    if (tutorState.mode === 'exam') return 'exam';
    return 'explain';
}

function extractTutorTopic(message, intent) {
    const text = normalizeTutorText(message);
    const foundTopic = findKnowledgeTopic(text);
    if (foundTopic) return foundTopic;

    if (tutorState.topic) {
        const currentProfile = getTopicProfile(tutorState.topic);
        if (findTutorSubtopic(text, currentProfile)) return tutorState.topic;
    }

    const followUp = /(eso|esto|lo anterior|del tema|este tema|utilizarlo|usarlo|aplicarlo|dame conceptos tema|conceptos tema|dame ejemplos|hazme preguntas|ahora ejercicios|resumelo|resumen|conceptos|ejemplos|ejercicios|flashcards|en que casos|cuando se usa|para qué sirve)/.test(text);
    if (followUp && tutorState.topic) return tutorState.topic;

    const clean = text
        .replace(/ayudame|por favor|porfa|explicame|explica|dime|hazme|hacer|dame|quiero|necesito|puedes/g, ' ')
        .replace(/que es|que son|definicion|resumen|resumir|ejemplos|ejemplo|ejercicios|ejercicio|preguntas|pregunta|flashcards|cuestionario|conceptos|concepto|tema|del tema|debo aprender|pasos|paso a paso/g, ' ')
        .replace(/\b(el|la|los|las|un|una|unos|unas|de|del|en|para|con|sobre|acerca|mi|este|esta)\b/g, ' ')
        .replace(/[?.,;:!]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (clean.length >= 3) return clean;
    return tutorState.topic || '';
}

const knowledgeBase = {
    'física térmica': {
        aliases: ['física térmica', 'térmica', 'termodinamica', 'calor y temperatura', 'cambio de estado', 'equilibrio térmico', 'conduccion', 'conveccion', 'radiacion'],
        title: 'física térmica',
        definition: 'La física térmica es la rama de la física que estudia el calor, la temperatura y los cambios de energía térmica entre los cuerpos.',
        explanation: 'La temperatura indica que tan caliente o frio esta un cuerpo. El calor es energía que se transfiere de un cuerpo a otro por diferencia de temperatura. El equilibrio térmico ocurre cuando dos cuerpos alcanzan la misma temperatura. En algunos procesos puede haber cambio de temperatura y en otros puede haber cambio de estado.',
        characteristics: ['La temperatura mide el estado termico de un cuerpo', 'El calor se transfiere por diferencia de temperatura', 'El equilibrio térmico ocurre cuando dos cuerpos llegan a la misma temperatura', 'Puede existir cambio de temperatura o cambio de estado', 'Relaciona masa, calor especifico y calor latente'],
        concepts: ['Calor', 'Temperatura', 'Equilibrio termico', 'Energía térmica', 'Calor especifico', 'Calor latente', 'Cambio de estado'],
        formula: 'Q = m * c * DeltaT\nQ = m * L\n\nDonde:\nQ es el calor.\nm es la masa.\nc es el calor especifico.\nDeltaT es el cambio de temperatura.\nL es el calor latente.',
        example: 'Si calientas agua en una olla, la energía del fuego pasa al agua como calor. Por eso aumenta su temperatura. Si sigue recibiendo calor, puede llegar a hervir y cambiar de liquido a vapor.',
        uses: 'Sirve para explicar calentamiento, enfriamiento, cambios de estado, equilibrio térmico, cocina, clima, motores, refrigeracion y procesos industriales.',
        exercises: ['Cuál es la diferencia entre calor y temperatura?', 'Que significa equilibrio térmico?', 'Para que sirve la formula Q = m * c * DeltaT?', 'Que ocurre cuando una sustancia cambia de estado?', 'Que representa el calor latente?'],
        answers: ['La temperatura mide que tan caliente o frio esta un cuerpo; el calor es energía transferida.', 'Que dos cuerpos alcanzan la misma temperatura.', 'Para calcular calor cuando cambia la temperatura.', 'La sustancia cambia de fase, por ejemplo de liquido a vapor.', 'La energía necesaria para cambiar de estado sin cambiar temperatura.'],
        flashcards: [['Que estudia la física térmica?', 'Calor, temperatura y energía térmica entre cuerpos.'], ['Que es calor?', 'Energía que se transfiere por diferencia de temperatura.'], ['Formula con cambio de temperatura', 'Q = m * c * DeltaT'], ['Formula con cambio de estado', 'Q = m * L']],
        subtopics: {
            calor: {
                definition: 'El calor es energía que se transfiere de un cuerpo a otro por diferencia de temperatura.',
                explanation: 'El calor siempre fluye espontaneamente del cuerpo con mayor temperatura al de menor temperatura hasta acercarse al equilibrio térmico.',
                example: 'Si tocas una taza caliente, el calor pasa de la taza a tu mano.',
                question: 'Cuál es la diferencia entre calor y temperatura?'
            },
            temperatura: {
                definition: 'La temperatura indica que tan caliente o frio esta un cuerpo.',
                explanation: 'Esta relacionada con la energía de movimiento de las particulas de una sustancia.',
                example: 'Un vaso con agua a 80 grados Celsius tiene mayor temperatura que uno a 20 grados Celsius.',
                question: 'Que mide la temperatura en un cuerpo?'
            },
            'equilibrio térmico': {
                definition: 'El equilibrio térmico ocurre cuando dos cuerpos en contacto alcanzan la misma temperatura.',
                explanation: 'Cuando se llega al equilibrio térmico, deja de haber transferencia neta de calor entre los cuerpos.',
                example: 'Una cuchara fria dentro de sopa caliente se calienta hasta acercarse a la temperatura de la sopa.',
                question: 'Que ocurre cuando dos cuerpos alcanzan equilibrio térmico?'
            },
            'cambio de estado': {
                definition: 'El cambio de estado es la transformacion de una sustancia de solido a liquido, liquido a gas, gas a liquido u otro estado por ganancia o perdida de calor.',
                explanation: 'Durante el cambio de estado, la energía recibida o liberada se usa para cambiar la estructura de la sustancia, no necesariamente para aumentar o disminuir la temperatura.',
                example: 'Cuando el hielo recibe calor, se derrite y pasa de solido a liquido. Cuando el agua hierve, pasa de liquido a vapor.',
                question: 'Que ocurre con la temperatura durante un cambio de estado?'
            },
            'calor especifico': {
                definition: 'El calor especifico es la cantidad de calor necesaria para aumentar en un grado la temperatura de una unidad de masa de una sustancia.',
                explanation: 'Un material con calor especifico alto necesita mas energía para calentarse.',
                example: 'El agua tiene calor especifico alto, por eso tarda mas en calentarse que algunos metales.',
                question: 'Que representa c en Q = m * c * DeltaT?'
            },
            'calor latente': {
                definition: 'El calor latente es la energía necesaria para qué una sustancia cambie de estado sin cambiar su temperatura.',
                explanation: 'Se usa en procesos como fusion, vaporizacion, condensacion y solidificacion.',
                example: 'El agua puede seguir recibiendo calor mientras hierve, pero su temperatura se mantiene casi constante durante el cambio a vapor.',
                question: 'Que representa L en Q = m * L?'
            },
            conduccion: {
                definition: 'La conduccion es la transferencia de calor por contacto directo entre particulas.',
                explanation: 'Ocurre con facilidad en solidos, especialmente en metales.',
                example: 'Una cuchara metalica se calienta cuando queda dentro de una olla caliente.',
                question: 'Por qué los metales conducen bien el calor?'
            },
            conveccion: {
                definition: 'La conveccion es la transferencia de calor por movimiento de un fluido, como liquidos o gases.',
                explanation: 'Las zonas calientes suben y las frias bajan, generando corrientes.',
                example: 'El agua caliente sube dentro de una olla mientras el agua mas fria baja.',
                question: 'En que estados de la materia ocurre principalmente la conveccion?'
            },
            radiacion: {
                definition: 'La radiacion es la transferencia de energía térmica mediante ondas, sin necesitar contacto directo.',
                explanation: 'Puede ocurrir incluso en el vacio.',
                example: 'El Sol calienta la Tierra por radiacion.',
                question: 'Por qué la radiacion no necesita contacto directo?'
            }
        }
    },
    'calor especifico': {
        aliases: ['calor especifico'],
        title: 'calor especifico',
        definition: 'El calor especifico es la cantidad de calor que necesita una unidad de masa de una sustancia para aumentar su temperatura en un grado.',
        explanation: 'Cada material necesita distinta energía para calentarse. Por eso el agua tarda mas en calentarse que otros materiales: tiene calor especifico alto.',
        characteristics: ['Depende del material', 'Se relaciona con cambios de temperatura', 'Aparece en la formula Q = m * c * DeltaT', 'Mientras mayor es c, mas calor se necesita'],
        concepts: ['Calor', 'Masa', 'Cambio de temperatura', 'Material', 'Energía térmica'],
        formula: 'Q = m * c * DeltaT',
        example: 'Para calentar una masa de agua se necesita mas energía que para calentar una masa similar de metal, porque el agua tiene mayor calor especifico.',
        uses: 'Se usa para calcular energía necesaria al calentar o enfriar sustancias.',
        exercises: ['Que representa c en Q = m * c * DeltaT?', 'Si c aumenta, se necesita mas o menos calor?', 'En que procesos se usa el calor especifico?'],
        answers: ['El calor especifico.', 'Mas calor.', 'En calentamiento o enfriamiento con cambio de temperatura.'],
        flashcards: [['c', 'Calor especifico'], ['Formula', 'Q = m * c * DeltaT'], ['Idea clave', 'Materiales distintos requieren distinta energía']]
    },
    'calor latente': {
        aliases: ['calor latente'],
        title: 'calor latente',
        definition: 'El calor latente es la energía que una sustancia absorbe o libera para cambiar de estado sin cambiar su temperatura.',
        explanation: 'Durante un cambio de estado, como hielo a agua o agua a vapor, la energía se usa para romper o formar enlaces, no para subir la temperatura.',
        characteristics: ['Ocurre en cambios de estado', 'No cambia la temperatura durante el proceso', 'Depende de la sustancia', 'Puede ser de fusion o vaporizacion'],
        concepts: ['Cambio de estado', 'Fusion', 'Vaporizacion', 'Energía', 'Masa'],
        formula: 'Q = m * L',
        example: 'Cuando el agua hierve, sigue recibiendo calor, pero su temperatura se mantiene cerca de 100 grados Celsius mientras cambia a vapor.',
        uses: 'Se usa para estudiar ebullicion, fusion, evaporacion, refrigeracion y cambios de fase.',
        exercises: ['Que representa L?', 'Por qué no cambia la temperatura durante el cambio de estado?', 'Que formula usa calor latente?'],
        answers: ['El calor latente.', 'Porque la energía se usa para cambiar de estado.', 'Q = m * L.'],
        flashcards: [['Calor latente', 'Energía para cambiar de estado'], ['Formula', 'Q = m * L'], ['Ejemplo', 'Agua hirviendo que pasa a vapor']]
    },
    'funciones geometricas': {
        aliases: ['funciones geometricas', 'funcion geometrica', 'geometricas', 'geometria con funciones'],
        title: 'funciones geometricas',
        definition: 'Las funciones geometricas son relaciones matematicas que ayudan a representar figuras, medidas y comportamientos graficos. Permiten estudiar rectas, curvas, areas, perimetros, volumenes, puntos, transformaciones y patrones dentro del plano o del espacio.',
        explanation: 'En geometria, una funcion puede describir como cambia una medida cuando cambia otra. Por ejemplo, una recta puede representarse con una funcion lineal, una parabola con una funcion cuadratica y el area de una figura puede depender de una variable como el lado o el radio.',
        characteristics: ['Relacionan variables con figuras o medidas', 'Se pueden representar en graficas', 'Ayudan a estudiar rectas, curvas y superficies', 'Permiten calcular areas, perimetros o volumenes', 'Conectan algebra y geometria'],
        concepts: ['Plano cartesiano', 'Puntos', 'Rectas', 'Curvas', 'Area', 'Perimetro', 'Funcion lineal', 'Funcion cuadratica', 'Transformaciones'],
        formula: 'Ejemplos: recta y = mx + b, parabola y = ax^2 + bx + c, area de un cuadrado A = l^2, perimetro P = 4l.',
        example: 'Una funcion lineal como y = 2x + 1 representa una recta. Una funcion cuadratica como y = x^2 representa una parabola. Si el lado de un cuadrado es x, su area se puede representar como A(x) = x^2.',
        uses: 'Sirven para interpretar graficas, resolver problemas de medidas, modelar figuras, calcular areas y entender como cambian las formas cuando cambian sus dimensiones.',
        exercises: ['Representa y = 2x + 1 en una grafica y describe que figura forma.', 'Si el lado de un cuadrado mide x, escribe la funcion de su area.', 'Explica por que y = x^2 forma una parabola.', 'Da un ejemplo de una funcion que represente un perimetro.', 'Identifica si y = 3x + 2 es lineal o cuadratica.'],
        answers: ['Forma una recta.', 'A(x) = x^2.', 'Porque al elevar x al cuadrado, los valores forman una curva simetrica.', 'P(x) = 4x para un cuadrado.', 'Es lineal.'],
        flashcards: [
            ['Que son funciones geometricas?', 'Relaciones matematicas que representan figuras, medidas o graficas.'],
            ['Que funcion representa una recta?', 'Una funcion lineal: y = mx + b.'],
            ['Que funcion representa una parabola?', 'Una funcion cuadratica: y = ax^2 + bx + c.'],
            ['Cómo se representa el area de un cuadrado?', 'A(x) = x^2.']
        ]
    },
    'funciones cuadraticas': {
        aliases: ['funciones cuadraticas', 'funcion cuadratica', 'parabolas', 'parabola'],
        title: 'funciones cuadraticas',
        definition: 'Una funcion cuadratica es una funcion polinomica de segundo grado cuya grafica es una parabola.',
        explanation: 'Se usa para representar situaciones donde hay crecimiento curvo, trayectoria, areas o maximos y minimos.',
        characteristics: ['Tiene una variable elevada al cuadrado', 'Su grafica es una parabola', 'Puede abrir hacia arriba o hacia abajo', 'Tiene vertice', 'Puede cortar al eje x en cero, uno o dos puntos'],
        concepts: ['Parabola', 'Vertice', 'Eje de simetria', 'Raices', 'Concavidad'],
        formula: 'f(x) = ax^2 + bx + c, con a diferente de 0.',
        example: 'f(x) = x^2 - 4 tiene una parabola que corta al eje x en x = -2 y x = 2.',
        uses: 'Se usa en física para trayectorias, en economia para ganancias y en geometria para areas.',
        exercises: ['Identifica a, b y c en f(x)=2x^2+3x-1.', 'Que forma tiene la grafica de una cuadratica?', 'Si a es positivo, hacia donde abre la parabola?'],
        answers: ['a=2, b=3, c=-1.', 'Una parabola.', 'Hacia arriba.'],
        flashcards: [['Formula general', 'f(x)=ax^2+bx+c'], ['Grafica', 'Parabola'], ['Vertice', 'Punto minimo o maximo de la parabola']]
    },
    'funciones lineales': {
        aliases: ['funciones lineales', 'funcion lineal', 'rectas', 'recta'],
        title: 'funciones lineales',
        definition: 'Una funcion lineal representa una relacion de cambio constante y su grafica es una recta.',
        explanation: 'Cada vez que x aumenta una cantidad, y cambia siempre en la misma proporcion.',
        characteristics: ['Grafica recta', 'Cambio constante', 'Tiene pendiente', 'Puede cortar el eje y'],
        concepts: ['Pendiente', 'Intercepto', 'Plano cartesiano', 'Variacion constante'],
        formula: 'y = mx + b, donde m es la pendiente y b es el corte con el eje y.',
        example: 'y = 2x + 1 significa que por cada aumento de 1 en x, y aumenta 2.',
        uses: 'Se usa para costos fijos y variables, velocidad constante y comparaciones proporcionales.',
        exercises: ['En y=3x+2, cual es la pendiente?', 'Grafica y=x+1.', 'Que representa b en y=mx+b?'],
        answers: ['La pendiente es 3.', 'Una recta que corta en 1.', 'El corte con el eje y.'],
        flashcards: [['Funcion lineal', 'Relacion con grafica recta'], ['Pendiente', 'Indica inclinacion'], ['Formula', 'y=mx+b']]
    },
    'interes compuesto': {
        aliases: ['interes compuesto', 'interes', 'compuesto'],
        title: 'interes compuesto',
        definition: 'El interes compuesto es el calculo donde los intereses se suman al capital inicial y luego tambien generan nuevos intereses.',
        explanation: 'Se llama interes sobre interes porque cada periodo se calcula sobre una cantidad mayor.',
        characteristics: ['Crecimiento acumulativo', 'Depende del capital inicial', 'Depende de la tasa', 'Depende del tiempo', 'Crece mas rapido que el interes simple'],
        concepts: ['Capital inicial', 'Tasa de interes', 'Tiempo', 'Monto final', 'Interes sobre interes'],
        formula: 'M = C(1 + i)^t o A = P(1 + r)^t.',
        example: 'Si inviertes 100 dolares al 10% por 2 anos: M = 100(1.10)^2 = 121 dolares.',
        uses: 'Se usa en ahorros, inversiones, prestamos, tarjetas de credito y planes de retiro.',
        exercises: ['Calcula 100 dolares al 10% por 2 anos.', 'Calcula 250 dolares al 8% por 3 anos.', 'Calcula 500 dolares al 5% por 4 anos.', 'Explica la diferencia con interes simple.', 'Convierte 12% a decimal.'],
        answers: ['121.00 dolares.', '314.93 dolares aproximadamente.', '607.75 dolares aproximadamente.', 'El simple calcula sobre capital inicial; el compuesto sobre capital mas intereses.', '0.12.'],
        flashcards: [['Formula', 'M = C(1+i)^t'], ['Capital', 'Dinero inicial'], ['Tasa', 'Porcentaje aplicado por periodo'], ['Clave', 'Interes sobre interes']]
    },
    'logica matematica': {
        aliases: ['logica matematica', 'logica', 'proposiciones'],
        title: 'logica matematica',
        definition: 'La lógica matemática estudia razonamientos, proposiciones y reglas para determinar si un argumento es válido.',
        explanation: 'Ayuda a analizar enunciados verdaderos o falsos usando conectores como y, o, no, entonces y si y solo si.',
        characteristics: ['Usa proposiciones', 'Trabaja con valores de verdad', 'Usa conectores lógicos', 'Permite construir tablas de verdad'],
        concepts: ['Proposición', 'Negacion', 'Conjuncion', 'Disyuncion', 'Implicacion', 'Tabla de verdad'],
        formula: 'Ejemplo: p -> q significa si p entonces q.',
        example: 'p: estudio. q: apruebo. p -> q significa: si estudio, entonces apruebo.',
        uses: 'Se usa en matematica, programación, circuitos y pensamiento critico.',
        exercises: ['Niega la proposición: hoy llueve.', 'Que significa p y q?', 'Crea una tabla de verdad para p o q.'],
        answers: ['Hoy no llueve.', 'Que p y q son verdaderas al mismo tiempo.', 'Es falsa solo cuando p y q son falsas.'],
        flashcards: [['Proposición', 'Enunciado verdadero o falso'], ['Negacion', 'Cambia el valor de verdad'], ['Implicacion', 'Si p entonces q']]
    },
    porcentajes: {
        aliases: ['porcentajes', 'porcentaje', 'tanto por ciento'],
        title: 'porcentajes',
        definition: 'Un porcentaje representa una parte de cada 100.',
        explanation: 'Sirve para comparar cantidades, descuentos, aumentos, notas y proporciones.',
        characteristics: ['Se expresa con %', 'Relaciona una parte con 100', 'Puede convertirse a decimal', 'Se usa en descuentos e incrementos'],
        concepts: ['Parte', 'Total', 'Porcentaje', 'Decimal', 'Proporcion'],
        formula: 'Porcentaje = (parte / total) x 100.',
        example: '20% de 50 es 10, porque 0.20 x 50 = 10.',
        uses: 'Descuentos, impuestos, estadisticas, notas y finanzas.',
        exercises: ['Calcula 15% de 200.', 'Que porcentaje es 25 de 100?', 'Convierte 8% a decimal.'],
        answers: ['30.', '25%.', '0.08.'],
        flashcards: [['Porcentaje', 'Parte de 100'], ['20%', '0.20'], ['Formula', '(parte/total)x100']]
    },
    calorimetria: {
        aliases: ['calorimetria'],
        title: 'calorimetria',
        definition: 'La calorimetria estudia la cantidad de calor que gana o pierde un cuerpo.',
        explanation: 'Relaciona calor, masa, calor especifico y cambio de temperatura.',
        characteristics: ['Mide transferencia de calor', 'Usa masa y temperatura', 'Depende del material', 'Se aplica en cambios termicos'],
        concepts: ['Calor', 'Masa', 'Calor especifico', 'Temperatura', 'Equilibrio termico'],
        formula: 'Q = m c DeltaT.',
        example: 'Si calientas agua, el calor necesario depende de la masa del agua y cuanto sube su temperatura.',
        uses: 'Laboratorio, cocina, física térmica e ingenieria.',
        exercises: ['Identifica m, c y DeltaT en Q=mcDeltaT.', 'Que pasa si aumenta la masa?', 'Que mide Q?'],
        answers: ['Masa, calor especifico y cambio de temperatura.', 'Se necesita mas calor.', 'Cantidad de calor.'],
        flashcards: [['Q', 'Calor'], ['c', 'Calor especifico'], ['DeltaT', 'Cambio de temperatura']]
    },
    'movimiento rectilineo': {
        aliases: ['movimiento rectilineo', 'mru'],
        title: 'movimiento rectilineo',
        definition: 'El movimiento rectilineo ocurre cuando un objeto se desplaza en linea recta.',
        explanation: 'Puede tener velocidad constante o aceleracion, dependiendo del tipo de movimiento.',
        characteristics: ['Trayectoria recta', 'Puede tener velocidad constante', 'Puede tener aceleracion', 'Relaciona distancia y tiempo'],
        concepts: ['Posicion', 'Distancia', 'Tiempo', 'Velocidad', 'Aceleracion'],
        formula: 'MRU: v = d/t. MRUA: vf = vi + at.',
        example: 'Un carro que avanza 100 m en linea recta durante 10 s tiene velocidad media de 10 m/s.',
        uses: 'Analizar autos, trenes, caidas idealizadas y desplazamientos simples.',
        exercises: ['Calcula v si d=100m y t=10s.', 'Que significa trayectoria recta?', 'Diferencia MRU y MRUA.'],
        answers: ['10 m/s.', 'Que se mueve en linea recta.', 'MRU velocidad constante; MRUA aceleracion.'],
        flashcards: [['MRU', 'Movimiento rectilineo uniforme'], ['Velocidad', 'Distancia / tiempo'], ['Aceleracion', 'Cambio de velocidad']]
    },
    energía: {
        aliases: ['energía'],
        title: 'energía',
        definition: 'La energía es la capacidad de realizar trabajo o producir cambios.',
        explanation: 'Puede aparecer como energía cinetica, potencial, térmica, electrica, quimica y mas.',
        characteristics: ['Se transforma', 'No se crea ni se destruye', 'Puede almacenarse', 'Puede transferirse'],
        concepts: ['Trabajo', 'Energía cinetica', 'Energía potencial', 'Transformacion', 'Conservacion'],
        formula: 'Energía cinetica: Ec = 1/2 mv^2. Energía potencial: Ep = mgh.',
        example: 'Una pelota en altura tiene energía potencial; al caer, se transforma en energía cinetica.',
        uses: 'Fisica, electricidad, maquinas, movimiento y vida diaria.',
        exercises: ['Da un ejemplo de energía cinetica.', 'Que energía tiene un objeto elevado?', 'Que dice la conservacion de energía?'],
        answers: ['Un carro en movimiento.', 'Energía potencial.', 'La energía se transforma, no desaparece.'],
        flashcards: [['Energía', 'Capacidad de producir cambios'], ['Cinetica', 'Energía por movimiento'], ['Potencial', 'Energía por posición']]
    },
    fuerza: {
        aliases: ['fuerza', 'newton', 'ley de newton'],
        title: 'fuerza',
        definition: 'La fuerza es una interaccion capaz de cambiar el movimiento o la forma de un cuerpo.',
        explanation: 'Puede empujar, jalar, acelerar, frenar o deformar un objeto.',
        characteristics: ['Tiene magnitud', 'Tiene direccion', 'Se mide en newtons', 'Puede cambiar la velocidad'],
        concepts: ['Masa', 'Aceleracion', 'Newton', 'Peso', 'Friccion'],
        formula: 'F = m a.',
        example: 'Si empujas una caja, aplicas una fuerza que puede moverla si supera la friccion.',
        uses: 'Movimiento, maquinas, deportes, transporte y estructuras.',
        exercises: ['Calcula F si m=5kg y a=2m/s2.', 'Que unidad mide la fuerza?', 'Da un ejemplo de fuerza.'],
        answers: ['10 N.', 'Newton.', 'Empujar una puerta.'],
        flashcards: [['Fuerza', 'Interaccion que cambia movimiento'], ['Formula', 'F=ma'], ['Unidad', 'Newton']]
    },
    'base de datos': {
        aliases: ['base de datos', 'bases de datos', 'database'],
        title: 'base de datos',
        definition: 'Una base de datos es un sistema organizado para almacenar, consultar y administrar información.',
        explanation: 'Permite guardar usuarios, tareas, calificaciones, recursos y otros datos de forma estructurada.',
        characteristics: ['Organiza datos', 'Usa tablas o colecciones', 'Permite consultas', 'Puede relacionar información'],
        concepts: ['Tabla', 'Registro', 'Campo', 'Clave primaria', 'Consulta', 'Relacion'],
        formula: 'Ejemplo SQL: SELECT * FROM usuarios;',
        example: 'AC Edunity podria tener tablas de usuarios, materias, tareas, notas y recursos.',
        uses: 'Aplicaciones web, bancos, tiendas, escuelas y plataformas educativas.',
        exercises: ['Nombra tres tablas para AC Edunity.', 'Que es un registro?', 'Para que sirve una clave primaria?'],
        answers: ['Usuarios, materias y tareas.', 'Una fila de datos.', 'Para identificar un registro.'],
        flashcards: [['Tabla', 'Conjunto de datos'], ['Registro', 'Fila'], ['Campo', 'Columna']]
    },
    html: {
        aliases: ['html'],
        title: 'HTML',
        definition: 'HTML es el lenguaje de marcado que estructura el contenido de una pagina web.',
        explanation: 'Define titulos, parrafos, botones, formularios, imagenes, enlaces y secciones.',
        characteristics: ['Usa etiquetas', 'Estructura contenido', 'No es lenguaje de programación', 'Trabaja junto a CSS y JavaScript'],
        concepts: ['Etiqueta', 'Atributo', 'Elemento', 'Formulario', 'Enlace'],
        formula: '<h1>Título</h1>',
        example: '<button>Enviar</button> crea un boton.',
        uses: 'Crear la estructura de sitios y aplicaciones web.',
        exercises: ['Qué etiqueta crea un título principal?', 'Para que sirve <a>?', 'Crea un parrafo HTML.'],
        answers: ['<h1>.', 'Para enlaces.', '<p>Texto</p>.'],
        flashcards: [['HTML', 'Estructura web'], ['Etiqueta', 'Marca contenido'], ['Atributo', 'Agrega información']]
    },
    css: {
        aliases: ['css'],
        title: 'CSS',
        definition: 'CSS es el lenguaje que da estilo visual a una pagina web.',
        explanation: 'Controla colores, fuentes, tamanos, bordes, sombras, layouts y responsive.',
        characteristics: ['Estiliza HTML', 'Usa selectores', 'Permite responsive', 'Controla animaciones'],
        concepts: ['Selector', 'Propiedad', 'Valor', 'Clase', 'Flexbox', 'Grid'],
        formula: '.card { color: blue; }',
        example: 'button { background: purple; } cambia el fondo de los botones.',
        uses: 'Diseno visual, interfaces, adaptacion movil y animaciones.',
        exercises: ['Que propiedad cambia color de texto?', 'Para que sirve display flex?', 'Crea una clase .box.'],
        answers: ['color.', 'Para alinear elementos.', '.box { padding: 10px; }.'],
        flashcards: [['CSS', 'Estilos web'], ['Selector', 'Elige elementos'], ['Grid', 'Layout en filas y columnas']]
    },
    javascript: {
        aliases: ['javascript', 'js'],
        title: 'JavaScript',
        definition: 'JavaScript es un lenguaje de programación que permite agregar interactividad a paginas web.',
        explanation: 'Sirve para responder clics, guardar datos locales, cambiar contenido, validar formularios y crear logica.',
        characteristics: ['Es dinamico', 'Manipula el DOM', 'Responde eventos', 'Puede guardar datos en localStorage'],
        concepts: ['Variable', 'Funcion', 'Evento', 'DOM', 'Array', 'Objeto'],
        formula: 'function saludar() { console.log("Hola"); }',
        example: 'Un boton puede ejecutar JavaScript cuando el usuario hace clic.',
        uses: 'Apps web, juegos, formularios, dashboards y asistentes simulados.',
        exercises: ['Que es una variable?', 'Para que sirve addEventListener?', 'Crea una funcion simple.'],
        answers: ['Un espacio para guardar datos.', 'Para escuchar eventos.', 'function hola() { return "hola"; }.'],
        flashcards: [['JS', 'Interactividad web'], ['DOM', 'Documento HTML manipulable'], ['Evento', 'Accion del usuario']]
    },
    redes: {
        aliases: ['redes', 'redes informaticas', 'internet'],
        title: 'redes informaticas',
        definition: 'Una red informatica conecta dispositivos para compartir información y recursos.',
        explanation: 'Permite comunicacion entre computadoras, servidores, celulares e internet.',
        characteristics: ['Conecta dispositivos', 'Usa protocolos', 'Puede ser local o global', 'Comparte datos'],
        concepts: ['IP', 'Router', 'Servidor', 'Cliente', 'Protocolo', 'LAN', 'WAN'],
        formula: 'Ejemplo de IP: 192.168.1.1.',
        example: 'Cuando entras a una pagina, tu equipo se comunica con un servidor mediante internet.',
        uses: 'Internet, escuelas, empresas, videojuegos, correos y plataformas web.',
        exercises: ['Que es una IP?', 'Diferencia LAN y WAN.', 'Para que sirve un router?'],
        answers: ['Direccion de un dispositivo.', 'LAN local, WAN amplia.', 'Conecta y dirige trafico.'],
        flashcards: [['Red', 'Dispositivos conectados'], ['Router', 'Dirige datos'], ['IP', 'Direccion de red']]
    }
};

function findKnowledgeTopic(text) {
    const normalizedText = normalizeTutorText(text);
    return Object.keys(knowledgeBase).find(key => {
        const topic = knowledgeBase[key];
        return topic.aliases.some(alias => normalizedText.includes(normalizeTutorText(alias)));
    }) || '';
}

function getTopicProfile(topic) {
    const key = normalizeTutorText(topic);
    const knownKey = findKnowledgeTopic(key) || key;

    return knowledgeBase[knownKey] || {
        title: topic,
        unknown: true
    };
}

function getTutorResponse(userMessage) {
    const response = buildTutorSimulatedReply(userMessage);
    return finalizeTutorResponse(response);
}

function detectIntent(message) {
    return detectTutorIntent(message);
}

function findTutorSubtopic(message, profile) {
    if (!profile?.subtopics) return '';
    const text = normalizeTutorText(message);
    return Object.keys(profile.subtopics).find(subtopic => text.includes(normalizeTutorText(subtopic))) || '';
}

function shouldUseLastSubtopic(intent, message) {
    if (!lastSubtopic) return false;
    const text = normalizeTutorText(message);
    if (findKnowledgeTopic(text)) return false;
    if (/concepto|conceptos|ideas clave|puntos clave/.test(text)) return false;
    return ['example', 'practice', 'exercises', 'flashcards', 'review', 'definition', 'explain', 'steps', 'formula', 'formulas'].includes(intent);
}

function buildSubtopicReply(profile, subtopic, intent) {
    const data = profile.subtopics?.[subtopic];
    if (!data) return '';
    rememberTutorSubtopic(subtopic);

    if (intent === 'example') {
        return `Ejemplo de ${subtopic} en ${profile.title}:\n\n${data.example}\n\nExplicacion:\n${data.explanation}`;
    }
    if (intent === 'practice' || intent === 'exercises') {
        tutorState.pendingQuestion = {
            topic: subtopic,
            question: data.question,
            expected: data.definition,
            keywords: [subtopic].concat(data.definition.split(' ').slice(0, 5)).map(normalizeTutorText)
        };
        saveTutorPendingQuestion();
        return `Vamos a practicar ${subtopic}.\n\nPregunta:\n${data.question}\n\nResponde con tus palabras y te dire si esta bien.`;
    }
    if (intent === 'flashcards') {
        return `Flashcards de ${subtopic}:\n\nTarjeta 1\nPregunta: Qué es ${subtopic}?\nRespuesta: ${data.definition}\n\nTarjeta 2\nPregunta: Dame un ejemplo.\nRespuesta: ${data.example}\n\nTarjeta 3\nPregunta: Qué debo recordar?\nRespuesta: ${data.explanation}`;
    }
    if (intent === 'review' || intent === 'summary') {
        return `Resumen de ${subtopic}:\n\n${data.definition}\n\n${data.explanation}\n\nEjemplo:\n${data.example}`;
    }

    return `${subtopic} en ${profile.title}:\n\nDefinicion:\n${data.definition}\n\nExplicación sencilla:\n${data.explanation}\n\nEjemplo:\n${data.example}\n\nPregunta de practica:\n${data.question}`;
}

function fallbackInteligente(topic, intent = 'explain') {
    const cleanTopic = cleanFallbackTopic(topic);
    rememberTutorTopic(cleanTopic);

    if (intent === 'practice' || intent === 'exercises') {
        return `Practica sobre ${cleanTopic}:\n\n1. Explica con tus palabras que significa ${cleanTopic}.\n2. Menciona una situacion donde se use ${cleanTopic}.\n3. Identifica una ventaja o utilidad de ${cleanTopic}.\n4. Crea un ejemplo corto relacionado con ${cleanTopic}.\n5. Escribe una duda que todavía tengas sobre ${cleanTopic}.\n\nResponde la pregunta 1 y te ayudo a revisar tu respuesta.`;
    }

    if (intent === 'flashcards') {
        return `Flashcards sobre ${cleanTopic}:\n\nTarjeta 1\nPregunta: Qué es ${cleanTopic}?\nRespuesta: Es un concepto que representa una idea, proceso o medida importante dentro de su materia y permite analizar una situacion concreta.\n\nTarjeta 2\nPregunta: Para que sirve ${cleanTopic}?\nRespuesta: Sirve para interpretar datos, tomar decisiones, resolver actividades o explicar un fenomeno segun el contexto.\n\nTarjeta 3\nPregunta: Cómo se estudia ${cleanTopic}?\nRespuesta: Primero se entiende la definicion, luego se revisa un ejemplo y finalmente se practica con ejercicios o preguntas.`;
    }

    if (intent === 'review') {
        return `Resumen de ${cleanTopic}:\n\n${cleanTopic} es un tema que se entiende mejor observando que representa, como se aplica y que decisiones permite tomar. La idea principal es reconocer sus elementos, relacionarlos con un ejemplo y practicar con preguntas cortas.\n\nPuntos clave:\n1. Identifica su definicion.\n2. Reconoce sus partes o variables.\n3. Mira como se aplica en una situacion real.\n4. Practica explicandolo con tus propias palabras.`;
    }

    if (intent === 'example') {
        return `Ejemplo de ${cleanTopic}:\n\nImagina que estas analizando ${cleanTopic} en una actividad de clase. Primero identificas el dato principal, luego revisas que significa y finalmente lo usas para tomar una decision o resolver una pregunta.\n\nEjemplo aplicado:\nSi el tema se relaciona con emprendimiento, puede ayudarte a comparar costos, beneficios, riesgos o resultados. Si se relaciona con ciencias, puede ayudarte a explicar una causa y una consecuencia. Si se relaciona con matematica, puede ayudarte a calcular o interpretar un valor.`;
    }

    return `${cleanTopic}:\n\nDefinición:\n${buildProbableDefinition(cleanTopic)}\n\nExplicación sencilla:\nPiensa en ${cleanTopic} como una idea que ayuda a entender, medir o explicar una situación. Para estudiarlo bien, conviene separar qué significa, dónde aparece y cómo se usa en un caso real.\n\nEjemplo:\nSi hablamos de ${cleanTopic} en una actividad académica, puedes tomar una situación concreta, identificar los datos importantes y explicar qué resultado o decisión se obtiene a partir de ese concepto.\n\nPara qué sirve:\nSirve para comprender mejor el tema, resolver tareas, preparar exposiciones, responder preguntas de examen y conectar la teoría con situaciones prácticas.\n\nPreguntas de práctica:\n1. ¿Qué significa ${cleanTopic} con tus propias palabras?\n2. ¿En qué situación real se puede usar ${cleanTopic}?\n3. ¿Qué dato o idea es más importante para entender ${cleanTopic}?\n4. ¿Cómo explicarías ${cleanTopic} a un compañero?\n5. ¿Qué ejemplo sencillo podrías crear sobre ${cleanTopic}?`;
}

function isFallbackFollowUpMessage(message) {
    const text = normalizeTutorText(message);
    return /^(dame|hazme|quiero|necesito|ahora|puedes|muestrame|explica|explicame)?\s*(ejemplo|ejemplos|pregunta|preguntas|ejercicio|ejercicios|resumen|resumelo|flashcards|tarjetas|conceptos|practica|practicar)\b/.test(text)
        || /(del tema|este tema|lo anterior|eso|esto)/.test(text);
}

function cleanFallbackTopic(topic) {
    const clean = normalizeTutorText(topic)
        .replace(/ayudame|por favor|porfa|explicame|explica|dime|hazme|hacer|dame|quiero|necesito|puedes/g, ' ')
        .replace(/que es|que son|definicion|resumen|resumir|ejemplos|ejemplo|ejercicios|ejercicio|preguntas|pregunta|flashcards|cuestionario|conceptos|concepto|tema|del tema|debo aprender|pasos|paso a paso/g, ' ')
        .replace(/\b(el|la|los|las|un|una|unos|unas|de|del|sobre|acerca)\b/g, ' ')
        .replace(/[?.,;:!]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return clean || 'este tema';
}

function buildProbableDefinition(topic) {
    if (/tasa|interes|rendimiento|financiamiento|prestamo/.test(topic)) {
        return `La ${topic} es un porcentaje o medida que permite entender el costo, ganancia o rendimiento real de una operacion durante un periodo determinado.`;
    }
    if (/emprendimiento|negocio|empresa|ventas|mercado/.test(topic)) {
        return `${topic} se relaciona con la forma de organizar, evaluar o mejorar una idea de negocio para tomar mejores decisiones.`;
    }
    if (/física|calor|energía|movimiento|fuerza/.test(topic)) {
        return `${topic} es un concepto de física que ayuda a explicar como ocurre un fenomeno natural y que variables participan en el proceso.`;
    }
    if (/matematica|funcion|ecuacion|numero|porcentaje/.test(topic)) {
        return `${topic} es un concepto matematico que permite representar, calcular o comparar cantidades para resolver problemas.`;
    }
    if (/html|css|javascript|programación|base de datos|redes|software/.test(topic)) {
        return `${topic} es un concepto de informatica que sirve para crear, organizar o hacer funcionar sistemas digitales.`;
    }
    return `${topic} es un concepto que se estudia para comprender una idea principal, aplicarla en ejemplos y usarla para resolver preguntas o actividades.`;
}

function similarityScore(a, b) {
    const wordsA = new Set(normalizeTutorText(a).split(/\s+/).filter(word => word.length > 3));
    const wordsB = new Set(normalizeTutorText(b).split(/\s+/).filter(word => word.length > 3));
    if (!wordsA.size || !wordsB.size) return 0;
    let shared = 0;
    wordsA.forEach(word => {
        if (wordsB.has(word)) shared += 1;
    });
    return shared / Math.max(wordsA.size, wordsB.size);
}

function finalizeTutorResponse(response) {
    let finalResponse = response;
    if (lastTutorResponse && similarityScore(lastTutorResponse, finalResponse) > 0.82) {
        finalResponse = `${finalResponse}\n\nPara verlo de otra forma:\nPiensa en un ejemplo concreto y responde: que cambia, que se conserva y que formula o idea explica ese cambio?`;
    }
    lastTutorResponse = finalResponse;
    setTutorStorageValue('acStudyLastTutorResponse', finalResponse);
    return finalResponse;
}

function buildTutorSimulatedReply(message) {
    const intent = detectTutorIntent(message);
    lastIntent = intent;
    const topic = extractTutorTopic(message, intent);

    if (intent === 'answer-check') {
        return checkTutorPracticeAnswer(message);
    }

    const activeTopic = topic || tutorState.topic || lastTopic || '';
    if (!activeTopic) {
        return fallbackInteligente(message, intent);
    }

    if (activeTopic) rememberTutorTopic(activeTopic);
    const profile = getTopicProfile(activeTopic || 'tu tema');
    const pdfIntro = '';
    const directSubtopic = findTutorSubtopic(message, profile);
    const activeSubtopic = directSubtopic || (shouldUseLastSubtopic(intent, message) ? lastSubtopic : '');

    if (profile.unknown) {
        const fallbackSource = isFallbackFollowUpMessage(message) ? activeTopic : message;
        return fallbackInteligente(fallbackSource || activeTopic, intent);
    }

    if (activeSubtopic && profile.subtopics?.[activeSubtopic]) {
        return buildSubtopicReply(profile, activeSubtopic, intent);
    }

    if (intent === 'concepts') {
        return `${pdfIntro}estos son los conceptos principales de ${profile.title}:\n\n${profile.concepts.map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\nExplicacion central:\n${profile.definition}`;
    }
    if (intent === 'definition') {
        return `${pdfIntro}${profile.title}:\n\nDefinicion:\n${profile.definition}\n\nExplicacion clara:\n${profile.explanation}\n\nEjemplo:\n${profile.example}`;
    }
    if (intent === 'review') {
        return `${pdfIntro}resumen de ${profile.title}:\n\n${profile.definition}\n\n${profile.explanation}\n\nIdeas clave:\n${profile.concepts.slice(0, 5).map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\nEjemplo:\n${profile.example}`;
    }
    if (intent === 'example') {
        return `${pdfIntro}ejemplo de ${profile.title}:\n\n${profile.example}\n\nUso en la vida cotidiana:\n${profile.uses}`;
    }
    if (intent === 'formula' || intent === 'formulas') {
        return `${pdfIntro}formula o regla de ${profile.title}:\n\n${profile.formula}\n\nCómo interpretarla:\n${profile.explanation}\n\nEjemplo:\n${profile.example}`;
    }
    if (intent === 'steps') {
        return `Pasos para trabajar ${profile.title}:\n\n1. Lee la definicion: ${profile.definition}\n2. Identifica los conceptos clave: ${profile.concepts.slice(0, 4).join(', ')}.\n3. Revisa la regla o formula: ${profile.formula}\n4. Mira un ejemplo: ${profile.example}\n5. Practica con un ejercicio parecido.`;
    }
    if (intent === 'exercises') {
        const wantsAnswers = /respuesta|respuestas|comprobar|solucion|soluciones/.test(normalizeTutorText(message));
        return `Ejercicios de ${profile.title}:\n\n${profile.exercises.map((item, index) => `${index + 1}. ${item}`).join('\n')}${wantsAnswers ? `\n\nRespuestas para comprobar:\n${profile.answers.map((item, index) => `${index + 1}. ${item}`).join('\n')}` : '\n\nIntenta resolverlos primero. Si quieres, luego escribe "dame las respuestas" y las revisamos.'}`;
    }
    if (intent === 'flashcards') {
        const cards = profile.flashcards || [
            [`Que es ${profile.title}?`, profile.definition],
            ['Cuáles son conceptos clave?', profile.concepts.slice(0, 4).join(', ')],
            ['Donde se usa?', profile.uses]
        ];
        return `Flashcards de ${profile.title}:\n\n${cards.map((card, index) => `Tarjeta ${index + 1}\nPregunta: ${card[0]}\nRespuesta: ${card[1]}`).join('\n\n')}`;
    }
    if (intent === 'exam') {
        return `Cuestionario para examen sobre ${profile.title}:\n\n1. Define ${profile.title}.\n2. Menciona tres conceptos clave.\n3. Explica un ejemplo.\n4. Para que sirve este tema?\n5. Resuelve o analiza: ${profile.exercises[0]}\n\nCuando respondas, puedo revisar tus respuestas una por una.`;
    }
    if (intent === 'practice') {
        const questions = profile.exercises.slice(0, 5);
        const question = questions[0] || `Explica ${profile.title} con tus palabras.`;
        tutorState.pendingQuestion = {
            topic: profile.title,
            question,
            expected: profile.answers[0] || profile.definition,
            keywords: profile.concepts.concat(profile.title.split(' ')).map(normalizeTutorText)
        };
        saveTutorPendingQuestion();
        return `Vamos a practicar ${profile.title}.\n\nPreguntas:\n${questions.map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\nResponde la pregunta 1 con tus palabras y te dire si esta bien. No te muestro respuestas todavía para qué puedas practicar.`;
    }

    return `${pdfIntro}te explico ${profile.title}:\n\nDefinicion:\n${profile.definition}\n\nExplicacion:\n${profile.explanation}\n\nCaracteristicas:\n${profile.characteristics.map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\nFormula o regla:\n${profile.formula}\n\nEjemplo:\n${profile.example}\n\nPara que sirve:\n${profile.uses}\n\nPuedes pedirme: ejemplos, ejercicios, resumen, flashcards o preguntas para practicar.`;
}

function checkTutorPracticeAnswer(answer) {
    const pending = tutorState.pendingQuestion;
    if (!pending) return buildTutorSimulatedReply(answer);

    const normalizedAnswer = normalizeTutorText(answer);
    const hits = pending.keywords.filter(keyword => keyword && normalizedAnswer.includes(keyword)).length;
    const looksGood = hits > 0 || normalizedAnswer.length > 35;

    tutorState.pendingQuestion = null;
    saveTutorPendingQuestion();

    if (looksGood) {
        return `Vas bien. Tu respuesta se relaciona con ${pending.topic}.\n\nLo que esta correcto:\nMencionaste ideas conectadas con el tema o diste una explicacion con sentido.\n\nRespuesta esperada:\n${pending.expected}\n\nPara mejorar:\nAgrega una definicion breve y un ejemplo concreto.`;
    }

    return `Aun falta un poco. Tu respuesta no menciona claramente la idea principal de ${pending.topic}.\n\nRespuesta esperada:\n${pending.expected}\n\nIntenta responder otra vez usando una definicion y un ejemplo corto.`;
}

function getTutorWorkspaceContext() {
    const state = workspaceState || loadWorkspace();
    return {
        subjects: Array.isArray(state.subjects) ? state.subjects : [],
        tasks: Array.isArray(state.tasks) ? state.tasks : [],
        resources: Array.isArray(state.resources) ? state.resources : []
    };
}

function getTutorConversationContext() {
    const history = tutorState.history.slice(-12);
    if (history[history.length - 1]?.role === 'user') {
        history.pop();
    }

    return history
        .filter(item => item?.content)
        .map(item => ({
            role: item.role === 'assistant' ? 'assistant' : 'user',
            content: String(item.content || '').slice(0, 4000)
        }));
}

function getTutorAIHistoryPayload() {
    try {
        const history = getTutorConversationContext();
        if (!Array.isArray(history)) return [];

        const ignoredResponses = [
            'No pude conectarme con la IA.',
            'No pude conectar con Tutor IA.'
        ];

        return history
            .filter(item => {
                if (!item || !['user', 'assistant'].includes(item.role)) return false;
                const content = String(item.content || '').trim();
                if (!content) return false;
                return !ignoredResponses.some(message => content.startsWith(message));
            })
            .map(item => ({
                role: item.role,
                content: String(item.content).trim().slice(0, 4000)
            }))
            .slice(-12);
    } catch (error) {
        console.warn('[TUTOR IA HISTORY] No se pudo preparar el historial:', error?.message || error);
        return [];
    }
}

async function requestTutorAI(userMessage) {
    try {
        const sb = getSupabaseClient();
        const { data: sessionData } = await sb.auth.getSession();

        if (!sessionData?.session) {
            return {
                ok: false,
                answer: "Debes iniciar sesión para usar Tutor IA."
            };
        }

        const tutorWorkspace = typeof loadWorkspace === 'function' ? loadWorkspace() : (workspaceState || {});
        const { data, error } = await sb.functions.invoke("tutor-ai", {
            body: {
                message: userMessage,
                history: getTutorAIHistoryPayload(),
                context: {
                    subjects: tutorWorkspace?.subjects || [],
                    tasks: tutorWorkspace?.tasks || [],
                    resources: tutorWorkspace?.resources || []
                }
            }
        });

        if (error) throw error;
        if (!data?.ok) {
            const remoteError = new Error(data?.error || "Error al conectar con Tutor IA.");
            remoteError.details = data?.details || data;
            throw remoteError;
        }

        return {
            ok: true,
            answer: data.answer || "No se obtuvo respuesta."
        };

    } catch (error) {
        const response = error?.context;
        let responseBody = null;

        if (response && typeof response.clone === 'function') {
            try {
                responseBody = await response.clone().json();
            } catch (_) {
                try {
                    responseBody = await response.clone().text();
                } catch (_) {
                    responseBody = null;
                }
            }
        }

        const requestStatus = Number(response?.status || error?.status || 0) || null;
        const upstreamStatus = Number(responseBody?.details?.upstream_status || 0) || null;

        console.error("[TUTOR IA]", JSON.stringify({
            status: requestStatus,
            message: error?.message || "Error al conectar con Tutor IA.",
            details: responseBody?.details || responseBody?.error || error?.details || responseBody || null
        }));

        if (requestStatus === 401 || requestStatus === 403) {
            return {
                ok: false,
                answer: "Tu sesión expiró. Inicia sesión nuevamente."
            };
        }

        if (requestStatus === 429 || upstreamStatus === 429) {
            return {
                ok: false,
                answer: "El Tutor IA está recibiendo muchas solicitudes. Inténtalo nuevamente en unos segundos."
            };
        }

        return {
            ok: false,
            answer: "No pude conectarme con la IA. Inténtalo nuevamente."
        };
    }
}

function stringifyTutorAIError(error) {
    if (!error) return '';
    if (typeof error === 'string') return error;

    const parts = [
        error.message,
        error.error,
        error.code,
        error.status,
        error.details,
        error.hint
    ].filter(Boolean);

    try {
        parts.push(JSON.stringify(error));
    } catch (_) {
        parts.push(String(error));
    }

    return parts.join(' ');
}

function isTutorBillingError(error) {
    return false;
}

function getTutorAIErrorAnswer(error, userMessage) {
    if (isTutorBillingError(error)) {
        console.warn("[TUTOR IA FALLBACK]", error);
        return `Estoy listo para ayudarte. Aquí tienes una explicación sencilla:\n\n${generateTutorDemoAnswer(userMessage)}`;
    }

    return "No pude conectar con Tutor IA. Intenta nuevamente.";
}

function generateTutorDemoAnswer(message) {
    const text = normalizeTutorText(message);
    const context = updateTutorDemoContext(message);
    const currentTopic = normalizeTutorText(context.topic || tutorState.lastTopic || tutorState.topic);
    const wantsDailyUse = /(situaciones|vida cotidiana|usar|utilizar|aplicar|sirve|para qué|como se usa|cuando se usa)/.test(text) || (context.isFollowUp && /(uso|usar|utilizar|aplicar|situacion|ejemplo)/.test(text));
    const wantsExercises = /(ejercicios|practicar|practica|problemas|resolver)/.test(text) || context.intent === 'exercises' || context.intent === 'practice';
    const wantsFlashcards = /(flashcards|tarjetas)/.test(text) || context.intent === 'flashcards';
    const wantsExam = /(examen|cuestionario|evaluacion)/.test(text) || context.intent === 'exam';
    const wantsReview = /(resumen|resume|resumir|repasar|repaso)/.test(text) || context.intent === 'review';

    if (wantsFlashcards) {
        return buildTutorFlashcards(context.topic || tutorState.lastTopic || tutorState.topic || 'tu tema');
    }

    if (wantsExam) {
        return buildTutorExam(context.topic || tutorState.lastTopic || tutorState.topic || 'tu tema');
    }

    if (currentTopic === 'física térmica') {
        if (wantsDailyUse) {
            return "La física térmica se usa en muchas situaciones diarias. Por ejemplo, cuando hierves agua, cuando una cuchara metalica se calienta dentro de una sopa, cuando el hielo se derrite o cuando usas un termo para conservar una bebida caliente. En todos esos casos aparecen conceptos como calor, temperatura, transferencia de energía y equilibrio térmico.";
        }
        if (wantsExercises) {
            return "Aqui tienes ejercicios sencillos sobre física térmica:\n\n1. Explica que diferencia hay entre calor y temperatura.\n2. Menciona 3 ejemplos de transferencia de calor en casa.\n3. Por qué el hielo se derrite cuando lo dejamos fuera del congelador?\n4. Qué pasa con la temperatura del agua cuando recibe calor?\n5. Explica que es el equilibrio térmico con un ejemplo.";
        }
        return "La física térmica estudia el calor, la temperatura y cómo la energía se transfiere entre los cuerpos. Por ejemplo, cuando calientas agua, aumenta su temperatura porque recibe energía. También incluye temas como calor específico, equilibrio térmico y cambios de estado.";
    }

    if (currentTopic === 'multiplicaciones') {
        if (wantsExercises || context.isFollowUp) {
            return "Claro, aquí tienes ejercicios de multiplicaciones:\n\n1. 12 x 4 = ____\n2. 25 x 3 = ____\n3. 18 x 5 = ____\n4. 36 x 2 = ____\n5. 14 x 6 = ____\n\nConsejo: multiplica primero las unidades y luego las decenas.";
        }
        return "La multiplicacion es una suma repetida. Por ejemplo, 4 x 3 significa sumar 4 tres veces: 4 + 4 + 4 = 12.";
    }

    if (currentTopic === 'funciones inversas') {
        if (wantsExercises || context.isFollowUp) {
            return "Practiquemos funciones inversas:\n\n1. Si f(x) = x + 3, halla f^-1(x).\n2. Si f(x) = 2x, halla f^-1(x).\n3. Si f(x) = x - 5, halla f^-1(x).\n\nRecuerda: cambia f(x) por y, intercambia x con y y despeja y.";
        }
        return "Una funcion inversa deshace lo que hace la funcion original. Si una funcion convierte x en y, la inversa convierte y nuevamente en x.";
    }

    if (currentTopic === 'matrices') {
        if (wantsExercises) {
            return "Ejercicios de matrices:\n\n1. Escribe una matriz de 2 filas y 3 columnas.\n2. Suma dos matrices 2x2 con valores sencillos.\n3. Identifica la posición del elemento a23.\n4. Explica para qué sirve una matriz en organización de datos.\n5. Crea una matriz con notas de 3 estudiantes.";
        }
        return "Una matriz es una tabla de numeros organizada en filas y columnas. Sirve para ordenar datos, resolver sistemas de ecuaciones y representar información de forma compacta.";
    }

    if (currentTopic === 'sql y bases de datos') {
        if (wantsExercises) {
            return "Practica de SQL y bases de datos:\n\n1. Qué es una tabla?\n2. Para que sirve una clave primaria?\n3. Escribe una consulta SELECT sencilla.\n4. Explica la diferencia entre fila y columna.\n5. Qué dato guardarias en una tabla de estudiantes?";
        }
        return "SQL es un lenguaje para consultar y administrar bases de datos. Una base de datos organiza información en tablas, filas y columnas para guardar, buscar y relacionar datos.";
    }

    if (wantsReview) {
        return "Puedo ayudarte a resumir textos. Para un buen resumen, identifica la idea principal, elimina detalles repetidos y escribe las ideas importantes con tus propias palabras.";
    }

    if (wantsExercises || /(preguntas|pregunta)/.test(text)) {
        return "Puedo ayudarte a crear preguntas de estudio. Ejemplo: 1) ¿Cuál es la idea principal del tema? 2) ¿Qué conceptos son más importantes? 3) ¿Cómo se aplica este tema en un ejemplo?";
    }

    return "Puedo ayudarte como tutor académico con explicaciones, resúmenes, preguntas y organización de estudio. Dime el tema que quieres aprender y te doy una explicación sencilla, ejemplos o preguntas para practicar.";
}

// Version final del fallback local: mantiene tema, intencion y evita repetir respuestas.
function getTutorAIErrorAnswer(error, userMessage) {
    if (isTutorBillingError(error)) {
        console.warn("[TUTOR IA FALLBACK]", error);
        return `Estoy listo para ayudarte. Aqui tienes una explicacion sencilla:\n\n${generateTutorDemoAnswer(userMessage)}`;
    }

    return "No pude conectar con Tutor IA. Intenta nuevamente.";
}

function generateTutorDemoAnswer(message) {
    const topicFromMessage = detectTutorTopic(message);
    const followUp = isTutorFollowUp(message);
    const intent = normalizeTutorDemoIntent(detectTutorIntent(message), message);
    const topic = normalizeTutorTopic(topicFromMessage || (followUp ? tutorState.lastTopic : '') || tutorState.lastTopic || tutorState.topic || 'tu tema');

    if (topic && topic !== 'tu tema') {
        rememberTutorTopic(topic);
    }

    tutorState.lastIntent = intent;
    tutorState.lastUserMessage = String(message || '').trim();
    tutorState.turnCount += 1;
    lastIntent = intent;

    let answer = buildTutorAnswerByIntent(topic || 'tu tema', intent, message);

    if (tutorState.lastAnswer && similarityScore(tutorState.lastAnswer, answer) > 0.82) {
        answer = buildAlternativeTutorAnswer(topic || 'tu tema', intent, message);
    }

    tutorState.lastAnswer = answer;
    lastTutorResponse = answer;
    setTutorStorageValue('acStudyLastTutorResponse', answer);
    return answer;
}

function normalizeTutorDemoIntent(intent, message) {
    const text = normalizeTutorText(message);

    if (/flashcard|tarjeta|tarjetas/.test(text) || intent === 'flashcards') return 'flashcards';
    if (/cuestionario|examen|evaluacion|prueba/.test(text) || intent === 'exam') return 'quiz';
    if (/pregunta|preguntas/.test(text) || intent === 'practice') return 'practice';
    if (/ejercicio|ejercicios|resolver|problema|problemas|practicar|practica/.test(text) || intent === 'exercises') return 'practice';
    if (/resumen|resume|resumir|repasar|repaso/.test(text) || intent === 'review') return 'summary';
    if (/ejemplo|ejemplos/.test(text) || intent === 'example') return 'examples';
    if (/vida cotidiana|utilizar|usar|aplicar|sirve|uso|para qué|cuando se usa|como se usa|situaciones|casos/.test(text)) return 'uses';
    if (/formula|formulas|ecuacion|regla/.test(text) || intent === 'formula') return 'formula';
    if (/paso|pasos|procedimiento|como se resuelve/.test(text) || intent === 'steps') return 'clarify';
    if (/concepto|conceptos|ideas clave|puntos clave|debo aprender/.test(text) || intent === 'concepts') return 'summary';
    if (/que es|que son|definicion|define|explicame|explica|no entiendo|ayuda/.test(text) || intent === 'definition' || intent === 'explain') return 'explain';
    return 'general';
}

function buildTutorAnswerByIntent(topic, intent, message) {
    const knownAnswer = getKnownTopicAnswer(topic, intent, message);
    if (knownAnswer) return knownAnswer;

    if (intent === 'practice' || intent === 'quiz') {
        return `Practiquemos ${topic} sin mostrar respuestas todavía:\n\n1. Explica que significa ${topic} con tus palabras.\n2. Menciona dos ideas importantes del tema.\n3. Escribe un ejemplo donde se pueda aplicar.\n4. Qué duda te queda sobre ${topic}?\n5. Cómo lo explicarias en una exposición corta?\n\nResponde la pregunta 1 y te ayudo a revisarla.`;
    }

    if (intent === 'flashcards') {
        return `Flashcards de ${topic}:\n\nTarjeta 1\nPregunta: Qué es ${topic}?\nRespuesta: Es la idea principal que debes comprender para explicar el tema.\n\nTarjeta 2\nPregunta: Para que sirve ${topic}?\nRespuesta: Sirve para resolver actividades, interpretar situaciones y conectar teoria con ejemplos.\n\nTarjeta 3\nPregunta: Cómo se practica ${topic}?\nRespuesta: Con una definicion propia, un ejemplo y una pregunta de comprobacion.`;
    }

    if (intent === 'summary') {
        return `Resumen de ${topic}:\n\n${buildProbableDefinition(topic)}\n\nIdeas clave:\n1. Identifica que significa.\n2. Reconoce sus partes o variables.\n3. Mira un ejemplo concreto.\n4. Practica explicandolo con tus palabras.\n\nEn una frase: ${topic} se entiende mejor cuando lo conectas con una situacion real.`;
    }

    if (intent === 'examples' || intent === 'uses') {
        return `${topic} en situaciones reales:\n\n${buildProbableDefinition(topic)}\n\nEjemplo sencillo:\nImagina que debes resolver una actividad de clase relacionada con ${topic}. Primero identificas el dato principal, luego revisas qué significa y finalmente explicas cómo se aplica para obtener una respuesta.\n\nPara qué sirve:\nSirve para entender mejor el contenido, resolver tareas, preparar exámenes y explicar el tema con ejemplos propios.`;
    }

    if (intent === 'formula') {
        return `${topic} puede tener reglas, pasos o formulas segun la materia.\n\nCómo estudiarlo:\n1. Identifica que representa cada dato.\n2. Escribe la regla o formula que dio el profesor.\n3. Reemplaza valores con orden.\n4. Comprueba si el resultado tiene sentido.\n\nSi me escribes la formula exacta, te ayudo a aplicarla paso a paso.`;
    }

    return `${topic}:\n\n${buildProbableDefinition(topic)}\n\nExplicación sencilla:\nPara entender ${topic}, empieza por identificar que representa, donde aparece y como se usa. Luego conecta la definicion con un ejemplo concreto para qué no se quede solo como teoria.\n\nEjemplo:\nSi el tema aparece en una tarea, busca los datos principales, explica que significan y relaciona cada parte con la pregunta que debes responder.\n\nPuedes pedirme ejemplos, ejercicios, resumen o flashcards sobre ${topic}.`;
}

function getKnownTopicAnswer(topic, intent, message) {
    const profile = getTopicProfile(topic);
    if (!profile || profile.unknown) {
        return '';
    }

    const title = profile.title || topic;
    const intro = '';
    const exercises = Array.isArray(profile.exercises) && profile.exercises.length
        ? profile.exercises
        : [`Explica ${title} con tus palabras.`, `Da un ejemplo sencillo de ${title}.`, `Para que sirve ${title}?`];
    const concepts = Array.isArray(profile.concepts) && profile.concepts.length
        ? profile.concepts
        : ['definicion', 'uso', 'ejemplo', 'practica'];
    const characteristics = Array.isArray(profile.characteristics) && profile.characteristics.length
        ? profile.characteristics
        : ['Tiene una idea principal', 'Se puede explicar con ejemplos', 'Se aplica en actividades de clase'];

    if (intent === 'practice') {
        return `${intro}Preguntas para practicar ${title}:\n\n${exercises.slice(0, 5).map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\nResponde la pregunta 1 y te doy retroalimentacion. No te muestro respuestas todavía para qué puedas practicar.`;
    }

    if (intent === 'quiz') {
        return `${intro}Cuestionario de ${title}:\n\n1. Define ${title} con tus palabras.\n2. Menciona tres conceptos importantes.\n3. Explica un ejemplo sencillo.\n4. Para que sirve este tema?\n5. Resuelve o analiza: ${exercises[0] || `un caso relacionado con ${title}`}.\n\nCuando termines, escribe tus respuestas y las revisamos.`;
    }

    if (intent === 'flashcards') {
        const cards = profile.flashcards || [
            [`Que es ${title}?`, profile.definition],
            ['Cuáles son ideas clave?', concepts.slice(0, 4).join(', ')],
            ['Donde se usa?', profile.uses]
        ];
        return `${intro}Flashcards de ${title}:\n\n${cards.map((card, index) => `Tarjeta ${index + 1}\nPregunta: ${card[0]}\nRespuesta: ${card[1]}`).join('\n\n')}`;
    }

    if (intent === 'summary') {
        return `${intro}Resumen de ${title}:\n\n${profile.definition}\n\nIdeas principales:\n${concepts.slice(0, 5).map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\nEjemplo:\n${profile.example}`;
    }

    if (intent === 'examples') {
        return `${intro}Ejemplos de ${title}:\n\n${profile.example}\n\nOtro modo de verlo:\n${profile.uses}`;
    }

    if (intent === 'uses') {
        return `${intro}${title} se usa para:\n\n${profile.uses}\n\nEjemplo sencillo:\n${profile.example}`;
    }

    if (intent === 'formula') {
        return `${intro}Formula o regla de ${title}:\n\n${profile.formula}\n\nCómo interpretarla:\n${profile.explanation}\n\nEjemplo:\n${profile.example}`;
    }

    if (intent === 'clarify') {
        return `${intro}Te lo explico paso a paso sobre ${title}:\n\n1. Idea central: ${profile.definition}\n2. Cómo funciona: ${profile.explanation}\n3. Qué debes recordar: ${concepts.slice(0, 4).join(', ')}.\n4. Ejemplo: ${profile.example}`;
    }

    return `${intro}${title}:\n\nDefinicion:\n${profile.definition}\n\nExplicacion clara:\n${profile.explanation}\n\nCaracteristicas:\n${characteristics.slice(0, 5).map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\nEjemplo:\n${profile.example}\n\nPuedes seguir preguntando: "dame ejemplos", "hazme preguntas" o "dame flashcards".`;
}

function buildAlternativeTutorAnswer(topic, intent, message) {
    const cleanTopic = topic || tutorState.lastTopic || 'tu tema';

    if (intent === 'practice' || intent === 'quiz') {
        return `Vamos con una practica diferente sobre ${cleanTopic}:\n\n1. Escribe una definicion corta de ${cleanTopic}.\n2. Crea un ejemplo de la vida real.\n3. Menciona un error comun al estudiar este tema.\n4. Haz una pregunta que podria salir en una prueba.\n5. Explica el tema en menos de cuatro lineas.\n\nEmpieza por la primera y te la reviso.`;
    }

    if (intent === 'examples' || intent === 'uses') {
        return `Otra forma de entender ${cleanTopic}:\n\nPiensa en una situacion de clase donde necesitas usar el tema para tomar una decision o resolver una pregunta. Lo importante es reconocer que dato cambia, que dato se mantiene y que conclusion puedes obtener.\n\nEjemplo rapido:\nSi ${cleanTopic} aparece en un ejercicio, primero escribe los datos, luego identifica la regla del tema y por ultimo explica el resultado con palabras simples.`;
    }

    if (intent === 'flashcards') {
        return `Flashcards nuevas de ${cleanTopic}:\n\nTarjeta 1\nPregunta: Cuál es la idea principal de ${cleanTopic}?\nRespuesta: Entender que representa y como se aplica.\n\nTarjeta 2\nPregunta: Qué ejemplo puedo usar?\nRespuesta: Un caso sencillo de clase o de la vida diaria.\n\nTarjeta 3\nPregunta: Cómo se comprueba que lo entendi?\nRespuesta: Explicandolo con tus palabras y resolviendo una pregunta corta.`;
    }

    return `Lo vemos de otra forma sobre ${cleanTopic}:\n\nEn vez de memorizar, intenta responder tres cosas:\n\n1. Qué significa ${cleanTopic}?\n2. Para que se usa?\n3. Cómo se aplicaria en un ejemplo?\n\nSi puedes responder esas tres, ya tienes una base fuerte. Ahora dime si quieres ejercicios o ejemplos mas concretos.`;
}

// Capa final del Tutor demo: distingue operaciones, formulas y teoria escolar.
function detectTutorIntent(message) {
    const text = normalizeTutorText(message);

    if (tutorState.pendingQuestion && !/(otra pregunta|hazme preguntas|preguntas|cuestionario|examen|flashcards|resumen|explica|ejercicio|calcula|resolver)/.test(text)) {
        return 'answer-check';
    }
    if (/(resolver|resuelve|calcula|calcular|resultado|hallar|halla)/.test(text)) return 'solve';
    if (/(ejercicio|ejercicios|practicar|practica|operaciones|problema|problemas)/.test(text)) return 'practice';
    if (/(formula|formulas|ecuacion|regla)/.test(text)) return 'formulas';
    if (/(resumen|resume|resumir|repasar|repaso)/.test(text)) return 'summary';
    if (/(ejemplo|ejemplos)/.test(text)) return 'examples';
    if (/(pregunta|preguntas|examen|cuestionario|evaluacion|prueba)/.test(text)) return 'quiz';
    if (/(flashcard|flashcards|tarjeta|tarjetas)/.test(text)) return 'flashcards';
    if (/(que es|que son|explica|explicame|concepto|definicion|define|no entiendo|ayuda)/.test(text)) return 'explain';
    if (/(vida cotidiana|situaciones|sirve|usar|utilizar|aplica|aplicar|uso|usos|para qué|cuando se usa|como se usa)/.test(text)) return 'uses';

    if (tutorState.mode === 'practice') return 'practice';
    if (tutorState.mode === 'review') return 'summary';
    if (tutorState.mode === 'flashcards') return 'flashcards';
    if (tutorState.mode === 'exam') return 'quiz';
    return 'general';
}

function normalizeTutorTopic(topic) {
    const text = normalizeTutorText(topic);

    if (/(física térmica|térmica|termodinamica|calor|temperatura|calorimetria)/.test(text)) return 'física';
    if (/multiplic/.test(text)) return 'multiplicaciones';
    if (/divisi/.test(text)) return 'divisiones';
    if (/(suma|sumas)/.test(text)) return 'sumas';
    if (/(resta|restas)/.test(text)) return 'restas';
    if (/(fraccion|fracciones)/.test(text)) return 'fracciones';
    if (/(ecuacion|ecuaciones)/.test(text)) return 'ecuaciones';
    if (/funci/.test(text) && /inversa/.test(text)) return 'funciones inversas';
    if (/(funciones geometricas|funcion geometrica|geometria con funciones)/.test(text)) return 'funciones geometricas';
    if (/(funciones cuadraticas|funcion cuadratica|parabola)/.test(text)) return 'funciones cuadraticas';
    if (/(sql|base de datos|bases de datos)/.test(text)) return 'SQL';
    if (/quim/.test(text)) return 'quimica';
    if (/bio/.test(text)) return 'biologia';
    if (/program/.test(text)) return 'programación';
    if (/historia/.test(text)) return 'historia';
    if (/emprendimiento/.test(text)) return 'emprendimiento';
    if (/contabilidad/.test(text)) return 'contabilidad';
    if (/(lengua|literatura)/.test(text)) return 'lengua y literatura';
    if (/operaciones/.test(text)) return 'operaciones';
    if (/porcentaje/.test(text)) return 'porcentajes';

    return text.trim();
}

function detectTutorTopic(message) {
    const text = normalizeTutorText(message);
    const directTopics = [
        'física térmica', 'física', 'calor', 'temperatura',
        'multiplicaciones', 'multiplicacion', 'divisiones', 'division',
        'sumas', 'suma', 'restas', 'resta', 'operaciones',
        'fracciones', 'fraccion', 'ecuaciones', 'ecuacion',
        'funciones inversas', 'funcion inversa', 'funciones geometricas',
        'matrices', 'sql', 'base de datos', 'quimica', 'biologia',
        'historia', 'emprendimiento', 'contabilidad', 'lengua',
        'literatura', 'programación', 'porcentajes'
    ];

    const direct = directTopics.find(topic => text.includes(normalizeTutorText(topic)));
    if (direct) return normalizeTutorTopic(direct);

    const patterns = [
        /resumen de (.+)/i,
        /ejercicios de (.+)/i,
        /operaciones de (.+)/i,
        /preguntas de (.+)/i,
        /explicame (.+)/i,
        /que es (.+)/i,
        /formulas de (.+)/i,
        /concepto de (.+)/i,
        /calcula (.+)/i,
        /resolver (.+)/i
    ];

    for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match && match[1]) {
            return normalizeTutorTopic(match[1].replace(/[?.!]/g, '').trim());
        }
    }

    return '';
}

function detectSubjectType(message, topic = '') {
    const text = normalizeTutorText(`${message} ${topic}`);
    const numericKeywords = [
        'numero', 'numeros', 'operacion', 'operaciones', 'suma', 'sumas',
        'resta', 'restas', 'multiplicacion', 'multiplicaciones', 'division',
        'divisiones', 'fraccion', 'fracciones', 'decimal', 'decimales',
        'porcentaje', 'porcentajes', 'ecuacion', 'ecuaciones', 'calcular',
        'calculo', 'matematica', 'algebra'
    ];
    const formulaKeywords = [
        'física', 'quimica', 'calor', 'temperatura', 'velocidad',
        'fuerza', 'energía', 'densidad', 'presion', 'movimiento',
        'formula', 'formulas'
    ];
    const theoryKeywords = [
        'historia', 'biologia', 'lengua', 'literatura', 'emprendimiento',
        'religion', 'ciudadania', 'derecho', 'teoria', 'concepto',
        'definicion', 'resumen', 'contabilidad'
    ];

    if (numericKeywords.some(keyword => text.includes(keyword))) return 'numeric';
    if (formulaKeywords.some(keyword => text.includes(keyword))) return 'formula';
    if (theoryKeywords.some(keyword => text.includes(keyword))) return 'theory';
    return 'general';
}

function isTutorFollowUp(message) {
    const text = normalizeTutorText(message);
    return /(eso|ese tema|este tema|lo puedo|en que|dame mas|otro|otra|tambien|sobre eso|de eso|ahora dame|hazme|practicar|continua|sigue|mas ejemplos|mas ejercicios)/.test(text);
}

function generateTutorDemoAnswer(message) {
    const intent = detectTutorIntent(message);
    if (intent === 'answer-check') {
        return checkTutorPracticeAnswer(message);
    }

    const detectedTopic = detectTutorTopic(message);
    const followUp = isTutorFollowUp(message);
    let topic = detectedTopic || '';

    if (!topic && followUp && tutorState.lastTopic) {
        topic = tutorState.lastTopic;
    }
    if (!topic && tutorState.lastTopic && intent !== 'general') {
        topic = tutorState.lastTopic;
    }
    if (!topic) {
        topic = 'el tema que estas estudiando';
    }

    topic = normalizeTutorTopic(topic);
    if (detectedTopic) {
        rememberTutorTopic(topic);
    } else if (!tutorState.lastTopic && topic !== 'el tema que estas estudiando') {
        rememberTutorTopic(topic);
    }

    const subjectType = detectSubjectType(message, topic);
    let answer = buildSmartTutorAnswer(topic, intent, subjectType, message);

    if (tutorState.lastAnswer && similarityScore(tutorState.lastAnswer, answer) > 0.82) {
        answer = buildAlternativeTutorAnswer(topic, intent, subjectType);
    }

    tutorState.lastIntent = intent;
    tutorState.lastAnswer = answer;
    tutorState.lastUserMessage = String(message || '').trim();
    tutorState.turnCount = (tutorState.turnCount || 0) + 1;
    lastIntent = intent;
    lastTutorResponse = answer;
    setTutorStorageValue('acStudyLastTutorResponse', answer);
    return answer;
}

function buildSmartTutorAnswer(topic, intent, subjectType, message) {
    const known = getKnownTopicAnswer(topic, intent, subjectType);
    if (known) return known;
    if (intent === 'flashcards') return buildSubjectFlashcards(topic, subjectType);
    if (subjectType === 'numeric') return buildNumericAnswer(topic, intent);
    if (subjectType === 'formula') return buildFormulaAnswer(topic, intent);
    if (subjectType === 'theory') return buildTheoryAnswer(topic, intent);
    return buildGeneralAcademicAnswer(topic, intent);
}

function buildSubjectFlashcards(topic, subjectType) {
    if (subjectType === 'numeric') {
        return `Flashcards de ${topic}:\n\nTarjeta 1\nPregunta: Qué debo hacer primero?\nRespuesta: Identificar la operacion y ordenar los numeros.\n\nTarjeta 2\nPregunta: Cómo reviso el resultado?\nRespuesta: Compruebo si tiene sentido y repito el calculo si hay duda.\n\nTarjeta 3\nPregunta: Cómo practico mejor?\nRespuesta: Resuelvo ejercicios cortos y luego aumento la dificultad.`;
    }

    if (subjectType === 'formula') {
        return `Flashcards de ${topic}:\n\nTarjeta 1\nPregunta: Qué debo identificar antes de usar una formula?\nRespuesta: Los datos, las unidades y la magnitud que se busca.\n\nTarjeta 2\nPregunta: Qué formula comun puedo recordar?\nRespuesta: v = d / t para velocidad, F = m * a para fuerza o Q = m * c * DeltaT para calor.\n\nTarjeta 3\nPregunta: Cómo evito errores?\nRespuesta: Revisando unidades y reemplazando datos paso a paso.`;
    }

    return `Flashcards de ${topic}:\n\nTarjeta 1\nPregunta: Qué es ${topic}?\nRespuesta: Es el concepto central que debes explicar con tus palabras.\n\nTarjeta 2\nPregunta: Qué debo recordar?\nRespuesta: Su definicion, caracteristicas y ejemplos principales.\n\nTarjeta 3\nPregunta: Cómo lo estudio?\nRespuesta: Leo el resumen, subrayo ideas clave y respondo preguntas de practica.`;
}

function buildNumericAnswer(topic, intent) {
    if (intent === 'solve') {
        return `Para resolver ${topic}, escribe la operacion exacta con sus numeros y la trabajamos paso a paso. Mientras tanto, practica asi:\n\n1. Identifica la operacion.\n2. Ordena los numeros.\n3. Resuelve con cuidado.\n4. Comprueba si el resultado tiene sentido.`;
    }

    if (intent === 'practice' || intent === 'quiz' || intent === 'general') {
        if (topic === 'multiplicaciones') {
            return "Practiquemos multiplicaciones:\n\n1. 12 x 4 = ____\n2. 25 x 3 = ____\n3. 18 x 5 = ____\n4. 36 x 2 = ____\n5. 14 x 6 = ____\n\nConsejo: multiplica primero las unidades y luego las decenas.";
        }
        if (topic === 'divisiones') {
            return "Practiquemos divisiones:\n\n1. 24 / 3 = ____\n2. 45 / 5 = ____\n3. 81 / 9 = ____\n4. 64 / 8 = ____\n5. 100 / 4 = ____";
        }
        if (topic === 'sumas') {
            return "Practiquemos sumas:\n\n1. 245 + 136 = ____\n2. 89 + 74 = ____\n3. 320 + 458 = ____\n4. 999 + 101 = ____\n5. 56 + 278 = ____";
        }
        if (topic === 'restas') {
            return "Practiquemos restas:\n\n1. 500 - 275 = ____\n2. 84 - 39 = ____\n3. 1000 - 456 = ____\n4. 73 - 28 = ____\n5. 640 - 125 = ____";
        }
        if (topic === 'fracciones') {
            return "Practiquemos fracciones:\n\n1. 1/2 + 1/4 = ____\n2. 3/4 - 1/4 = ____\n3. 2/3 + 1/3 = ____\n4. 1/5 + 2/5 = ____\n5. 4/6 simplificado = ____";
        }
        return "Practiquemos operaciones:\n\n1. 15 + 28 = ____\n2. 64 - 19 = ____\n3. 8 x 7 = ____\n4. 72 / 9 = ____\n5. 3/5 + 1/5 = ____";
    }

    if (intent === 'explain' || intent === 'summary') {
        return `${topic} se aprende mejor practicando paso a paso. Primero identifica que operacion debes hacer, luego ordena los numeros, resuelve con cuidado y finalmente revisa si el resultado tiene sentido.`;
    }

    return `Para trabajar ${topic}, lo ideal es practicar con operaciones numericas y revisar el procedimiento paso a paso.`;
}

function buildFormulaAnswer(topic, intent) {
    if (intent === 'formulas') {
        return `Fórmulas utiles para ${topic}:\n\n1. Calor sensible: Q = m * c * DeltaT\n2. Densidad: d = m / V\n3. Velocidad: v = d / t\n4. Fuerza: F = m * a\n5. Energía cinetica: Ec = 1/2 * m * v^2\n\nRecuerda revisar las unidades antes de reemplazar datos.`;
    }

    if (intent === 'practice' || intent === 'quiz') {
        return `Ejercicios de ${topic}:\n\n1. Calcula el calor necesario para calentar 2 kg de agua de 20 C a 40 C.\n2. Halla la densidad de un objeto de 500 g y volumen 250 cm3.\n3. Calcula la velocidad si un cuerpo recorre 100 m en 20 s.\n4. Halla la fuerza de un objeto de 4 kg con aceleracion de 3 m/s2.\n5. Explica que datos necesitas antes de usar una formula.`;
    }

    return `Resumen de ${topic}:\n\nConcepto: ${topic} estudia fenomenos que se pueden explicar con magnitudes, leyes y formulas.\n\nPuntos clave:\n- Identifica las magnitudes del problema.\n- Usa la formula correcta.\n- Reemplaza los datos con unidades.\n- Calcula y revisa el resultado.\n\nFórmulas comunes:\n- Calor: Q = m * c * DeltaT\n- Densidad: d = m / V\n- Velocidad: v = d / t\n- Fuerza: F = m * a\n\nEjemplo: si conoces distancia y tiempo, puedes calcular velocidad con v = d / t.`;
}

function buildTheoryAnswer(topic, intent) {
    if (intent === 'practice' || intent === 'quiz') {
        return `Preguntas para practicar ${topic}:\n\n1. Qué es ${topic}?\n2. Cuáles son sus caracteristicas principales?\n3. Por qué es importante?\n4. Escribe un ejemplo relacionado.\n5. Explica ${topic} con tus propias palabras.`;
    }

    if (intent === 'examples') {
        return `Ejemplos sobre ${topic}:\n\n1. Un ejemplo relacionado con la vida diaria.\n2. Un ejemplo que podria aparecer en clase.\n3. Un ejemplo tipo pregunta de examen.\n\nLuego puedes escribir uno propio y te ayudo a mejorarlo.`;
    }

    return `Resumen de ${topic}:\n\nConcepto: ${topic} es un tema que se estudia para comprender sus ideas principales, causas, caracteristicas y ejemplos.\n\nPuntos clave:\n- Definicion del tema.\n- Caracteristicas principales.\n- Ejemplos importantes.\n- Importancia en la materia.\n- Posibles preguntas de examen.\n\nPara estudiarlo mejor, lee el concepto, subraya ideas clave y explicalo con tus propias palabras.`;
}

function buildGeneralAcademicAnswer(topic, intent) {
    if (intent === 'practice') {
        return `Practiquemos ${topic}:\n\n1. Explica que significa ${topic}.\n2. Escribe un ejemplo.\n3. Haz una pregunta sobre el tema.\n4. Responde con tus propias palabras.\n5. Resume el tema en 2 lineas.`;
    }

    if (intent === 'summary') {
        return `Resumen de ${topic}:\n\nPara estudiar este tema, identifica el concepto principal, sus caracteristicas, ejemplos y posibles aplicaciones. Luego escribe una explicacion corta con tus propias palabras.`;
    }

    return `Puedo ayudarte con ${topic}. Dime si quieres una explicacion, resumen, formulas, ejemplos, ejercicios o preguntas para practicar.`;
}

function getKnownTopicAnswer(topic, intent, subjectType) {
    if (topic === 'física') {
        if (intent === 'practice' || intent === 'quiz') {
            return "Ejercicios de física:\n\n1. Calcula la velocidad si un objeto recorre 80 m en 10 s.\n2. Calcula la fuerza si una masa de 5 kg acelera a 2 m/s2.\n3. Explica la diferencia entre calor y temperatura.\n4. Da un ejemplo de energía en la vida diaria.\n5. Escribe una situacion donde actue una fuerza.";
        }
        if (intent === 'formulas') {
            return "Fórmulas de física:\n\n1. Velocidad: v = d / t\n2. Fuerza: F = m * a\n3. Calor: Q = m * c * DeltaT\n4. Densidad: d = m / V\n5. Energía cinetica: Ec = 1/2 * m * v^2";
        }
        return "Resumen de física:\n\nLa física estudia la materia, la energía, el movimiento, las fuerzas, el calor, la luz y otros fenomenos naturales.\n\nConceptos importantes:\n- Movimiento\n- Fuerza\n- Energía\n- Calor y temperatura\n- Electricidad\n\nFórmulas comunes:\n- Velocidad: v = d / t\n- Fuerza: F = m * a\n- Calor: Q = m * c * DeltaT\n\nEjemplo: cuando un objeto cae, se puede estudiar su movimiento y la fuerza de gravedad.";
    }

    if (topic === 'multiplicaciones') {
        if (intent === 'practice' || intent === 'quiz' || intent === 'general') {
            return "Ejercicios de multiplicaciones:\n\n1. 8 x 7 = ____\n2. 12 x 6 = ____\n3. 15 x 4 = ____\n4. 23 x 3 = ____\n5. 31 x 5 = ____\n\nSi quieres, luego puedo darte las respuestas.";
        }
        return "La multiplicacion es una suma repetida. Por ejemplo, 4 x 3 significa 4 + 4 + 4 = 12. Sirve para calcular grupos iguales de forma mas rapida.";
    }

    return '';
}

function buildAlternativeTutorAnswer(topic, intent, subjectType) {
    if (subjectType === 'numeric') {
        return `Vamos con otra practica de ${topic}:\n\n1. 9 x 3 = ____\n2. 16 + 27 = ____\n3. 45 - 18 = ____\n4. 36 / 6 = ____\n5. 2/4 + 1/4 = ____\n\nSi quieres, tambien puedo darte respuestas paso a paso.`;
    }

    if (subjectType === 'formula') {
        return `Veamos ${topic} de otra forma:\n\n1. Concepto: entiende que fenomeno estudia.\n2. Fórmula: identifica que ecuacion se usa.\n3. Datos: reemplaza valores con unidades.\n4. Resultado: calcula y revisa.\n\nEjemplo general: primero anotas datos, luego formula y al final reemplazas.`;
    }

    return `Lo vemos de otra manera: para estudiar ${topic}, separa el tema en concepto, caracteristicas, ejemplos y una pregunta de practica. Asi no solo memorizas, sino que entiendes mejor.`;
}

async function sendTutorMessage(userMessage, displayMessage = userMessage) {
    const cleanMessage = String(userMessage || '').trim();
    const visibleMessage = String(displayMessage || cleanMessage).trim();

    if (!cleanMessage) {
        notify('Escribe una pregunta o pega un texto.', 'error');
        return;
    }

    const sb = getSupabaseClient();
    const { data: sessionData } = await sb.auth.getSession();
    const requestUser = sessionData?.session?.user || null;
    const requestUserId = normalizeTutorUserId(requestUser?.id);

    if (!requestUserId) {
        setTutorAuthenticatedUser(null);
        notify('Debes iniciar sesión para usar Tutor IA.', 'error');
        return;
    }

    if (requestUserId !== activeTutorUserId) {
        setTutorAuthenticatedUser(requestUser);
    }

    if (tutorRequestInProgress && tutorRequestOwnerId === requestUserId) return;

    const requestGeneration = tutorAuthGeneration;
    tutorRequestInProgress = true;
    tutorRequestOwnerId = requestUserId;
    setTutorSendingState(true);

    const input = document.getElementById('ai-topic');
    if (requestUserId !== activeTutorUserId || requestGeneration !== tutorAuthGeneration) return;

    appendTutorMessage('user', visibleMessage);
    addTutorHistory('user', visibleMessage, requestUserId);
    if (input) input.value = '';

    const thinking = showTutorThinking();

    try {
        const result = await requestTutorAI(cleanMessage);
        if (thinking) thinking.remove();

        if (requestUserId !== activeTutorUserId || requestGeneration !== tutorAuthGeneration) {
            return;
        }

        appendTutorMessage('bot', result.answer, 'Tutor');
        addTutorHistory('assistant', result.answer, requestUserId);
    } catch (error) {
        if (thinking) thinking.remove();

        if (requestUserId !== activeTutorUserId || requestGeneration !== tutorAuthGeneration) {
            return;
        }

        const answer = getTutorAIErrorAnswer(error, cleanMessage);
        console.error("[TUTOR IA UNEXPECTED ERROR]", error);
        appendTutorMessage('bot', answer, 'Tutor');
        addTutorHistory('assistant', answer, requestUserId);
    } finally {
        if (tutorRequestOwnerId === requestUserId && requestGeneration === tutorAuthGeneration) {
            tutorRequestInProgress = false;
            tutorRequestOwnerId = '';
            setTutorSendingState(false);
            if (input) input.focus();
        }
    }
}

async function generateTutorAnswer() {
    const input = document.getElementById('ai-topic');
    const topic = getAIInput();
    if (!topic) {
        notify('Escribe una pregunta o pega un texto.', 'error');
        return;
    }

    await sendTutorMessage(topic);
}

function buildAIResponse(type, topic) {
    if (type === 'questions' || type === 'quiz' || type === 'open' || type === 'truefalse') {
        return getTutorResponse(`hazme preguntas sobre ${topic || tutorState.topic}`);
    }
    if (type === 'flashcards') {
        return getTutorResponse(`flashcards sobre ${topic || tutorState.topic}`);
    }
    if (type === 'simple' || type === 'tutor') {
        return getTutorResponse(topic || tutorState.topic);
    }
    return getTutorResponse(`resumen de ${topic || tutorState.topic}`);
}

async function generateSummary() {
    const topic = getAIInput() || tutorState.lastTopic || tutorState.topic || '';
    if (!topic) {
        notify('Primero dime que tema quieres repasar.', 'error');
        return;
    }
    await sendTutorMessage(`Hazme un resumen de ${topic}`, `Resumen de ${topic}`);
}

async function generateQuestions() {
    const topic = getAIInput() || tutorState.lastTopic || tutorState.topic || '';
    if (!topic) {
        notify('Primero dime que tema quieres practicar.', 'error');
        return;
    }
    await sendTutorMessage(`Hazme preguntas sobre ${topic}`, `Preguntas sobre ${topic}`);
}

async function generateFlashcards() {
    const topic = getAIInput() || tutorState.lastTopic || tutorState.topic || '';
    if (!topic) {
        notify('Primero dime que tema quieres usar para flashcards.', 'error');
        return;
    }
    await sendTutorMessage(`Crea flashcards sobre ${topic}`, `Flashcards de ${topic}`);
}

async function generateSimpleExplanation() {
    const topic = getAIInput() || tutorState.lastTopic || tutorState.topic || '';
    if (!topic) {
        notify('Ingresa un tema para explicar.', 'error');
        return;
    }
    await sendTutorMessage(`Explicame ${topic}`, `Explicame ${topic}`);
}

async function generatePracticeCards() {
    const topic = getAIInput() || tutorState.lastTopic || tutorState.topic || '';
    if (!topic) {
        notify('Primero dime que tema quieres practicar.', 'error');
        return;
    }
    await sendTutorMessage(`Genera preguntas de practica sobre ${topic}`, `Practicar ${topic}`);
}

// ============================================
// UTILIDADES
// ============================================

// Prevenir envio de formularios con Enter en ciertos contextos
document.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && e.target.closest('.form-group textarea')) {
        // Permitir saltos de linea en textareas
        return;
    }
});

document.addEventListener('keydown', (event) => {
    if (event.target?.id === 'ai-topic' && event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        generateTutorAnswer();
    }
});

// Inicializar la aplicación cuando se carga la página
// Dashboard limpio sin emojis para evitar caracteres rotos por codificacion.
// Read-only presentation: choose one useful destination from this year's loaded workspace.
function getDashboardNextStep(workspace, now = Date.now()) {
    let next = null;
    let nextTime = Infinity;
    let pendingTask = null;
    const present = (item, kind, date, time) => {
        const validDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) && Number.isFinite(Date.parse(`${date}T12:00:00-05:00`));
        return {
            kind,
            title: item.title || (kind === 'task' ? 'Tarea pendiente' : kind === 'evaluation' ? 'Evaluación' : 'Evento académico'),
            meta: [item.subject || 'General', validDate ? formatEvaluationCompactDate(date) : 'Sin fecha límite', ACEdunityTime.formatTime24ForDisplay(time)].filter(Boolean).join(' · '),
            route: kind === 'task' ? 'tasks' : kind === 'evaluation' ? 'evaluations' : 'calendar',
            label: kind === 'task' ? 'Ver tarea' : kind === 'evaluation' ? 'Ver evaluaciones' : 'Ver calendario',
            category: kind === 'task' ? 'Tarea pendiente' : kind === 'evaluation' ? 'Evaluación próxima' : 'Evento académico',
            icon: kind === 'task' ? 'check' : 'calendar'
        };
    };
    const consider = (item, kind, date, time) => {
        const clock = ACEdunityTime.normalize24HourTime(time) || '23:59';
        const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? Date.parse(`${date}T${clock}:00-05:00`) : NaN;
        if (timestamp >= now && timestamp < nextTime) {
            nextTime = timestamp;
            next = present(item, kind, date, time);
        }
    };
    for (const task of workspace.tasks || []) {
        if (task.status === 'completed') continue;
        pendingTask ||= task;
        consider(task, 'task', task.due, task.dueTime);
    }
    for (const evaluation of workspace.evaluations || []) {
        if (evaluation.status !== 'completed') consider(evaluation, 'evaluation', evaluation.date, evaluation.time);
    }
    for (const event of workspace.events || []) consider(event, 'event', event.date || event.day, event.time);
    return next || (pendingTask ? present(pendingTask, 'task', pendingTask.due, pendingTask.dueTime) : {
        title: 'Todo al día. Puedes organizar tu próxima actividad.', meta: '', route: 'calendar', label: 'Abrir calendario', category: 'Tu agenda', icon: 'calendar'
    });
}

function renderDashboard(workspace) {
    const section = document.getElementById('dashboard');
    if (!section) return;

    const firstName = currentUser?.name ? currentUser.name.split(' ')[0] : 'Estudiante';
    const taskCounts = {
        pending: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'pending').length,
        upcoming: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'upcoming').length,
        completed: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'completed').length,
        overdue: workspace.tasks.filter(task => getTaskVisualStatus(task) === 'overdue').length
    };
    const pending = taskCounts.pending + taskCounts.upcoming + taskCounts.overdue;
    const completed = taskCounts.completed;
    const nextEvent = getNextEvent(workspace);
    const nextEvaluation = sortEvaluations(workspace.evaluations || []).find(evaluation => evaluation.status !== 'completed' && (getEvaluationDaysUntil(evaluation.date) ?? -1) >= 0) || null;
    const nextEvaluationSubject = nextEvaluation ? getEvaluationSubject(workspace, nextEvaluation) : null;
    const nextEvaluationTarget = nextEvaluation ? new Date(`${nextEvaluation.date}T${/^\d{2}:\d{2}/.test(String(nextEvaluation.time || '')) ? `${String(nextEvaluation.time).slice(0, 5)}:00` : '23:59:59'}-05:00`).getTime() : 0;
    const nextEvaluationIsSoon = nextEvaluationTarget > Date.now() && nextEvaluationTarget - Date.now() < 86400000;
    const average = getAverageGrade(workspace);
    const level = getLevel(workspace.xp);
    const isEmpty = !workspace.subjects.length && !workspace.tasks.length && !workspace.events.length && !(workspace.evaluations || []).length && !workspace.grades.length && !workspace.resources.length;
    const taskProgress = workspace.tasks.length ? Math.round((completed / workspace.tasks.length) * 100) : 0;
    const gradeProgress = average ? average * 10 : 0;
    const xpProgress = Math.min(100, ((workspace.xp || 0) % 250) / 2.5);
    const xpCurrent = (workspace.xp || 0) % 1000;
    const today = new Date();
    const todayISO = today.toISOString().slice(0, 10);
    const readableDate = today.toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
    const tasksToday = workspace.tasks.filter(task => task.status !== 'completed' && normalizeDate(task.due) === todayISO).slice(0, 3);
    const upcomingTasks = workspace.tasks.filter(task => task.status !== 'completed').slice(0, 3);
    const upcomingEvents = workspace.events.slice(0, 3);
    const dayItems = [
        ...tasksToday.map(task => ({ title: task.title, meta: `${task.subject || 'General'} - vence hoy`, type: 'Tarea' })),
        ...upcomingEvents.map(event => ({ title: event.title, meta: `${event.day || event.date || 'Sin fecha'} - ${event.type || 'Evento'}`, type: 'Evento' })),
        ...(!tasksToday.length && !upcomingEvents.length ? upcomingTasks.map(task => ({ title: task.title, meta: `${task.subject || 'General'} - ${task.due || 'Sin fecha'}`, type: 'Pendiente' })) : [])
    ].slice(0, 4);
    const steps = [
        { label: 'Crea una materia', done: workspace.subjects.length > 0, action: "navigateTo('subjects')", hint: 'Define tus clases y organiza tu espacio.' },
        { label: 'Agrega una tarea', done: workspace.tasks.length > 0, action: "navigateTo('tasks')", hint: 'Anota pendientes, deberes y entregas.' },
        { label: 'Agenda un evento', done: workspace.events.length > 0, action: "navigateTo('calendar')", hint: 'Planifica pruebas, exposiciones y entregas.' },
        { label: 'Sube un apunte', done: workspace.resources.length > 0, action: "navigateTo('backpack')", hint: 'Guarda tus PDFs y recursos importantes.' },
        { label: 'Pregunta a Tutor', done: workspace.resources.some(resource => resource.usedAI), action: "navigateTo('ai-assistant')", hint: 'Practica con resúmenes, preguntas y flashcards.' }
    ];

    const nextStep = getDashboardNextStep(workspace);
    section.innerHTML = `
      <div class="dashboard-compact-workspace">
        <div class="dashboard-hero dashboard-student-hero">
            <div class="dashboard-hero-copy">
                <span class="dashboard-eyebrow">Panel académico</span>
                <h1>Hola, ${escapeHTML(firstName)} <span aria-hidden="true">&#128075;</span></h1>
                <p>${isEmpty ? 'Empieza configurando tu espacio académico.' : 'Listo para seguir aprendiendo hoy.'}</p>
                <div class="dashboard-hero-meta">
                    <span>${escapeHTML(readableDate)}</span>
                    <span>Un avance pequeño también cuenta.</span>
                </div>
            </div>
            <aside class="dashboard-next-step" aria-label="Tu próximo paso">
                <span class="dashboard-next-step-icon" aria-hidden="true">${appIconSvg(nextStep.icon)}</span>
                <div>
                    <span class="dashboard-next-step-eyebrow">Tu próximo paso</span>
                    <small>${escapeHTML(nextStep.category)}</small>
                    <h2>${escapeHTML(nextStep.title)}</h2>
                    ${nextStep.meta ? `<p>${escapeHTML(nextStep.meta)}</p>` : ''}
                    <button type="button" onclick="navigateTo('${escapeHTML(nextStep.route)}')">${escapeHTML(nextStep.label)} <span aria-hidden="true">→</span></button>
                </div>
            </aside>
                <div class="quick-actions-bar dashboard-hero-actions">
                    <button type="button" onclick="navigateTo('subjects')">${appIconHTML('book', 'dashboard-quick-action-icon')}Nueva materia</button>
                    <button type="button" onclick="navigateTo('tasks')">${appIconHTML('check', 'dashboard-quick-action-icon')}Nueva tarea</button>
                    <button type="button" onclick="navigateTo('calendar')">${appIconHTML('calendar', 'dashboard-quick-action-icon')}Nuevo evento</button>
                    <button type="button" onclick="navigateTo('evaluations')">${appIconHTML('evaluation', 'dashboard-quick-action-icon')}Nueva evaluación</button>
                    <button type="button" onclick="navigateTo('backpack')">${appIconHTML('file', 'dashboard-quick-action-icon')}Subir apunte</button>
                    <button class="dashboard-tutor-action" type="button" data-dashboard-module="tutor" onclick="navigateTo('ai-assistant')">
                        ${appIconHTML('bot', 'dashboard-quick-action-icon')}
                        Tutor IA
                    </button>
                </div>
        </div>

        <div class="dashboard-grid">
            ${dashboardCard('subjects', 'Materias activas', workspace.subjects.length, workspace.subjects.length ? 'Materias creadas por ti' : 'Crea tu primera materia', workspace.subjects.length ? 100 : 0)}
            ${dashboardCard('tasks', 'Tareas pendientes', pending, workspace.tasks.length ? `${taskCounts.upcoming} próximas - ${taskCounts.overdue} vencidas - ${completed} completadas` : 'Agrega tu primer pendiente', taskProgress)}
            ${dashboardCard('calendar', 'Próximo evento', nextEvent ? nextEvent.title : 'Sin eventos', nextEvent ? `${nextEvent.day || nextEvent.date || 'Sin fecha'} - ${nextEvent.type || 'Evento'}` : 'Agenda tu primer examen', nextEvent ? 70 : 0)}
            ${dashboardCard('grades', 'Promedio actual', average ? average.toFixed(2) : '--', workspace.grades.length ? `${workspace.grades.length} calificaciones registradas` : 'Registra tus calificaciones', gradeProgress)}
        </div>

        <article class="card dashboard-panel-card dashboard-next-evaluation ${nextEvaluation ? '' : 'is-empty'}" data-dashboard-module="nextEvaluation">
            <header class="dashboard-next-evaluation-header">
                ${appIconHTML('calendar', 'dashboard-next-evaluation-icon dashboard-icon')}
                <div>
                    <span>Próxima evaluación</span>
                    <strong>${escapeHTML(nextEvaluationSubject?.name || nextEvaluation?.subject || 'Planificación académica')}</strong>
                </div>
                ${nextEvaluationIsSoon ? '<small class="dashboard-next-evaluation-badge">Muy pronto</small>' : ''}
            </header>
            ${nextEvaluation ? `
                <div class="dashboard-next-evaluation-copy">
                    <h3>${escapeHTML(nextEvaluation.title)}</h3>
                    <p>${escapeHTML(nextEvaluation.type || 'Evaluación')} · ${escapeHTML(formatEvaluationCompactDate(nextEvaluation.date))}${nextEvaluation.time ? ` · ${escapeHTML(ACEdunityTime.formatTime24ForDisplay(nextEvaluation.time))}` : ''}</p>
                </div>
                <div class="dashboard-next-evaluation-countdown">
                    <span>⏱ Faltan</span>
                    <strong data-evaluation-countdown="${escapeHTML(nextEvaluation.id)}">${escapeHTML(getEvaluationCountdown(nextEvaluation))}</strong>
                </div>
                <button class="btn-secondary btn-small dashboard-next-evaluation-action" type="button" onclick="viewEvaluationFromDashboard('${escapeHTML(nextEvaluation.id)}')">Ver evaluación <span aria-hidden="true">→</span></button>
            ` : `
                ${emptyStateHTML({ icon: false, title: 'No tienes evaluaciones próximas', description: 'Planifica tu próxima evaluación para preparar tus estudios con tiempo.', variant: 'compact', primaryAction: { label: 'Crear evaluación', action: "navigateTo('evaluations')" } })}
            `}
        </article>

        <div class="dashboard-layout dashboard-clean-layout">
            <div class="card dashboard-panel-card dashboard-progress-card" data-dashboard-module="progress">
                <div class="panel-title">
                    ${appIconHTML('chart', 'panel-icon panel-icon-chart dashboard-icon')}
                    <div>
                        <h3>Mi progreso</h3>
                        <p>Nivel ${level} - ${xpCurrent}/1000 XP</p>
                    </div>
                </div>
                <div class="dashboard-progress-body">
                    <div class="dashboard-xp-ring" style="--xp:${xpProgress}%">
                        <span>${Math.round(xpProgress)}%</span>
                        <small>avance</small>
                    </div>
                    <div class="dashboard-progress-details">
                        <strong>${workspace.xp || 0} XP acumulado</strong>
                        <span>${1000 - xpCurrent} XP para completar el ciclo actual.</span>
                        <div class="progress-bar"><div class="progress-fill" style="width:${xpProgress}%"></div></div>
                        <div class="dashboard-achievements">
                            <span>${workspace.subjects.length ? 'Materia creada' : 'Primera materia pendiente'}</span>
                            <span>${completed ? 'Tarea completada' : 'Completa tu primera tarea'}</span>
                            <span>${workspace.resources.length ? 'Apunte subido' : 'Sube un apunte'}</span>
                        </div>
                    </div>
                </div>
            </div>

            <div class="card dashboard-panel-card dashboard-day-card" data-dashboard-module="day">
                    <div class="panel-title">
                        ${appIconHTML('clock', 'panel-icon panel-icon-day dashboard-icon')}
                        <div>
                            <h3>Mi día</h3>
                            <p>Tareas, eventos y recordatorios importantes.</p>
                        </div>
                    </div>
                    ${dayItems.length ? `
                        <ul class="dashboard-day-list">
                            ${dayItems.map(item => `
                                <li>
                                    <span>${escapeHTML(item.type)}</span>
                                    <div>
                                        <strong>${escapeHTML(item.title)}</strong>
                                        <small>${escapeHTML(item.meta)}</small>
                                    </div>
                                </li>
                            `).join('')}
                        </ul>
                    ` : `
                        ${emptyStateHTML({ icon: 'calendar', title: 'Tu día está libre', description: 'Aquí verás tus tareas y próximos eventos académicos.', variant: 'embedded' })}
                    `}
            </div>

            <div class="card starter-card dashboard-panel-card" data-dashboard-module="studentCenter">
                    <div class="panel-title">
                        ${appIconHTML('list', 'panel-icon panel-icon-steps dashboard-icon')}
                        <div>
                            <h3>${isEmpty ? 'Empieza configurando tu espacio académico' : 'Centro del estudiante'}</h3>
                            <p>${isEmpty ? 'Sigue estos pasos para construir tu plataforma desde cero.' : 'Completa estos pasos para mantener tu espacio al día.'}</p>
                            <small class="dashboard-step-count">${steps.slice(0, 4).filter(step => step.done).length} de 4 pasos completados</small>
                        </div>
                    </div>
                    <ol class="starter-list dashboard-steps">
                        ${steps.slice(0, 4).map((step, index) => `
                            <li class="${step.done ? 'done' : ''}">
                                <span class="step-number">${step.done ? appIconHTML('check', 'dashboard-step-check') : index + 1}</span>
                                <div>
                                    <strong>${escapeHTML(step.label)}</strong>
                                    <small>${escapeHTML(step.hint)}</small>
                                </div>
                                <button type="button" onclick="${step.action}">${step.done ? 'Listo' : 'Abrir'}</button>
                            </li>
                        `).join('')}
                    </ol>
            </div>
            ${weeklyActivityInitialHTML()}
        </div>
        <div class="dashboard-modules-empty" data-dashboard-modules-empty hidden>
            <strong>No tienes módulos visibles.</strong>
            <p>Elige qué información quieres ver en tu panel principal.</p>
            <button class="btn-primary btn-small" type="button" onclick="navigateTo('settings'); openSettingsModal('dashboard')">Personalizar panel</button>
        </div>
      </div>
    `;
    applyDashboardModulePreferences();
    ensureEvaluationCountdownTimer();
    queueMicrotask(() => refreshActivityChart());
}

function viewEvaluationFromDashboard(evaluationId) {
    navigateTo('evaluations');
    openEvaluationDetail(evaluationId);
}

function dashboardCard(icon, label, value, subtext, progress) {
    return `
        <div class="stat-card dashboard-stat-card" data-dashboard-module="${escapeHTML(icon)}">
            <div class="stat-header">
                ${appIconHTML(getDashboardIconName(icon), `stat-icon stat-icon-${escapeHTML(icon)} dashboard-icon`)}
                <span class="stat-label">${escapeHTML(label)}</span>
            </div>
            <div class="stat-value">${escapeHTML(value)}</div>
            <div class="stat-subtext">${escapeHTML(subtext)}</div>
            <div class="progress-bar"><div class="progress-fill" style="width:${Math.max(0, Math.min(100, progress))}%"></div></div>
        </div>
    `;
}

function emptyStateHTML(message, buttonText, action) {
    // Keep legacy callers compatible; all student empty views share this markup.
    const modules = {
        'addSubjectUI()': ['book', 'Aún no tienes materias', 'Crea tu primera materia para comenzar a organizar este año lectivo.', 'Crear materia'],
        'addTaskUI()': ['checklist', 'Aún no tienes tareas', 'Agrega tu primera tarea y mantén tus pendientes organizados.', 'Crear tarea'],
        'addCalendarEventUI()': ['calendar', 'Tu agenda está vacía', 'Programa tu próximo evento académico.', 'Agendar evento'],
        'openEvaluationForm()': ['evaluation', 'Aún no tienes evaluaciones', 'Registra tu próxima evaluación para preparar tus estudios con tiempo.', 'Nueva evaluación'],
        'showAddGradeForm()': ['chart', 'Aún no tienes calificaciones', 'Registra tu primera calificación para comenzar a visualizar tu rendimiento.', 'Agregar calificación'],
        'addAttendanceUI()': ['attendance', 'Aún no tienes registros de asistencia', 'Registra tu primera clase para comenzar a llevar el control de tu asistencia.', 'Registrar asistencia'],
        'addResourceUI()': ['file', 'Tu mochila está vacía', 'Guarda tu primer recurso de estudio y ten tus materiales siempre a mano.', 'Subir PDF']
    };
    const legacy = typeof message !== 'object' || message === null;
    const preset = modules[action];
    const options = legacy ? {
        icon: preset?.[0] || false,
        title: preset?.[1] || message,
        description: preset?.[2] || '',
        primaryAction: { label: preset?.[3] || buttonText, action },
        variant: action === 'addCalendarEventUI()' ? 'embedded' : preset ? 'default' : 'compact',
        kind: preset ? 'initial' : 'filtered'
    } : message;
    const variant = ['compact', 'embedded'].includes(options.variant) ? ` empty-state--${options.variant}` : '';
    const kind = options.kind === 'filtered' ? 'filtered' : options.kind === 'initial' ? 'initial' : 'contextual';
    const renderAction = (item, secondary = false) => {
        if (!item?.label) return '';
        // Only trusted render code supplies handlers or the existing delegated filter action.
        const handler = item.action ? ` onclick="${escapeHTML(item.action)}"` : '';
        const filter = item.clearEvaluations ? ' data-clear-evaluation-filters' : '';
        return `<button type="button" class="empty-state__button${secondary ? ' empty-state__button--secondary' : ''}"${handler}${filter}>${escapeHTML(item.label)}</button>`;
    };
    const actions = renderAction(options.primaryAction) + renderAction(options.secondaryAction, true);
    return `<div class="empty-state student-empty-state${variant}" data-empty-kind="${kind}">
        ${options.icon === false ? '' : appIconHTML(options.icon || 'folder', 'empty-state__icon')}
        <h3 class="empty-state__title">${escapeHTML(options.title || '')}</h3>
        ${options.description ? `<p class="empty-state__description">${escapeHTML(options.description)}</p>` : ''}
        ${actions ? `<div class="empty-state__actions">${actions}</div>` : ''}
    </div>`;
}

function normalizeSubjectIcon(icon) {
    return subjectBookOptions.some(option => option.value === icon) ? icon : 'book-blue';
}

function isKnownSubjectIcon(icon) {
    return subjectBookOptions.some(option => option.value === icon);
}

function addSubjectUI() {
    openSubjectForm();
}

function openSubjectForm(subjectId = null) {
    const workspace = loadWorkspace();
    const subject = workspace.subjects.find(item => item.id === subjectId);

    openQuickForm({
        title: subject ? 'Editar materia' : 'Crear materia',
        submitLabel: subject ? 'Actualizar materia' : 'Guardar materia',
        fields: [
            { name: 'name', label: 'Nombre de la materia', value: subject?.name || '', placeholder: 'Ej: Matemática' },
            { name: 'icon', label: 'Icono de la materia', type: 'choice-grid', options: subjectBookOptions, value: normalizeSubjectIcon(subject?.icon) },
            { name: 'customIcon', label: 'Icono personalizado opcional', value: subject?.customIcon || '', required: false, placeholder: 'Ej: MAT, BIO, AI' },
            { name: 'color', label: 'Color identificador', type: 'choice-grid', options: subjectColorOptions, value: subject?.color || 'Azul' },
            { name: 'description', label: 'Descripción corta', type: 'textarea', rows: 3, value: subject?.description || '', required: false, placeholder: 'Ej: Álgebra, geometría y resolución de problemas.' },
            { name: 'goal', label: 'Objetivo de la materia', type: 'textarea', rows: 3, value: subject?.goal || '', required: false, placeholder: 'Ej: Subir mi promedio y entregar tareas a tiempo.' }
        ],
        onSubmit: values => {
            const fresh = loadWorkspace();
            if (subjectId) {
                const item = fresh.subjects.find(entry => entry.id === subjectId);
                if (item) {
                    const oldName = item.name;
                    item.name = values.name.trim();
                    item.icon = normalizeSubjectIcon(values.icon);
                    item.customIcon = values.customIcon.trim();
                    item.color = values.color || 'Azul';
                    item.description = values.description.trim();
                    item.goal = values.goal.trim();
                    fresh.tasks.forEach(task => {
                        if (task.subject === oldName) task.subject = item.name;
                    });
                    fresh.grades.forEach(grade => {
                        if (grade.subject === oldName) grade.subject = item.name;
                    });
                    fresh.resources.forEach(resource => {
                        if (resource.subject === oldName) resource.subject = item.name;
                    });
                    addRecent(fresh, `Editaste la materia ${item.name}.`);
                }
            } else {
                fresh.subjects.push({
                    id: createId(),
                    name: values.name.trim(),
                    icon: normalizeSubjectIcon(values.icon),
                    customIcon: values.customIcon.trim(),
                    color: values.color || 'Azul',
                    description: values.description.trim(),
                    goal: values.goal.trim(),
                    createdAt: new Date().toISOString()
                });
                addXP(fresh, 30);
                addRecent(fresh, `Creaste la materia ${values.name.trim()}.`);
            }
            saveWorkspace(fresh);
            refreshWorkspaceUI();
            notify(subjectId ? 'Materia actualizada.' : 'Materia creada correctamente.', 'success');
        }
    });
}

function getSubjectMetrics(workspace, subject) {
    const tasks = workspace.tasks.filter(task => task.subjectId === subject.id || task.subject === subject.name);
    const pendingTasks = tasks.filter(task => task.status !== 'completed');
    const completedTasks = tasks.filter(task => task.status === 'completed');
    const grades = workspace.grades.filter(grade => grade.subject === subject.name);
    const resources = workspace.resources.filter(resource => resource.subject === subject.name);
    const subjectKey = normalizeTutorText(subject.name);
    const events = workspace.events.filter(event => normalizeTutorText(`${event.title || ''} ${event.subject || ''}`).includes(subjectKey));
    const progress = tasks.length ? Math.round((completedTasks.length / tasks.length) * 100) : 0;
    const average = getSubjectAverage(workspace, subject.name);
    const nextEvent = events[0] || workspace.events.find(event => normalizeTutorText(event.title || '').includes(subjectKey)) || null;
    const recent = (workspace.recent || []).find(item => normalizeTutorText(item.text).includes(subjectKey));

    return {
        tasks,
        pendingTasks,
        completedTasks,
        grades,
        resources,
        events,
        progress,
        average,
        nextEvent,
        recentText: recent ? recent.text : (subject.createdAt ? 'Materia creada por el estudiante.' : 'Sin actividad registrada.')
    };
}

function getSubjectIconMarkup(subject) {
    const storedIcon = String(subject.icon || '').trim();
    const iconValue = isKnownSubjectIcon(storedIcon) ? storedIcon : 'book-blue';
    const iconName = getSubjectVisualIconName(iconValue);
    return `<span class="subject-icon subject-symbol subject-icon-${escapeHTML(normalizeSubjectIcon(iconValue))}" aria-hidden="true">${subjectIconSvg(iconName)}</span>`;
}

function ensureSubjectsToolbar(grid) {
    const section = document.getElementById('subjects');
    if (!section || section.querySelector('.subjects-toolbar')) return;
    grid.insertAdjacentHTML('beforebegin', `
        <div class="subjects-toolbar">
            <label class="subjects-search">
                <span>Buscar</span>
                <input type="search" id="subject-search" placeholder="Buscar materia..." value="${escapeHTML(subjectFilterText)}">
            </label>
            <label class="subjects-sort">
                <span>Ordenar por</span>
                <select id="subject-sort">
                    <option value="name" ${subjectSortMode === 'name' ? 'selected' : ''}>Nombre</option>
                    <option value="progress" ${subjectSortMode === 'progress' ? 'selected' : ''}>Progreso</option>
                    <option value="average" ${subjectSortMode === 'average' ? 'selected' : ''}>Mejor promedio</option>
                    <option value="tasks" ${subjectSortMode === 'tasks' ? 'selected' : ''}>Más tareas</option>
                </select>
            </label>
        </div>
    `);
}

function bindSubjectsToolbar() {
    const search = document.getElementById('subject-search');
    const sort = document.getElementById('subject-sort');
    if (search && !search.dataset.bound) {
        search.dataset.bound = 'true';
        search.addEventListener('input', event => {
            subjectFilterText = event.target.value;
            renderSubjects(loadWorkspace());
        });
    }
    if (sort && !sort.dataset.bound) {
        sort.dataset.bound = 'true';
        sort.addEventListener('change', event => {
            subjectSortMode = event.target.value;
            renderSubjects(loadWorkspace());
        });
    }
}

function sortSubjectsForView(subjects, workspace) {
    return [...subjects].sort((a, b) => {
        const metricsA = getSubjectMetrics(workspace, a);
        const metricsB = getSubjectMetrics(workspace, b);
        if (subjectSortMode === 'progress') return metricsB.progress - metricsA.progress;
        if (subjectSortMode === 'average') return metricsB.average - metricsA.average;
        if (subjectSortMode === 'tasks') return metricsB.tasks.length - metricsA.tasks.length;
        return a.name.localeCompare(b.name);
    });
}

function renderSubjects(workspace) {
    const grid = document.querySelector('.subjects-grid');
    if (!grid) return;
    ensureSubjectsToolbar(grid);
    const filteredSubjects = sortSubjectsForView(workspace.subjects.filter(subject => normalizeTutorText(subject.name).includes(normalizeTutorText(subjectFilterText))), workspace);

    grid.innerHTML = workspace.subjects.length ? (filteredSubjects.length ? filteredSubjects.map(subject => {
        const metrics = getSubjectMetrics(workspace, subject);
        const color = subjectColorMap[subject.color] || subjectColorMap.Morado;
        return `
            <div class="subject-card subject-custom ac-colored-card subject-space-card" style="--subject-color:${color}">
                <div class="subject-orbit" aria-hidden="true"></div>
                <div class="subject-header">
                    <div class="subject-title">
                        ${getSubjectIconMarkup(subject)}
                        <div>
                            <h3>${escapeHTML(subject.name)}</h3>
                            <p>${escapeHTML(subject.description || 'Espacio académico personalizado')}</p>
                        </div>
                    </div>
                    <span class="subject-chip">${escapeHTML(subject.color || 'Morado')}</span>
                </div>
                <div class="subject-progress-block">
                    <div><span>Progreso</span><strong>${metrics.progress}%</strong></div>
                    <div class="progress-bar"><div class="progress-fill" style="width:${metrics.progress}%; background:linear-gradient(90deg, ${color}, #49ccf9)"></div></div>
                </div>
                <div class="subject-metric-grid">
                    <div><span>Pendientes</span><strong>${metrics.pendingTasks.length}</strong></div>
                    <div><span>Completadas</span><strong>${metrics.completedTasks.length}</strong></div>
                    <div><span>Promedio</span><strong>${metrics.average ? metrics.average.toFixed(2) : '--'}</strong></div>
                    <div><span>Apuntes</span><strong>${metrics.resources.length}</strong></div>
                </div>
                <div class="subject-card-footer">
                    <p><strong>Próxima entrega:</strong> ${metrics.nextEvent ? escapeHTML(`${metrics.nextEvent.title} - ${metrics.nextEvent.date || metrics.nextEvent.day || 'Sin fecha'}`) : 'Sin entregas programadas'}</p>
                    <p><strong>Ultima actividad:</strong> ${escapeHTML(metrics.recentText)}</p>
                </div>
                <div class="card-actions">
                    <button class="btn-primary btn-small" data-subject-open="${escapeHTML(subject.id)}">Abrir materia</button>
                    <button class="btn-secondary btn-small" data-subject-edit="${escapeHTML(subject.id)}">Editar</button>
                    <button class="btn-danger btn-small" data-subject-delete="${escapeHTML(subject.id)}">Eliminar</button>
                </div>
            </div>
        `;
    }).join('') : emptyStateHTML('No se encontraron materias con esa búsqueda.', 'Limpiar búsqueda', "clearSubjectSearch()")) : emptyStateHTML('No tienes materias todavía. Organiza tu aprendizaje creando tu primera materia.', '+ Crear materia', 'addSubjectUI()');

    bindSubjectsToolbar();
    grid.querySelectorAll('[data-subject-open]').forEach(button => button.addEventListener('click', () => openSubjectDetails(button.dataset.subjectOpen)));
    grid.querySelectorAll('[data-subject-edit]').forEach(button => button.addEventListener('click', () => openSubjectForm(button.dataset.subjectEdit)));
    grid.querySelectorAll('[data-subject-delete]').forEach(button => button.addEventListener('click', () => deleteSubject(button.dataset.subjectDelete)));
}

function clearSubjectSearch() {
    subjectFilterText = '';
    const search = document.getElementById('subject-search');
    if (search) search.value = '';
    renderSubjects(loadWorkspace());
}

function openSubjectDetails(subjectId) {
    const workspace = loadWorkspace();
    const subject = workspace.subjects.find(item => item.id === subjectId);
    if (!subject) return;
    const metrics = getSubjectMetrics(workspace, subject);
    const color = getAcademicColorValue(subject.color);
    const modal = document.createElement('div');
    modal.className = 'quick-modal subject-detail-modal';
    modal.innerHTML = `
        <div class="quick-modal-card subject-detail-card" style="${getAcademicCardStyle(color)}" role="dialog" aria-modal="true" aria-label="Detalle de ${escapeHTML(subject.name)}">
            ${neonLinesHTML()}
            <button class="quick-modal-close" type="button" aria-label="Cerrar">x</button>
            <div class="subject-detail-hero">
                ${getSubjectIconMarkup(subject)}
                <div>
                    <span class="subject-chip">${escapeHTML(subject.color || 'Morado')}</span>
                    <h3>${escapeHTML(subject.name)}</h3>
                    <p>${escapeHTML(subject.goal || subject.description || 'Espacio de estudio de la materia.')}</p>
                </div>
            </div>
            <div class="subject-detail-stats">
                <div><span>Progreso</span><strong>${metrics.progress}%</strong></div>
                <div><span>Pendientes</span><strong>${metrics.pendingTasks.length}</strong></div>
                <div><span>Completadas</span><strong>${metrics.completedTasks.length}</strong></div>
                <div><span>Promedio</span><strong>${metrics.average ? metrics.average.toFixed(2) : '--'}</strong></div>
            </div>
            <div class="subject-detail-columns">
                <section>
                    <h4>Tareas</h4>
                    ${metrics.tasks.length ? metrics.tasks.slice(0, 5).map(task => `<p><strong>${escapeHTML(task.title)}</strong><span>${escapeHTML(getTaskStatusLabel(task.status))} - ${escapeHTML(task.due || 'Sin fecha')}</span></p>`).join('') : '<p class="muted-panel">Sin tareas relacionadas.</p>'}
                </section>
                <section>
                    <h4>Calificaciónes</h4>
                    ${metrics.grades.length ? metrics.grades.slice(0, 5).map(grade => `<p><strong>${escapeHTML(grade.activity || 'Actividad')}</strong><span>${escapeHTML(String(grade.value || '--'))}</span></p>`).join('') : '<p class="muted-panel">Sin calificaciones registradas.</p>'}
                </section>
                <section>
                    <h4>Mochila</h4>
                    ${metrics.resources.length ? metrics.resources.slice(0, 5).map(resource => `<p><strong>${escapeHTML(resource.title)}</strong><span>${escapeHTML(resource.fileName || 'PDF simulado')}</span></p>`).join('') : '<p class="muted-panel">Sin apuntes de esta materia.</p>'}
                </section>
                <section>
                    <h4>Actividad</h4>
                    <p><strong>Ultimo movimiento</strong><span>${escapeHTML(metrics.recentText)}</span></p>
                    <p><strong>Próximo evento</strong><span>${metrics.nextEvent ? escapeHTML(metrics.nextEvent.title) : 'Sin eventos programados'}</span></p>
                </section>
            </div>
        </div>
    `;
    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.classList.contains('quick-modal-close')) modal.remove();
    });
    document.body.appendChild(modal);
}

function renderBackpack(workspace) {
    const section = document.getElementById('backpack');
    const container = document.querySelector('.backpack-container');
    if (!section || !container) return;

    const header = section.querySelector('.section-header');
    if (header && !header.querySelector('[data-action="add-resource"]')) {
        header.insertAdjacentHTML('beforeend', '<button class="btn-primary btn-small" data-action="add-resource" onclick="addResourceUI()">+ Subir PDF simulado</button>');
    }

    container.innerHTML = workspace.resources.length ? workspace.resources.map(resource => {
        const description = resource.description || resource.content || 'Sin descripción';
        const shortDescription = description.length > 130 ? `${description.slice(0, 130)}...` : description;
        return `
            <div class="resource-card">
                <div class="resource-top">
                    ${appIconHTML('file', 'resource-icon resource-pdf-icon pdf-icon material-icon')}
                    <div class="resource-info">
                        <h4>${escapeHTML(resource.title)}</h4>
                        <p class="resource-type">${escapeHTML(resource.subject)} - ${escapeHTML(resource.fileName || 'PDF simulado')}</p>
                    </div>
                </div>
                <p class="resource-date">${escapeHTML(shortDescription)}</p>
                <div class="resource-actions resource-actions-grid">
                    <button class="btn-secondary btn-small" data-resource-view="${escapeHTML(resource.id)}">Ver</button>
                    <button class="btn-secondary btn-small" data-resource-ai="${escapeHTML(resource.id)}">Preguntar a la IA</button>
                    <button class="btn-secondary btn-small" data-resource-practice="${escapeHTML(resource.id)}">Practicar con PDF</button>
                    <button class="btn-secondary btn-small" data-resource-edit="${escapeHTML(resource.id)}">Editar</button>
                    <button class="btn-danger btn-small" data-resource-delete="${escapeHTML(resource.id)}">Eliminar</button>
                </div>
            </div>
        `;
    }).join('') : emptyStateHTML('No has subido apuntes todavía.', 'Subir primer PDF', 'addResourceUI()');

    container.querySelectorAll('[data-resource-view]').forEach(button => button.addEventListener('click', () => viewResource(button.dataset.resourceView)));
    container.querySelectorAll('[data-resource-ai]').forEach(button => button.addEventListener('click', () => askAIAboutResource(button.dataset.resourceAi)));
    container.querySelectorAll('[data-resource-practice]').forEach(button => button.addEventListener('click', () => practiceWithResource(button.dataset.resourcePractice)));
    container.querySelectorAll('[data-resource-edit]').forEach(button => button.addEventListener('click', () => openResourceForm(button.dataset.resourceEdit)));
    container.querySelectorAll('[data-resource-delete]').forEach(button => button.addEventListener('click', () => deleteResource(button.dataset.resourceDelete)));
}

function renderProgress(workspace) {
    const container = document.querySelector('.progress-container');
    if (!container) return;

    const xp = workspace.xp || 0;
    const level = getLevel(xp);
    const xpPerLevel = 250;
    const xpCurrent = xp % xpPerLevel;
    const xpToNext = xpPerLevel - xpCurrent;
    const xpProgress = Math.min(100, (xpCurrent / xpPerLevel) * 100);
    const completedTasks = workspace.tasks.filter(task => task.status === 'completed').length;
    const attendancePositive = workspace.attendance.filter(item => isAttendancePositive(item.status)).length;
    const average = getAverageGrade(workspace);
    const achievements = [
        { name: 'Primera materia', detail: 'Crea tu primera clase', icon: 'subject', unlocked: workspace.subjects.length > 0 },
        { name: 'Primera tarea', detail: 'Agrega un pendiente', icon: 'task', unlocked: workspace.tasks.length > 0 },
        { name: 'Tarea completada', detail: 'Marca una tarea como lista', icon: 'done', unlocked: completedTasks > 0 },
        { name: 'Primer apunte', detail: 'Sube un PDF o recurso', icon: 'note', unlocked: workspace.resources.length > 0 },
        { name: 'Uso de Tutor', detail: 'Pregunta con un apunte', icon: 'ai', unlocked: workspace.resources.some(resource => resource.usedAI) },
        { name: 'Primera racha', detail: 'Registra tu primer día activo', icon: 'streak', unlocked: (workspace.streak || 0) > 0 },
        { name: '7 días de racha', detail: 'Mantente constante', icon: 'streak', unlocked: (workspace.streak || 0) >= 7 },
        { name: 'Nivel 5 alcanzado', detail: 'Acumula suficiente XP', icon: 'level', unlocked: level >= 5 },
        { name: 'Estudiante constante', detail: 'Registra asistencia', icon: 'constant', unlocked: attendancePositive >= 5 },
        { name: 'Buen promedio', detail: 'Alcanza 8.00 o más', icon: 'average', unlocked: average >= 8 },
        { name: 'Primer PDF', detail: 'Guarda tu primer recurso', icon: 'pdf', unlocked: workspace.resources.length > 0 }
    ];
    const unlocked = achievements.filter(item => item.unlocked).length;
    const pathLevels = [1, 2, 3, 4, 5];

    container.innerHTML = `
        <section class="progress-level-hero" aria-label="Tu progreso actual">
            <div class="progress-level-copy">
                <span class="progress-level-eyebrow">Camino académico</span>
                <h2>Nivel ${level}</h2>
                <p>${xp ? 'Estás cerca del siguiente nivel.' : 'Completa actividades para desbloquear logros.'}</p>
                <div class="progress-level-xp">
                    <span>${xp} XP acumulado</span>
                    <span>${xpToNext} XP para nivel ${level + 1}</span>
                </div>
                <div class="progress-level-track" role="progressbar" aria-label="Progreso de XP" aria-valuemin="0" aria-valuemax="${xpPerLevel}" aria-valuenow="${xpCurrent}">
                    <div class="progress-level-fill" style="width:${xpProgress}%"></div>
                </div>
                <small>${xpCurrent}/${xpPerLevel} XP en este nivel</small>
            </div>
            <div class="progress-radial ${xpProgress === 0 ? 'is-empty' : ''}" style="--progress-percent:${xpProgress}" role="img" aria-label="Nivel ${level}: ${Number(xpProgress.toFixed(1))}% de avance">
                <svg viewBox="0 0 168 168" aria-hidden="true" focusable="false">
                    <defs><linearGradient id="progress-ring-gradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="var(--pr-fill-start)"></stop><stop offset="100%" stop-color="var(--pr-fill-end)"></stop></linearGradient></defs>
                    <circle class="progress-radial-track" cx="84" cy="84" r="72"></circle>
                    <circle class="progress-radial-ring" cx="84" cy="84" r="72" pathLength="100"></circle>
                </svg>
                <div class="progress-radial-label" aria-hidden="true">
                    <span>Nivel actual</span>
                    <strong>${level}</strong>
                    <small>${Number(xpProgress.toFixed(1))}% del nivel</small>
                </div>
            </div>
        </section>

        <section class="progress-personal-stats" aria-label="Estadísticas personales">
          <div class="progress-primary-metrics">
            ${progressStatCard('streak', 'Racha actual', `${workspace.streak || 0}`, 'días activos')}
            ${progressStatCard('trophy', 'Logros desbloqueados', `${unlocked}/${achievements.length}`, 'insignias premium')}
            ${progressStatCard('status', 'Estado', xp ? 'En progreso' : 'Inicial', xp ? 'sigue avanzando' : 'empieza desde cero')}
          </div>
          <div class="progress-activity-metrics">
            ${progressStatCard('activity', 'Actividad académica', workspace.subjects.length + workspace.tasks.length + workspace.resources.length, 'acciones registradas')}
            ${progressStatCard('tasks', 'Tareas completadas', completedTasks, 'retos terminados')}
          </div>
        </section>

        <section class="progress-journey" aria-label="Camino del estudiante">
            <header class="progress-panel-heading">
                <div><h3>Camino del estudiante</h3><p>Avanza por niveles mientras usas AC Edunity.</p></div>
                <span class="progress-panel-counter">Nivel actual <strong>${level}</strong></span>
            </header>
            <ol class="progress-journey-list">
                ${pathLevels.map(pathLevel => `
                    <li class="progress-journey-step ${level >= pathLevel ? 'is-reached' : ''} ${level === pathLevel ? 'is-current' : ''}" ${level === pathLevel ? 'aria-current="step"' : ''}>
                        <span class="progress-journey-node">${pathLevel}${level > pathLevel ? `<span class="progress-journey-check" aria-hidden="true">${achievementIconSvg('done')}</span>` : ''}</span>
                        <div class="progress-journey-caption"><strong>Nivel ${pathLevel}</strong><small>${level === pathLevel ? 'Actual' : level > pathLevel ? 'Alcanzado' : 'Por alcanzar'}</small></div>
                    </li>
                `).join('')}
            </ol>
        </section>

        ${xp ? '' : emptyStateHTML({ icon: 'trend', title: 'Tu progreso empieza aquí', description: 'Completa actividades para avanzar de nivel y desbloquear logros.', variant: 'embedded' })}

        <section class="progress-collection" aria-label="Colección de logros">
            <header class="progress-panel-heading">
                <div><h3>Logros desbloqueados</h3><p>Insignias que reflejan tu avance real dentro de la plataforma.</p></div>
                <span class="progress-panel-counter"><strong>${unlocked}/${achievements.length}</strong></span>
            </header>
            <div class="progress-reward-grid">
                ${achievements.map(item => `
                    <article class="progress-reward ${item.unlocked ? 'is-unlocked' : 'is-locked'}" data-kind="${escapeHTML(item.icon)}">
                        <span class="progress-reward-medal" aria-hidden="true">${achievementIconSvg(item.icon)}</span>
                        <h4>${escapeHTML(item.name)}</h4>
                        <p>${escapeHTML(item.detail)}</p>
                        <span class="progress-reward-state"><span aria-hidden="true">${achievementIconSvg(item.unlocked ? 'done' : 'lock')}</span>${item.unlocked ? 'Desbloqueado' : 'Bloqueado'}</span>
                    </article>
                `).join('')}
            </div>
        </section>
    `;
}

function progressStatIconSvg(type) {
    const icons = {
        streak: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13 2.8c.35 2.35-.45 3.9-2.25 5.25C8.55 9.7 7 11.8 7 14.5a5.5 5.5 0 0 0 11 0c0-3.15-1.8-5.55-4.1-7.6.05 1.6-.5 2.85-1.65 3.8"></path><path d="M10.3 17.05c0-1.25.75-2.2 2.05-3.15 1.05 1.05 1.65 2 1.65 3.1a1.85 1.85 0 0 1-3.7.05Z"></path></svg>`,
        trophy: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 4h8v4a4 4 0 0 1-8 0V4Z"></path><path d="M8 6H5v1a4 4 0 0 0 4 4"></path><path d="M16 6h3v1a4 4 0 0 1-4 4"></path><path d="M12 12v4"></path><path d="M9 20h6"></path><path d="M10 16h4v4h-4"></path></svg>`,
        status: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 17 9 12l3 3 7-8"></path><path d="M14 7h5v5"></path></svg>`,
        activity: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 19V9"></path><path d="M10 19V5"></path><path d="M16 19v-7"></path><path d="M22 19V8"></path><path d="M2 19h20"></path></svg>`,
        tasks: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"></circle><path d="m8 12 2.7 2.7L16.5 9"></path></svg>`
    };

    return icons[type] || icons.status;
}

function progressStatCard(type, label, value, detail) {
    return `
        <article class="progress-metric metric-${escapeHTML(type)}">
            <span class="progress-metric-icon" aria-hidden="true">${progressStatIconSvg(type)}</span>
            <div>
                <span class="progress-metric-label">${escapeHTML(label)}</span>
                <strong class="progress-metric-value">${escapeHTML(value)}</strong>
                <small>${escapeHTML(detail)}</small>
            </div>
        </article>
    `;
}
function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        if (!file || !file.name) {
            resolve('');
            return;
        }

        const reader = new FileReader();
        reader.onload = () => resolve(reader.result || '');
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

function openResourceForm(resourceId = null) {
    const workspace = loadWorkspace();
    const resource = workspace.resources.find(item => item.id === resourceId);
    openQuickForm({
        title: resource ? 'Editar recurso' : 'Subir PDF',
        submitLabel: resource ? 'Actualizar recurso' : 'Guardar recurso',
        closeOnlyAfterSuccess: true,
        fields: [
            { name: 'title', label: 'Título del recurso', value: resource?.title || '', placeholder: 'Ej: Guía de estudio' },
            { name: 'subject', label: 'Materia', type: 'select', options: getSubjectOptions(workspace), value: resource?.subject || '' },
            { name: 'description', label: 'Descripción corta', type: 'textarea', value: resource?.description || resource?.content || '', placeholder: 'Describe de qué trata el PDF' },
            { name: 'tag', label: 'Etiqueta', type: 'select', options: ['Apunte', 'Guía', 'Informe', 'Proyecto', 'Tarea'], value: resource?.tag || 'Apunte' },
            { name: 'file', label: 'Archivo PDF', type: 'file', accept: '.pdf,application/pdf', required: !resource }
        ],
        onSubmit: async values => {
            const fresh = loadWorkspace();
            const subject = findSubjectByName(fresh, values.subject);
            const uploadedFile = values.file && values.file.name ? values.file : null;
            const fileName = uploadedFile?.name || resource?.fileName || `${values.title.trim()}.pdf`;
            let fileDataUrl = resource?.fileDataUrl || '';

            try {
                // Futuro: reemplazar este DataURL local por subida a Google Drive o Supabase Storage.
                if (uploadedFile) fileDataUrl = await readFileAsDataUrl(uploadedFile);
            } catch (error) {
                notify('No se pudo leer el PDF. Intenta subirlo otra vez.', 'error');
                return;
            }

            let savedResourceId = resourceId;
            const payload = {
                title: values.title.trim(),
                subject: values.subject,
                fileName,
                fileDataUrl,
                fileMime: uploadedFile?.type || resource?.fileMime || 'application/pdf',
                description: values.description.trim(),
                content: values.description.trim(),
                type: 'PDF',
                tag: values.tag || 'Apunte',
                uploadedAt: resource?.uploadedAt || new Date().toISOString()
            };

            try {
                const user = await getCurrentSupabaseUser();
                const resourceData = {
                    user_id: user.id,
                    subject_id: subject?.id || null,
                    title: payload.title,
                    file_name: payload.fileName,
                    file_url: payload.fileDataUrl || payload.fileUrl || null,
                    description: payload.description
                };
                // A metadata-only resource has not downloaded its stored PDF.
                // Updating its title/description must never overwrite that file.
                if (resourceId && !uploadedFile && resource?.fileLoaded === false) delete resourceData.file_url;
                console.log("[RESOURCES] insertando recurso", resourceData);

                if (resourceId) {
                    const { data, error } = await academicTable('resources')
                        .update(resourceData)
                        .eq('id', resourceId)
                        .eq('user_id', user.id)
                        .select()
                        .single();

                    if (error) {
                        logSupabaseError('resources update', error);
                        throw error;
                    }
                    replaceWorkspaceItem('resources', mapSavedResourceRow(data));
                    pushRecentMessage(`Editaste el recurso ${payload.title}.`);
                } else {
                    const { data, error } = await academicTable('resources')
                        .insert(resourceData)
                        .select()
                        .single();

                    if (error) {
                        logSupabaseError('resources insert', error);
                        throw error;
                    }
                    savedResourceId = data?.id || '';
                    replaceWorkspaceItem('resources', mapSavedResourceRow(data));
                    updateProfileProgress(20, { bumpStreak: true }).catch(error => logSupabaseError('resource profile progress', error));
                    pushRecentMessage(`Subiste el PDF ${payload.title}.`);
                }
            } catch (error) {
                notify(error.message || 'No se pudo guardar el recurso en Supabase.', 'error');
                return false;
            }

            refreshResourceViews();
            if (!resourceId) refreshActivityAfterSourceMutation(savedResourceId, 'resource_added').catch(error => logSupabaseError('resource activity refresh', error));
            notify(resourceId ? 'Recurso actualizado.' : 'PDF guardado correctamente.', 'success');
            return true;
        }
    });
}

function getResourceSubject(workspace, resource) {
    return workspace.subjects.find(subject => subject.name === resource.subject) || null;
}

function getResourceColor(workspace, resource) {
    const subject = getResourceSubject(workspace, resource);
    return subjectColorMap[subject?.color] || subjectColorMap[resource.color] || '#49ccf9';
}

function formatResourceDate(dateValue) {
    if (!dateValue) return 'Sin fecha';
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return 'Sin fecha';
    return date.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getRelativeResourceDate(dateValue) {
    if (!dateValue) return 'Recien agregado';
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return 'Recien agregado';
    const diffDays = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
    if (diffDays === 0) return 'Hoy';
    if (diffDays === 1) return 'Hace 1 día';
    return `Hace ${diffDays} días`;
}

function getResourceStatus(resource) {
    if (resource.usedAI) return { label: 'Usado con Tutor', className: 'used' };
    const uploaded = new Date(resource.uploadedAt || 0).getTime();
    if (uploaded && Date.now() - uploaded < 3 * 86400000) return { label: 'Nuevo', className: 'new' };
    return { label: 'Pendiente de repasar', className: 'pending' };
}

function ensureBackpackToolbar(section, workspace) {
    if (!section || section.querySelector('.backpack-toolbar')) return;
    const header = section.querySelector('.section-header');
    if (!header) return;

    const subjectOptions = ['<option value="all">Todas las materias</option>']
        .concat(workspace.subjects.map(subject => `<option value="${escapeHTML(subject.name)}">${escapeHTML(subject.name)}</option>`))
        .join('');

    header.insertAdjacentHTML('afterend', `
        <div class="backpack-toolbar bp-toolbar">
            <label class="backpack-search">
                <span>Buscar recurso</span>
                <input type="search" id="backpack-search" placeholder="Buscar PDF, apunte o proyecto..." value="${escapeHTML(backpackFilterText)}">
            </label>
            <label>
                <span>Materia</span>
                <select id="backpack-subject-filter">${subjectOptions}</select>
            </label>
            <label>
                <span>Tipo</span>
                <select id="backpack-type-filter">
                    <option value="all">Todos los tipos</option>
                    <option value="PDF">PDF</option>
                    <option value="Apunte">Apunte</option>
                    <option value="Guia">Guía</option>
                    <option value="Informe">Informe</option>
                    <option value="Proyecto">Proyecto</option>
                    <option value="Tarea">Tarea</option>
                </select>
            </label>
            <label>
                <span>Ordenar</span>
                <select id="backpack-sort">
                    <option value="recent">Más reciente</option>
                    <option value="oldest">Más antiguo</option>
                    <option value="subject">Materia</option>
                    <option value="title">Título</option>
                </select>
            </label>
            <button class="btn-primary btn-small" type="button" onclick="addResourceUI()">+ Subir PDF</button>
        </div>
    `);
}

function bindBackpackToolbar() {
    const search = document.getElementById('backpack-search');
    const subject = document.getElementById('backpack-subject-filter');
    const type = document.getElementById('backpack-type-filter');
    const sort = document.getElementById('backpack-sort');

    if (subject) subject.value = backpackSubjectFilter;
    if (type) type.value = backpackTypeFilter;
    if (sort) sort.value = backpackSortMode;

    if (search && !search.dataset.bound) {
        search.dataset.bound = 'true';
        search.addEventListener('input', event => {
            backpackFilterText = event.target.value;
            renderBackpack(loadWorkspace());
        });
    }
    if (subject && !subject.dataset.bound) {
        subject.dataset.bound = 'true';
        subject.addEventListener('change', event => {
            backpackSubjectFilter = event.target.value;
            renderBackpack(loadWorkspace());
        });
    }
    if (type && !type.dataset.bound) {
        type.dataset.bound = 'true';
        type.addEventListener('change', event => {
            backpackTypeFilter = event.target.value;
            renderBackpack(loadWorkspace());
        });
    }
    if (sort && !sort.dataset.bound) {
        sort.dataset.bound = 'true';
        sort.addEventListener('change', event => {
            backpackSortMode = event.target.value;
            renderBackpack(loadWorkspace());
        });
    }
}

function getBackpackResourcesForView(workspace) {
    const query = normalizeTutorText(backpackFilterText);
    return [...workspace.resources]
        .filter(resource => {
            const haystack = normalizeTutorText(`${resource.title || ''} ${resource.subject || ''} ${resource.fileName || ''} ${resource.description || ''} ${resource.tag || ''}`);
            const type = resource.tag || resource.type || 'PDF';
            const matchesSearch = !query || haystack.includes(query);
            const matchesSubject = backpackSubjectFilter === 'all' || resource.subject === backpackSubjectFilter;
            const matchesType = backpackTypeFilter === 'all' || resource.type === backpackTypeFilter || type === backpackTypeFilter;
            return matchesSearch && matchesSubject && matchesType;
        })
        .sort((a, b) => {
            if (backpackSortMode === 'oldest') return new Date(a.uploadedAt || 0) - new Date(b.uploadedAt || 0);
            if (backpackSortMode === 'subject') return String(a.subject || '').localeCompare(String(b.subject || ''));
            if (backpackSortMode === 'title') return String(a.title || '').localeCompare(String(b.title || ''));
            return new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0);
        });
}

function backpackCardIcon(name) {
    const paths = {
        view: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
        tutor: '<rect x="5" y="7" width="14" height="11" rx="4"/><path d="M12 7V4m-2.5 11h5M3 11v3m18-3v3"/><circle cx="9" cy="12" r=".8"/><circle cx="15" cy="12" r=".8"/>',
        edit: '<path d="m4 20 4.5-1L20 7.5 16.5 4 5 15.5 4 20Zm10-13 3.5 3.5"/>',
        delete: '<path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/>',
        file: '<path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6M9 16h4"/>'
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || paths.file}</svg>`;
}

function renderBackpack(workspace) {
    const section = document.getElementById('backpack');
    const container = document.querySelector('.backpack-container');
    if (!section || !container) return;

    const searchHadFocus = document.activeElement?.id === 'backpack-search';
    const searchSelection = searchHadFocus ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;

    const header = section.querySelector('.section-header');
    if (header) {
        header.innerHTML = `
            <div>
                <h1>Mochila Digital</h1>
                <p class="subtitle">Biblioteca digital conectada con tus materias y Tutor.</p>
            </div>
        `;
    }
    section.querySelector('.backpack-toolbar')?.remove();
    ensureBackpackToolbar(section, workspace);
    bindBackpackToolbar();

    const resources = getBackpackResourcesForView(workspace);
    container.innerHTML = workspace.resources.length ? (resources.length ? resources.map(resource => {
        const description = resource.description || resource.content || 'Sin descripción';
        const shortDescription = description.length > 120 ? `${description.slice(0, 120)}...` : description;
        const color = getAcademicColorValue(getResourceColor(workspace, resource));
        const status = getResourceStatus(resource);
        const uploadedAt = resource.uploadedAt || resource.createdAt || new Date().toISOString();
        const readOnly = academicYearManager.state.historical;
        return `
            <article class="bp-resource-card" style="${getAcademicCardStyle(color)}">
                <div class="bp-card-header">
                    <span class="bp-file-icon">${backpackCardIcon('file')}</span>
                    <div class="bp-card-heading">
                        <h4>${escapeHTML(resource.title)}</h4>
                        <p class="bp-file-name">${escapeHTML(resource.fileName || 'PDF')}</p>
                    </div>
                </div>
                <div class="bp-card-labels">
                    <span class="bp-subject">${escapeHTML(resource.subject || 'General')}</span>
                    <span class="bp-status" data-state="${escapeHTML(status.className)}">${escapeHTML(status.label)}</span>
                </div>
                <div class="bp-description">
                    <p>${escapeHTML(shortDescription)}</p>
                    ${description.length > 120 ? `<details><summary>Ver descripción completa</summary><p>${escapeHTML(description)}</p></details>` : ''}
                </div>
                <div class="bp-card-footer">
                    <div class="bp-card-facts">
                        <span class="bp-resource-kind">${escapeHTML(resource.tag || resource.type || 'PDF')}</span>
                        <span>Subido el: ${escapeHTML(formatResourceDate(uploadedAt))}</span>
                        <span>${escapeHTML(getRelativeResourceDate(uploadedAt))}</span>
                    </div>
                    <div class="bp-card-actions">
                        <button class="bp-card-action" type="button" data-resource-view="${escapeHTML(resource.id)}" aria-label="Ver recurso" data-tooltip="Ver recurso">${backpackCardIcon('view')}</button>
                        <button class="bp-card-action bp-card-action--tutor" type="button" data-resource-ai="${escapeHTML(resource.id)}" aria-label="Preguntar a Tutor" data-tooltip="Preguntar a Tutor">${backpackCardIcon('tutor')}</button>
                        <button class="bp-card-action" type="button" data-resource-edit="${escapeHTML(resource.id)}" aria-label="Editar" data-tooltip="Editar" ${readOnly ? 'disabled' : ''}>${backpackCardIcon('edit')}</button>
                        <button class="bp-card-action bp-card-action--delete" type="button" data-resource-delete="${escapeHTML(resource.id)}" aria-label="Eliminar" data-tooltip="Eliminar" ${readOnly ? 'disabled' : ''}>${backpackCardIcon('delete')}</button>
                    </div>
                </div>
            </article>
        `;
    }).join('') : emptyStateHTML('No encontramos recursos con esos filtros.', 'Limpiar búsqueda', 'resetBackpackFilters()')) : emptyStateHTML({ icon: 'file', title: 'Tu mochila está vacía', description: 'Guarda tu primer recurso de estudio y ten tus materiales siempre a mano.', kind: 'initial', primaryAction: { label: 'Subir PDF', action: 'addResourceUI()' } });

    container.querySelectorAll('[data-resource-view]').forEach(button => button.addEventListener('click', () => viewResource(button.dataset.resourceView)));
    container.querySelectorAll('[data-resource-ai]').forEach(button => button.addEventListener('click', () => askAIAboutResource(button.dataset.resourceAi)));
    container.querySelectorAll('[data-resource-edit]').forEach(button => button.addEventListener('click', () => openResourceForm(button.dataset.resourceEdit)));
    container.querySelectorAll('[data-resource-delete]').forEach(button => button.addEventListener('click', () => openResourceDeleteDialog(button.dataset.resourceDelete, button)));
    if (searchHadFocus) {
        const search = document.getElementById('backpack-search');
        search?.focus({ preventScroll: true });
        if (search && searchSelection?.every(Number.isInteger)) search.setSelectionRange(...searchSelection);
    }
}

function openResourceDeleteDialog(resourceId, triggerElement = null) {
    const resource = loadWorkspace().resources.find(item => item.id === resourceId);
    if (!resource || academicYearManager.state.historical || document.querySelector('.task-delete-modal')) return;
    const ownerId = currentUser?.id;
    const scope = academicYearManager.scope();
    // Reuse the proven Task confirmation surface, animations and keyboard pattern.
    const modal = document.createElement('div');
    modal.className = 'quick-modal task-delete-modal resource-delete-modal';
    modal.innerHTML = `
        <div class="quick-modal-card task-delete-card" role="dialog" aria-modal="true" aria-labelledby="resource-delete-title" aria-describedby="resource-delete-description resource-delete-name" tabindex="-1">
            <span class="task-delete-icon">${backpackCardIcon('delete')}</span>
            <h3 id="resource-delete-title">¿Seguro que quieres eliminar este recurso?</h3>
            <p id="resource-delete-description">Esta acción eliminará el recurso seleccionado y no se podrá deshacer.</p>
            <strong id="resource-delete-name">${escapeHTML(resource.title)}</strong>
            <p class="task-delete-error" role="alert" hidden></p>
            <div class="task-delete-actions">
                <button class="btn-secondary" type="button" data-cancel-resource-delete>Cancelar</button>
                <button class="btn-danger" type="button" data-confirm-resource-delete>Eliminar recurso</button>
            </div>
        </div>`;
    const card = modal.querySelector('[role="dialog"]');
    const cancel = modal.querySelector('[data-cancel-resource-delete]');
    const confirm = modal.querySelector('[data-confirm-resource-delete]');
    const errorText = modal.querySelector('.task-delete-error');
    let busy = false, closing = false;
    const close = (deleted = false) => {
        if (closing) return;
        closing = true;
        document.removeEventListener('keydown', handleKeydown);
        modal.classList.add('is-closing');
        const animations = modal.getAnimations?.({ subtree: true }) || [];
        void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
            modal.remove();
            const target = !deleted && triggerElement?.isConnected ? triggerElement : document.getElementById('backpack-search');
            target?.focus({ preventScroll: true });
        });
    };
    const handleKeydown = event => {
        if (closing) return;
        if (event.key === 'Escape') { event.preventDefault(); if (!busy) close(); }
        if (event.key === 'Tab') {
            const buttons = [...modal.querySelectorAll('button:not(:disabled)')];
            const first = buttons[0], last = buttons[buttons.length - 1];
            if (!first) { event.preventDefault(); card.focus(); }
            else if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
        }
    };
    modal.addEventListener('click', event => {
        if (!busy && (event.target === modal || event.target.closest('[data-cancel-resource-delete]'))) close();
    });
    confirm.addEventListener('click', async () => {
        if (busy || closing) return;
        if (currentUser?.id !== ownerId || !academicYearManager.matches(scope) || academicYearManager.state.historical) {
            errorText.textContent = 'La cuenta o el año lectivo cambió. Cierra este aviso y vuelve a abrir el recurso.';
            errorText.hidden = false;
            return;
        }
        busy = true;
        cancel.disabled = confirm.disabled = true;
        confirm.textContent = 'Eliminando…';
        card.setAttribute('aria-busy', 'true');
        errorText.hidden = true;
        try {
            if (await deleteResource(resourceId)) { close(true); return; }
        } catch (_) { /* Keep the confirmation open and preserve a safe retry. */ }
        errorText.textContent = 'No se pudo eliminar el recurso. Tus datos se conservan; inténtalo nuevamente.';
        errorText.hidden = false;
        busy = false;
        cancel.disabled = confirm.disabled = false;
        confirm.textContent = 'Eliminar recurso';
        card.setAttribute('aria-busy', 'false');
        confirm.focus();
    });
    document.body.appendChild(modal);
    document.addEventListener('keydown', handleKeydown);
    cancel.focus();
}

function resetBackpackFilters() {
    backpackFilterText = '';
    backpackSubjectFilter = 'all';
    backpackTypeFilter = 'all';
    backpackSortMode = 'recent';
    renderBackpack(loadWorkspace());
}

function ensureResourceFile(resourceId) {
    const scope = academicYearManager.scope();
    const resource = workspaceState?.resources?.find(item => item.id === resourceId);
    if (!resource || !scope.userId || scope.userId !== currentUser?.id || !scope.yearId) {
        return Promise.reject(new Error('El recurso no está disponible en el año seleccionado.'));
    }
    if (resource.fileLoaded !== false) return Promise.resolve(resource);
    const key = `${scope.userId}:${scope.yearId}:${scope.generation}:${resourceId}`;
    if (resourceFileRequests.has(key)) return resourceFileRequests.get(key);
    const request = measureAppOperation('data requested PDF', async () => {
        const { data, error } = await academicTable('resources').select('id,file_url').eq('id', resourceId).single();
        if (error) throw error;
        if (!academicYearManager.matches(scope) || currentUser?.id !== scope.userId) throw new Error('La cuenta o el año lectivo cambió durante la carga.');
        const current = workspaceState?.resources?.find(item => item.id === resourceId);
        if (!current || data?.id !== resourceId) throw new Error('El recurso ya no está disponible.');
        if (current.fileLoaded !== false) return current; // An intervening edit supplied a newer PDF.
        const loaded = { ...current, fileDataUrl: data.file_url || '', fileUrl: data.file_url || '', fileLoaded: true };
        workspaceState = { ...workspaceState, resources: workspaceState.resources.map(item => item.id === resourceId ? loaded : item) };
        return loaded;
    }).finally(() => resourceFileRequests.delete(key));
    resourceFileRequests.set(key, request);
    return request;
}

function viewResource(resourceId) {
    const resource = loadWorkspace().resources.find(item => item.id === resourceId);
    if (!resource) return;
    if (resource.fileLoaded === false) {
        // Reserve the existing PDF viewer during the click, before asynchronous
        // loading, so browser popup protection does not break the original action.
        const tab = window.open('', '_blank');
        if (tab) {
            tab.document.title = resource.fileName || resource.title || 'PDF';
            tab.document.body.innerHTML = '<p style="font-family: Arial, sans-serif; padding: 24px;">Abriendo PDF...</p>';
        }
        void ensureResourceFile(resourceId).then(loaded => {
            if (!loaded.fileDataUrl) { tab?.close(); viewResource(resourceId); return; }
            openPdfResource(loaded, 'Abriste un PDF desde Mochila Digital.', tab);
        }).catch(error => {
            tab?.close();
            notify(error.message || 'No se pudo abrir el PDF. Intenta nuevamente.', 'error');
        });
        return;
    }
    if (resource.fileDataUrl) {
        openPdfResource(resource, 'Abriste un PDF desde Mochila Digital.');
        return;
    }
    showAIResult(`Vista del recurso: ${resource.title}`, `Materia: ${resource.subject || 'General'}\nArchivo: ${resource.fileName || 'PDF'}\nTipo: ${resource.tag || resource.type || 'PDF'}\n\nDescripción:\n${resource.description || resource.content || 'Sin descripción'}\n\nCuando conectes Google Drive o Supabase Storage, esta vista podra abrir el archivo real desde la nube.`);
}

function createPdfObjectUrl(dataUrl) {
    const encoded = String(dataUrl || '');
    const comma = encoded.indexOf(',');
    if (comma < 0 || !/^data:[^,]*;base64$/i.test(encoded.slice(0, comma))) {
        throw new Error('Invalid PDF data URL');
    }
    const binary = atob(encoded.slice(comma + 1));
    if (!binary.startsWith('%PDF-')) throw new Error('Invalid PDF signature');
    const bytes = [];

    for (let index = 0; index < binary.length; index += 1024) {
        const slice = binary.slice(index, index + 1024);
        const numbers = new Array(slice.length);
        for (let i = 0; i < slice.length; i += 1) {
            numbers[i] = slice.charCodeAt(i);
        }
        bytes.push(new Uint8Array(numbers));
    }

    // Stored metadata must not select an active document type such as HTML.
    return URL.createObjectURL(new Blob(bytes, { type: 'application/pdf' }));
}

function openPdfResource(resource, recentText = 'Abriste un PDF desde Mochila Digital.', existingTab = null) {
    if (existingTab?.closed) return false;
    if (!resource.fileDataUrl) {
        notify('Este recurso no tiene el archivo PDF guardado. Editalo y vuelve a subir el PDF.', 'error');
        return false;
    }

    let pdfUrl = '';
    try {
        pdfUrl = createPdfObjectUrl(resource.fileDataUrl);
    } catch (error) {
        existingTab?.close();
        notify('No se pudo preparar el PDF. Vuelve a subir el archivo.', 'error');
        return false;
    }

    const tab = existingTab || window.open('', '_blank');
    if (tab) {
        tab.document.title = resource.fileName || resource.title || 'PDF';
        tab.document.body.innerHTML = '<p style="font-family: Arial, sans-serif; padding: 24px;">Abriendo PDF...</p>';
        tab.opener = null;
        tab.location.href = pdfUrl;
        markResourceAIUsed(resource.id, recentText);
        notify('PDF abierto en una nueva pestana.', 'success');
        return true;
    }

    const link = document.createElement('a');
    link.href = pdfUrl;
    link.target = '_blank';
    link.rel = 'noopener';
    link.click();
    markResourceAIUsed(resource.id, recentText);
    notify('PDF abierto. Si no aparece, permite ventanas emergentes para esta página.', 'info');
    return true;
}

function askAIAboutResource() {
    navigateTo('ai-assistant');
}

function practiceWithResource(resourceId) {
    const resource = loadWorkspace().resources.find(item => item.id === resourceId);
    if (!resource) return;

    const updated = markResourceAIUsed(resourceId, `Iniciaste práctica con ${resource.title}.`) || resource;
    setAIContextFromResource(updated);
    navigateTo('ai-assistant');
    appendTutorMessage('bot', `Vamos a practicar con tu recurso de ${updated.subject || 'General'}: ${updated.title}.\n\nElige que quieres generar:\n1. Resumen\n2. Preguntas abiertas\n3. Verdadero/falso\n4. Flashcards\n5. Cuestionario\n\nTambien puedes escribir tu propia duda sobre este material.`, 'Tutor');
    notify('Recurso listo para practicar con Tutor.', 'success');
}

function getDisplayStreak(workspace) {
    return currentUser?.email ? Math.max(1, Number(workspace.streak || 0)) : 0;
}

function getCurrentUserProfile() {
    const users = getUsers();
    const stored = currentUser?.email ? users[currentUser.email] || {} : {};
    return {
        name: currentUser?.name || stored.name || 'Estudiante AC',
        role: stored.role || currentUser?.role || 'Estudiante',
        career: stored.career || currentUser?.career || '',
        bio: stored.bio || currentUser?.bio || '',
        interests: stored.interests || currentUser?.interests || '',
        avatarStyle: stored.avatarStyle || currentUser?.avatarStyle || 'initials',
        avatarText: stored.avatarText || currentUser?.avatarText || '',
        createdAt: stored.createdAt || currentUser?.createdAt || '',
        goals: Array.isArray(stored.goals) ? stored.goals : []
    };
}

function saveCurrentUserProfile(profileUpdates) {
    if (!currentUser?.email) return;
    const users = getUsers();
    const previous = users[currentUser.email] || {};
    users[currentUser.email] = { ...previous, ...profileUpdates };
    saveUsers(users);
    currentUser = getPublicUser(currentUser.email, users[currentUser.email]);
    localStorage.setItem('currentUser', JSON.stringify(currentUser));
}

function getProfileInitials(name) {
    return String(name || 'AC')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0].toUpperCase())
        .join('') || 'AC';
}

function getProfileAvatarContent(profile) {
    const avatarValue = String(profile.avatarUrl || profile.avatarText || '').trim();
    const isImageUrl = /^(https?:\/\/|data:image\/)/i.test(avatarValue);

    if ((profile.avatarStyle === 'photo' || profile.avatarStyle === 'custom') && avatarValue && isImageUrl) {
        return `<img src="${escapeHTML(avatarValue)}" alt="Foto de perfil" width="96" height="96" loading="lazy" decoding="async">`;
    }
    if (profile.avatarStyle === 'custom' && avatarValue) return escapeHTML(avatarValue.slice(0, 4));
    if (profile.avatarStyle === 'rocket') return '🚀';
    if (profile.avatarStyle === 'book') return '📚';
    if (profile.avatarStyle === 'code') return '💻';
    if (profile.avatarStyle === 'star') return '⭐';
    return escapeHTML(getProfileInitials(profile.name));
}

function getProfileAchievements(workspace) {
    const completedTasks = workspace.tasks.filter(task => task.status === 'completed').length;
    const level = getLevel(workspace.xp);
    return [
        { name: 'Primera materia', icon: '📚', unlocked: workspace.subjects.length > 0 },
        { name: 'Primera racha', icon: '🔥', unlocked: getDisplayStreak(workspace) > 0 },
        { name: 'Uso de Tutor', icon: '🤖', unlocked: workspace.resources.some(resource => resource.usedAI) },
        { name: 'Primer PDF', icon: '📂', unlocked: workspace.resources.length > 0 },
        { name: 'Buen promedio', icon: '⭐', unlocked: getAverageGrade(workspace) >= 8 },
        { name: 'Tarea completada', icon: '✅', unlocked: completedTasks > 0 },
        { name: 'Nivel 5', icon: '🏆', unlocked: level >= 5 }
    ];
}

function openProfileForm() {
    const profile = getCurrentUserProfile();
    openQuickForm({
        title: 'Editar perfil',
        submitLabel: 'Guardar perfil',
        fields: [
            { name: 'name', label: 'Nombre', value: profile.name, placeholder: 'Tu nombre' },
            { name: 'career', label: 'Carrera o area de estudio', value: profile.career, placeholder: 'Ej: Informatica' },
            { name: 'bio', label: 'Descripción personal', type: 'textarea', rows: 3, value: profile.bio, placeholder: 'Ej: Construyendo mi camino de aprendizaje.' },
            { name: 'interests', label: 'Intereses', value: profile.interests, placeholder: 'Ej: IA educativa, programación, robótica' },
            { name: 'avatarStyle', label: 'Avatar', type: 'select', options: [
                { value: 'initials', label: 'Iniciales' },
                { value: 'rocket', label: 'Cohete' },
                { value: 'book', label: 'Libros' },
                { value: 'code', label: 'Programación' },
                { value: 'star', label: 'Estrella' },
                { value: 'photo', label: 'URL de foto' },
                { value: 'custom', label: 'Texto o emoji propio' }
            ], value: profile.avatarStyle },
            { name: 'avatarText', label: 'Foto o avatar personalizado', value: profile.avatarText, required: false, placeholder: 'Ej: AC, 🚀 o https://...' }
        ],
        onSubmit: values => {
            saveCurrentUserProfile({
                name: values.name.trim(),
                career: values.career.trim(),
                bio: values.bio.trim(),
                interests: values.interests.trim(),
                avatarStyle: values.avatarStyle || 'initials',
                avatarText: values.avatarText.trim()
            });
            refreshWorkspaceUI();
            notify('Perfil actualizado.', 'success');
        }
    });
}

function openAvatarForm() {
    openProfileForm();
}

function openGoalForm() {
    openQuickForm({
        title: 'Agregar meta',
        submitLabel: 'Guardar meta',
        fields: [
            { name: 'goal', label: 'Nueva meta personal', placeholder: 'Ej: Estudiar 30 minutos diarios' }
        ],
        onSubmit: values => {
            const profile = getCurrentUserProfile();
            const text = values.goal.trim();
            if (!text) return;
            saveCurrentUserProfile({
                goals: [{ id: createId(), text, done: false }, ...profile.goals].slice(0, 6)
            });
            refreshWorkspaceUI();
            notify('Meta agregada.', 'success');
        }
    });
}

function toggleProfileGoal(goalId) {
    const profile = getCurrentUserProfile();
    saveCurrentUserProfile({
        goals: profile.goals.map(goal => goal.id === goalId ? { ...goal, done: !goal.done } : goal)
    });
    renderProfile(loadWorkspace());
}

function renderProfile(workspace) {
    const profileLayout = document.querySelector('#profile .profile-layout');
    if (!profileLayout) return;

    const profile = getCurrentUserProfile();
    const name = profile.name || 'Estudiante AC';
    const level = getLevel(workspace.xp);
    const average = getAverageGrade(workspace);
    const streak = getDisplayStreak(workspace);
    const completedTasks = workspace.tasks.filter(task => task.status === 'completed').length;
    const xp = workspace.xp || 0;
    const goals = profile.goals.length ? profile.goals : [
        { id: 'default-weekly', text: 'Completar tareas semanales', done: completedTasks > 0 },
        { id: 'default-average', text: 'Mejorar promedio', done: average >= 8 },
        { id: 'default-streak', text: 'Mantener racha de estudio', done: streak > 1 }
    ];
    const recentItems = (workspace.recent || []).slice(0, 5);
    const interests = normalizeInterests(profile.interests).slice(0, 4);

    profileLayout.innerHTML = `
        <section class="profile-hero premium-profile-card">
            <div class="profile-avatar-zone">
                <div class="profile-avatar profile-avatar-premium">${getProfileAvatarContent(profile)}</div>
                <button class="btn-secondary btn-small" type="button" onclick="openAvatarForm()">Cambiar avatar</button>
            </div>
            <div class="profile-details profile-details-premium">
                <span class="profile-role">${escapeHTML(profile.role || 'Estudiante')}</span>
                <h2 id="profile-name">${escapeHTML(name)}</h2>
                <p class="profile-career">${escapeHTML(profile.career || 'Personaliza tu carrera o area de estudio')}</p>
                <p>${escapeHTML(profile.bio || 'Personaliza tu perfil para empezar.')}</p>
                <div class="profile-tags">
                    ${interests.map(tag => `<span>${escapeHTML(tag)}</span>`).join('')}
                </div>
                <button class="btn-primary btn-small" type="button" onclick="openProfileForm()">Editar perfil</button>
            </div>
            <div class="profile-academic-box" aria-label="Resumen académico">
                <h3 class="profile-academic-title">Resumen académico</h3>
                <div class="profile-academic-list">
                    <div class="profile-academic-row">
                        ${appIconHTML('trend', 'profile-academic-icon')}
                        <span class="profile-academic-label">Nivel actual</span>
                        <strong class="profile-academic-value">${escapeHTML(level)}</strong>
                    </div>
                    <div class="profile-academic-row">
                        ${appIconHTML('chart', 'profile-academic-icon')}
                        <span class="profile-academic-label">XP acumulado</span>
                        <strong class="profile-academic-value">${escapeHTML(xp)}</strong>
                    </div>
                    <div class="profile-academic-row">
                        ${appIconHTML('calendar', 'profile-academic-icon')}
                        <span class="profile-academic-label">Racha</span>
                        <strong class="profile-academic-value">${escapeHTML(streak)} ${streak === 1 ? 'día' : 'días'}</strong>
                    </div>
                </div>
            </div>
        </section>

        <section class="profile-goals-card premium-profile-card">
            <div class="profile-section-header">
                <div>
                    <span class="profile-section-kicker">Mis metas</span>
                    <h3>Objetivos personales</h3>
                </div>
                <button class="btn-secondary btn-small" type="button" onclick="openGoalForm()">+ Meta</button>
            </div>
            <div class="profile-goals-list">
                ${goals.map(goal => `
                    <button class="profile-goal ${goal.done ? 'done' : ''}" type="button" onclick="${String(goal.id).startsWith('default-') ? '' : `toggleProfileGoal('${escapeHTML(goal.id)}')`}">
                        <span>${goal.done ? 'OK' : '+'}</span>
                        <strong>${escapeHTML(goal.text)}</strong>
                    </button>
                `).join('')}
            </div>
        </section>

        <section class="profile-activity-card premium-profile-card">
            <span class="profile-section-kicker">Actividad reciente</span>
            <h3>Historial del estudiante</h3>
            ${recentItems.length ? `
                <ul class="profile-activity-list">
                    ${recentItems.map(item => `<li><span>${escapeHTML(item.time)}</span><strong>${escapeHTML(item.text)}</strong></li>`).join('')}
                </ul>
            ` : `
                ${emptyStateHTML({ icon: 'history', title: 'Aún no hay actividad reciente', description: 'Aquí verás un resumen de tus avances académicos.', variant: 'embedded' })}
            `}
        </section>
    `;
}

function refreshWorkspaceUI() {
    const workspace = loadWorkspace();
    renderDashboard(workspace);
    renderSubjects(workspace);
    renderTasks(workspace);
    renderCalendarSection(workspace);
    renderGrades(workspace);
    renderAttendance(workspace);
    renderProgress(workspace);
    renderBackpack(workspace);
    renderProfile(workspace);
    renderEvaluations(workspace);
    renderGoalsProjects(workspace);
    updateGradeSubjectOptions(workspace);
}

// ============================================
// EVALUACIONES
// ============================================

const evaluationStatusOptions = [
    { value: 'pending', label: 'Pendiente' },
    { value: 'preparing', label: 'Preparando' },
    { value: 'prepared', label: 'Preparada' },
    { value: 'completed', label: 'Realizada' }
];
const evaluationPriorityOptions = [
    { value: 'low', label: 'Baja' },
    { value: 'medium', label: 'Media' },
    { value: 'high', label: 'Alta' }
];
const evaluationTypeOptions = ['Examen', 'Prueba', 'Lección', 'Quiz', 'Exposición', 'Evaluación práctica', 'Otro'];
let evaluationStatusFilter = 'all';
let evaluationSubjectFilter = 'all';
let evaluationSubmitInProgress = false;
let evaluationCountdownTimer = null;

function getGuayaquilDateKey() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Guayaquil',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

function getEvaluationDaysUntil(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return null;
    const today = Date.parse(`${getGuayaquilDateKey()}T00:00:00Z`);
    const target = Date.parse(`${dateKey}T00:00:00Z`);
    return Number.isNaN(target) ? null : Math.round((target - today) / 86400000);
}

function getEvaluationCountdown(evaluation) {
    const dateKey = String(evaluation?.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return 'Sin fecha';
    const hasTime = /^\d{2}:\d{2}/.test(String(evaluation?.time || ''));
    const target = new Date(`${dateKey}T${hasTime ? `${String(evaluation.time).slice(0, 5)}:00` : '23:59:59'}-05:00`);
    const remaining = target.getTime() - Date.now();
    if (!Number.isFinite(target.getTime())) return 'Sin fecha';
    if (remaining <= 0 || evaluation?.status === 'completed') return 'Evaluación finalizada';
    const totalSeconds = Math.floor(remaining / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (days === 0 && hours === 0) return `${minutes} min · ${String(seconds).padStart(2, '0')} s`;
    if (days === 0) return `Hoy · ${String(hours).padStart(2, '0')} h · ${String(minutes).padStart(2, '0')} min · ${String(seconds).padStart(2, '0')} s`;
    return `${String(days).padStart(2, '0')} días · ${String(hours).padStart(2, '0')} h · ${String(minutes).padStart(2, '0')} min · ${String(seconds).padStart(2, '0')} s`;
}

function updateEvaluationCountdowns() {
    if (document.hidden || !document.querySelector('#app-page.page.active')) return;
    document.querySelectorAll('[data-evaluation-countdown]').forEach(element => {
        if (!element.closest('.section.active')) return;
        const evaluation = (workspaceState?.evaluations || []).find(item => item.id === element.dataset.evaluationCountdown);
        if (!evaluation) return;
        const countdown = getEvaluationCountdown(evaluation);
        if (element.textContent !== countdown) element.textContent = countdown;
    });
}

function ensureEvaluationCountdownTimer() {
    updateEvaluationCountdowns();
    if (evaluationCountdownTimer) return;
    evaluationCountdownTimer = window.setInterval(updateEvaluationCountdowns, 1000);
}

function getEvaluationStatusLabel(status) {
    return evaluationStatusOptions.find(option => option.value === status)?.label || 'Pendiente';
}

function getEvaluationPriorityLabel(priority) {
    return evaluationPriorityOptions.find(option => option.value === priority)?.label || 'Media';
}

function formatEvaluationDate(dateKey) {
    if (!dateKey) return 'Sin fecha';
    const date = new Date(`${dateKey}T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? dateKey : new Intl.DateTimeFormat('es-EC', {
        timeZone: 'America/Guayaquil',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    }).format(date);
}

function formatEvaluationCompactDate(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return 'Sin fecha';
    const date = new Date(`${dateKey}T12:00:00-05:00`);
    return new Intl.DateTimeFormat('es-EC', {
        day: '2-digit',
        month: 'short',
        timeZone: 'America/Guayaquil'
    }).format(date).replace('.', '').toUpperCase();
}

function sortEvaluations(evaluations = []) {
    return [...evaluations].sort((a, b) => {
        const aPast = getEvaluationDaysUntil(a.date) < 0 || a.status === 'completed';
        const bPast = getEvaluationDaysUntil(b.date) < 0 || b.status === 'completed';
        if (aPast !== bPast) return aPast ? 1 : -1;
        return aPast
            ? `${b.date || ''} ${b.time || ''}`.localeCompare(`${a.date || ''} ${a.time || ''}`)
            : `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`);
    });
}

function getEvaluationSubject(workspace, evaluation) {
    return workspace.subjects.find(subject => subject.id === evaluation.subjectId) || null;
}

function evaluationSubjectOptionsHTML(workspace, selectedId = '') {
    return workspace.subjects.map(subject => `
        <option value="${escapeHTML(subject.id)}" ${subject.id === selectedId ? 'selected' : ''}>${escapeHTML(subject.name)}</option>
    `).join('');
}

function openEvaluationForm(evaluationId = null) {
    const workspace = loadWorkspace();
    const evaluation = workspace.evaluations.find(item => item.id === evaluationId) || null;
    if (!workspace.subjects.length) {
        notify('Crea una materia antes de registrar una evaluación.', 'info');
        navigateTo('subjects');
        return;
    }

    document.querySelector('.quick-modal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'quick-modal evaluation-modal';
    modal.innerHTML = `
        <div class="quick-modal-card evaluation-modal-card" role="dialog" aria-modal="true" aria-labelledby="evaluation-form-title">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">×</button>
            <div class="evaluation-modal-heading">
                <span class="evaluations-kicker">Planificación académica</span>
                <h3 id="evaluation-form-title">${evaluation ? 'Editar evaluación' : 'Nueva evaluación'}</h3>
            </div>
            <form class="quick-modal-form evaluation-form">
                <label class="evaluation-field-wide"><span>Título de la evaluación</span><input name="title" maxlength="160" value="${escapeHTML(evaluation?.title || '')}" placeholder="Ej: Examen de identidades trigonométricas" required></label>
                <div class="evaluation-form-grid">
                    <label><span>Materia</span><select name="subjectId" required><option value="">Selecciona una materia</option>${evaluationSubjectOptionsHTML(workspace, evaluation?.subjectId || '')}</select></label>
                    <label><span>Tipo de evaluación</span><select name="type">${evaluationTypeOptions.map(type => `<option value="${escapeHTML(type)}" ${type === (evaluation?.type || 'Examen') ? 'selected' : ''}>${escapeHTML(type)}</option>`).join('')}</select></label>
                    <label><span>Fecha</span><input name="date" type="date" value="${escapeHTML(evaluation?.date || '')}" required></label>
                    <div class="evaluation-time12-field"><span>Hora <small>(opcional)</small></span>${renderTime12Field({ name: 'time', label: 'Hora de la evaluación', value: evaluation?.time || '', required: false })}</div>
                    <label><span>Estado</span><select name="status">${evaluationStatusOptions.map(option => `<option value="${option.value}" ${option.value === (evaluation?.status || 'pending') ? 'selected' : ''}>${option.label}</option>`).join('')}</select></label>
                    <label><span>Prioridad</span><select name="priority">${evaluationPriorityOptions.map(option => `<option value="${option.value}" ${option.value === (evaluation?.priority || 'medium') ? 'selected' : ''}>${option.label}</option>`).join('')}</select></label>
                </div>
                <label class="evaluation-field-wide"><span>Temas que entran</span><div class="evaluation-topic-builder"><div class="evaluation-topic-input-row"><input data-topic-input placeholder="Escribe un tema y pulsa Enter"><button class="btn-secondary btn-small" data-add-topic type="button">+ Agregar</button></div><div class="evaluation-topic-chips" data-topic-chips></div></div></label>
                <label class="evaluation-field-wide"><span>Descripción / notas</span><textarea name="description" rows="3" maxlength="2000" placeholder="Indicaciones, material o notas importantes">${escapeHTML(evaluation?.description || '')}</textarea></label>
                <div class="quick-modal-actions"><button class="btn-secondary btn-small" type="button" data-cancel-evaluation>Cancelar</button><button class="btn-primary btn-small" type="submit">${evaluation ? 'Actualizar evaluación' : 'Guardar evaluación'}</button></div>
            </form>
        </div>`;

    const topics = [...(evaluation?.topics || [])];
    const topicInput = modal.querySelector('[data-topic-input]');
    const chips = modal.querySelector('[data-topic-chips]');
    const renderTopicChips = () => {
        chips.innerHTML = topics.map((topic, index) => `<button type="button" data-remove-topic="${index}" title="Quitar tema"><span>${escapeHTML(topic)}</span><b aria-hidden="true">×</b></button>`).join('');
    };
    const addTopic = () => {
        const topic = topicInput.value.trim();
        if (!topic) return;
        if (!topics.some(item => item.toLocaleLowerCase('es') === topic.toLocaleLowerCase('es'))) topics.push(topic.slice(0, 180));
        topicInput.value = '';
        renderTopicChips();
        topicInput.focus();
    };
    const close = () => modal.remove();
    renderTopicChips();
    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.closest('.quick-modal-close') || event.target.closest('[data-cancel-evaluation]')) close();
        if (event.target.closest('[data-add-topic]')) addTopic();
        const remove = event.target.closest('[data-remove-topic]');
        if (remove) {
            topics.splice(Number(remove.dataset.removeTopic), 1);
            renderTopicChips();
        }
    });
    topicInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            addTopic();
        }
    });
    modal.querySelector('form').addEventListener('submit', async event => {
        event.preventDefault();
        if (evaluationSubmitInProgress) return;
        const form = event.currentTarget;
        if (!syncTime12Controls(form, true)) return;
        const values = new FormData(form);
        const title = String(values.get('title') || '').trim();
        const subjectId = String(values.get('subjectId') || '');
        const date = String(values.get('date') || '');
        if (!title || !subjectId || !date) {
            notify('Completa título, materia y fecha.', 'error');
            return;
        }
        const submit = form.querySelector('[type="submit"]');
        evaluationSubmitInProgress = true;
        submit.disabled = true;
        try {
            const user = await getCurrentSupabaseUser();
            const payload = {
                user_id: user.id,
                subject_id: subjectId,
                title,
                evaluation_type: String(values.get('type') || 'Examen'),
                evaluation_date: date,
                evaluation_time: values.get('time') || null,
                topics,
                description: String(values.get('description') || '').trim() || null,
                status: String(values.get('status') || 'pending'),
                priority: String(values.get('priority') || 'medium'),
                show_in_calendar: evaluation ? evaluation.showInCalendar === true : true,
                reminders_enabled: evaluation ? evaluation.remindersEnabled === true : false,
                updated_at: new Date().toISOString()
            };
            let result;
            if (evaluation) {
                result = await academicTable('evaluations').update(payload).eq('id', evaluation.id).eq('user_id', user.id).select().single();
            } else {
                result = await academicTable('evaluations').insert(payload).select().single();
            }
            if (result.error) throw result.error;
            replaceWorkspaceItem('evaluations', mapSavedEvaluationRow(result.data));
            refreshEvaluationViews();
            close();
            notify(evaluation ? 'Evaluación actualizada correctamente.' : 'Evaluación creada. Revisa Calendario para agendarla en Google Calendar.', 'success');
        } catch (error) {
            logSupabaseError(evaluation ? 'evaluations update' : 'evaluations insert', error);
            notify(error.message || 'No se pudo guardar la evaluación.', 'error');
        } finally {
            evaluationSubmitInProgress = false;
            if (submit.isConnected) submit.disabled = false;
        }
    });
    document.body.appendChild(modal);
    initializeTime12Controls(modal);
    modal.querySelector('[name="title"]')?.focus();
}

function openEvaluationDetail(evaluationId) {
    const workspace = loadWorkspace();
    const evaluation = workspace.evaluations.find(item => item.id === evaluationId);
    if (!evaluation) return;
    const subject = getEvaluationSubject(workspace, evaluation);
    document.querySelector('.quick-modal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'quick-modal evaluation-detail-modal';
    modal.innerHTML = `
        <article class="quick-modal-card evaluation-detail-card" style="${getAcademicCardStyle(subject?.color || 'Morado')}" role="dialog" aria-modal="true" aria-labelledby="evaluation-detail-title">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">×</button>
            <span class="evaluations-kicker">${escapeHTML(subject?.name || evaluation.subject)}</span>
            <h3 id="evaluation-detail-title">${escapeHTML(evaluation.title)}</h3>
            <div class="evaluation-detail-meta"><span>${escapeHTML(evaluation.type)}</span><span>${escapeHTML(formatEvaluationDate(evaluation.date))}${evaluation.time ? ` · ${escapeHTML(ACEdunityTime.formatTime24ForDisplay(evaluation.time))}` : ''}</span><span>${escapeHTML(getEvaluationCountdown(evaluation))}</span></div>
            <div class="evaluation-detail-status"><span class="evaluation-status status-${evaluation.status}">${escapeHTML(getEvaluationStatusLabel(evaluation.status))}</span><span class="evaluation-priority priority-${evaluation.priority}">${escapeHTML(getEvaluationPriorityLabel(evaluation.priority))}</span></div>
            ${evaluation.description ? `<section><h4>Descripción / notas</h4><p>${escapeHTML(evaluation.description)}</p></section>` : ''}
            <section><h4>Temas</h4>${evaluation.topics.length ? `<div class="evaluation-topic-list">${evaluation.topics.map(topic => `<span>${escapeHTML(topic)}</span>`).join('')}</div>` : '<p class="evaluation-muted">Sin temas registrados.</p>'}</section>
            <div class="quick-modal-actions">${ACGoogleCalendarManual.render('evaluation', evaluation.id)}<button class="btn-secondary btn-small" type="button" data-detail-tutor>Preparar con Tutor IA</button><button class="btn-primary btn-small" type="button" data-detail-edit>Editar</button></div>
        </article>`;
    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.closest('.quick-modal-close')) modal.remove();
        if (event.target.closest('[data-detail-tutor]')) prepareEvaluationWithTutor(evaluation.id);
        if (event.target.closest('[data-detail-edit]')) {
            modal.remove();
            openEvaluationForm(evaluation.id);
        }
    });
    document.body.appendChild(modal);
}

function deleteEvaluation(evaluationId, triggerElement = null) {
    const workspace = loadWorkspace();
    const evaluation = workspace.evaluations.find(item => item.id === evaluationId);
    if (!evaluation) return;

    closeEvaluationMenus();
    document.querySelector('.evaluation-delete-modal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'quick-modal evaluation-delete-modal';
    modal.innerHTML = `
        <div class="quick-modal-card evaluation-delete-card" role="dialog" aria-modal="true" aria-labelledby="evaluation-delete-title" aria-describedby="evaluation-delete-description">
            <button class="quick-modal-close" type="button" data-cancel-evaluation-delete aria-label="Cerrar">×</button>
            <span class="evaluations-kicker">Evaluaciones</span>
            <h3 id="evaluation-delete-title">¿Eliminar esta evaluación?</h3>
            <p id="evaluation-delete-description">Esta acción no se puede deshacer.</p>
            <strong class="evaluation-delete-name">${escapeHTML(evaluation.title)}</strong>
            <div class="evaluation-delete-actions">
                <button class="btn-secondary btn-small" type="button" data-cancel-evaluation-delete>No, cancelar</button>
                <button class="btn-danger btn-small" type="button" data-confirm-evaluation-delete>Sí, eliminar</button>
            </div>
        </div>`;

    const cancelButton = modal.querySelector('[data-cancel-evaluation-delete]');
    const confirmButton = modal.querySelector('[data-confirm-evaluation-delete]');
    let isDeleting = false;
    const close = (restoreFocus = true) => {
        document.removeEventListener('keydown', handleKeydown);
        modal.remove();
        if (restoreFocus && triggerElement?.isConnected) triggerElement.focus();
    };
    const handleKeydown = event => {
        if (event.key === 'Escape' && !isDeleting) close();
    };

    modal.addEventListener('click', event => {
        if (!isDeleting && (event.target === modal || event.target.closest('[data-cancel-evaluation-delete]'))) close();
    });
    confirmButton.addEventListener('click', async () => {
        if (isDeleting) return;
        isDeleting = true;
        confirmButton.disabled = true;
        confirmButton.textContent = 'Eliminando…';
        try {
            const user = await getCurrentSupabaseUser();
            const { data, error } = await academicTable('evaluations')
                .delete()
                .eq('id', evaluationId)
                .eq('user_id', user.id)
                .select('id')
                .maybeSingle();
            if (error) throw error;
            if (!data?.id) throw new Error('No se encontró la evaluación seleccionada.');
            if (currentUser?.id !== user.id) { close(false); return; }
            const deleteMessage = ACGoogleCalendarManual.afterDelete('evaluation', evaluationId);
            removeWorkspaceItems('evaluations', item => item.id === evaluationId);
            refreshEvaluationViews();
            close(false);
            notify(deleteMessage, 'info');
        } catch (error) {
            logSupabaseError('evaluations delete', error);
            notify(error.message || 'No se pudo eliminar la evaluación.', 'error');
            isDeleting = false;
            confirmButton.disabled = false;
            confirmButton.textContent = 'Sí, eliminar';
            confirmButton.focus();
        }
    });

    document.addEventListener('keydown', handleKeydown);
    document.body.appendChild(modal);
    cancelButton.focus();
}

async function setEvaluationCalendarState(evaluationId, enabled) {
    try {
        const user = await getCurrentSupabaseUser();
        const { data, error } = await academicTable('evaluations')
            .update({ show_in_calendar: Boolean(enabled), updated_at: new Date().toISOString() })
            .eq('id', evaluationId).eq('user_id', user.id).select().single();
        if (error) throw error;
        replaceWorkspaceItem('evaluations', mapSavedEvaluationRow(data));
        refreshEvaluationViews();
        notify(enabled ? 'Evaluación agregada al Calendario.' : 'Evaluación quitada del Calendario.', 'success');
    } catch (error) {
        logSupabaseError('evaluations calendar toggle', error);
        notify('No se pudo actualizar el Calendario.', 'error');
    }
}

function openEvaluationReminderModal(evaluationId) {
    const evaluation = (loadWorkspace().evaluations || []).find(item => item.id === evaluationId);
    if (!evaluation) return;
    document.querySelector('.quick-modal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'quick-modal evaluation-reminder-modal';
    modal.innerHTML = `
        <div class="quick-modal-card evaluation-reminder-card" role="dialog" aria-modal="true" aria-labelledby="evaluation-reminder-title">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">×</button>
            <span class="evaluations-kicker">Evaluaciones</span>
            <h3 id="evaluation-reminder-title">Recordatorio por correo</h3>
            <p>Recibe recordatorios antes de esta evaluación.</p>
            <label class="evaluation-reminder-toggle"><span><strong>Activar recordatorios</strong><small>${evaluation.remindersEnabled ? 'Activado' : 'Desactivado'}</small></span><input type="checkbox" ${evaluation.remindersEnabled ? 'checked' : ''} aria-label="Activar recordatorios por correo"></label>
            <div class="evaluation-reminder-times"><span>✓ 1 día antes</span><span class="${evaluation.time ? '' : 'is-disabled'}">✓ 1 hora antes${evaluation.time ? '' : ' (requiere hora)'}</span></div>
            <div class="quick-modal-actions"><button class="btn-primary btn-small" type="button" data-save-evaluation-reminder>Guardar</button></div>
        </div>`;
    const close = () => modal.remove();
    modal.addEventListener('click', async event => {
        if (event.target === modal || event.target.closest('.quick-modal-close')) close();
        if (!event.target.closest('[data-save-evaluation-reminder]')) return;
        const button = event.target.closest('[data-save-evaluation-reminder]');
        button.disabled = true;
        try {
            const user = await getCurrentSupabaseUser();
            const enabled = modal.querySelector('input[type="checkbox"]').checked;
            const { data, error } = await academicTable('evaluations')
                .update({ reminders_enabled: enabled, updated_at: new Date().toISOString() })
                .eq('id', evaluationId).eq('user_id', user.id).select().single();
            if (error) throw error;
            replaceWorkspaceItem('evaluations', mapSavedEvaluationRow(data));
            refreshEvaluationViews();
            close();
            notify(enabled ? 'Recordatorios por correo activados.' : 'Recordatorios por correo desactivados.', 'success');
        } catch (error) {
            logSupabaseError('evaluations reminder toggle', error);
            notify('No se pudo actualizar el recordatorio.', 'error');
            button.disabled = false;
        }
    });
    document.body.appendChild(modal);
    modal.querySelector('input')?.focus();
}

function closeEvaluationMenus(except = null) {
    document.querySelectorAll('.evaluation-menu.is-open').forEach(menu => {
        if (menu !== except) {
            menu.classList.remove('is-open');
            menu.previousElementSibling?.setAttribute('aria-expanded', 'false');
        }
    });
}

if (!document.documentElement.dataset.evaluationMenuBound) {
    document.documentElement.dataset.evaluationMenuBound = 'true';
    document.addEventListener('click', event => {
        if (!event.target.closest('.evaluation-menu-wrap')) closeEvaluationMenus();
    });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        const openMenu = document.querySelector('.evaluation-menu.is-open');
        if (!openMenu) return;
        const trigger = openMenu.previousElementSibling;
        closeEvaluationMenus();
        trigger?.focus();
    });
}

function openGoogleCalendarForEvaluation(evaluationId) {
    const workspace = loadWorkspace();
    const evaluation = workspace.evaluations.find(item => item.id === evaluationId);
    if (!evaluation) return;
    const details = [
        'Evaluación académica — AC Edunity',
        evaluation.subject ? `Materia: ${evaluation.subject}` : '',
        evaluation.type ? `Tipo: ${evaluation.type}` : '',
        evaluation.topics.length ? `Temas:\n${evaluation.topics.map(topic => `- ${topic}`).join('\n')}` : '',
        evaluation.description ? `Notas:\n${evaluation.description}` : ''
    ].filter(Boolean).join('\n\n');
    const opened = openGoogleCalendarForEvent({
        title: evaluation.title,
        date: evaluation.date,
        time: evaluation.time || '',
        allDay: !evaluation.time,
        subject: evaluation.subject,
        type: evaluation.type,
        calendarDetails: details
    });
    if (opened) ACGoogleCalendarManual.markOpened('evaluation', evaluationId);
    return opened;
}

function prepareEvaluationWithTutor(evaluationId) {
    const workspace = loadWorkspace();
    const evaluation = workspace.evaluations.find(item => item.id === evaluationId);
    if (!evaluation) return;
    const topics = evaluation.topics.length ? evaluation.topics.join(', ') : 'los temas registrados';
    const message = `Quiero prepararme para mi evaluación de ${evaluation.subject} sobre: ${topics}. La evaluación es el ${formatEvaluationDate(evaluation.date)}. Ayúdame a organizar el estudio y practicar.`;
    document.querySelector('.quick-modal')?.remove();
    navigateTo('ai-assistant');
    const input = document.getElementById('ai-topic');
    if (!input) return;
    input.value = message;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
}

function renderEvaluations(workspace) {
    const container = document.getElementById('evaluations-content');
    if (!container) return;
    const counts = {
        upcoming: workspace.evaluations.filter(item => item.status !== 'completed' && (getEvaluationDaysUntil(item.date) ?? -1) >= 0).length,
        prepared: workspace.evaluations.filter(item => item.status === 'prepared').length,
        completed: workspace.evaluations.filter(item => item.status === 'completed').length
    };
    const filtered = sortEvaluations(workspace.evaluations).filter(item => {
        const statusMatches = evaluationStatusFilter === 'all' || item.status === evaluationStatusFilter;
        const subjectMatches = evaluationSubjectFilter === 'all' || item.subjectId === evaluationSubjectFilter;
        return statusMatches && subjectMatches;
    });
    const statusFilters = [['all', 'Todas'], ...evaluationStatusOptions.map(option => [option.value, option.label])];
    container.innerHTML = `
        <div class="evaluation-summary-grid">
            <article><span>Próximas</span><strong>${counts.upcoming}</strong></article>
            <article><span>Preparadas</span><strong>${counts.prepared}</strong></article>
            <article><span>Realizadas</span><strong>${counts.completed}</strong></article>
        </div>
        <div class="evaluation-toolbar">
            <div class="evaluation-filter-group" aria-label="Filtrar evaluaciones por estado">${statusFilters.map(([value, label]) => `<button type="button" class="${evaluationStatusFilter === value ? 'active' : ''}" data-evaluation-status="${value}">${label}</button>`).join('')}</div>
            <label><span>Materia</span><select data-evaluation-subject><option value="all">Todas las materias</option>${workspace.subjects.map(subject => `<option value="${escapeHTML(subject.id)}" ${evaluationSubjectFilter === subject.id ? 'selected' : ''}>${escapeHTML(subject.name)}</option>`).join('')}</select></label>
        </div>
        <div class="evaluation-card-grid">
            ${workspace.evaluations.length ? (filtered.length ? filtered.map(evaluation => {
                const subject = getEvaluationSubject(workspace, evaluation);
                const isFuture = (getEvaluationDaysUntil(evaluation.date) ?? -1) >= 0 && evaluation.status !== 'completed';
                return `<article class="evaluation-card" style="${getAcademicCardStyle(subject?.color || 'Morado')}" data-evaluation-id="${escapeHTML(evaluation.id)}">
                    <div class="evaluation-card-top"><span class="evaluation-subject">${escapeHTML(subject?.name || evaluation.subject)}</span><div class="evaluation-menu-wrap"><button class="evaluation-menu-button" type="button" aria-label="Opciones de ${escapeHTML(evaluation.title)}" aria-haspopup="menu" aria-expanded="false" data-evaluation-menu-button="${escapeHTML(evaluation.id)}">⋯</button><div class="evaluation-menu" role="menu"><button role="menuitem" type="button" data-evaluation-view="${escapeHTML(evaluation.id)}">Ver detalles</button><button role="menuitem" type="button" data-evaluation-edit="${escapeHTML(evaluation.id)}">Editar</button><button role="menuitem" type="button" data-evaluation-calendar="${escapeHTML(evaluation.id)}" data-calendar-enabled="${evaluation.showInCalendar}">${evaluation.showInCalendar ? 'Quitar del Calendario' : 'Agendar en Calendario'}</button><button role="menuitem" type="button" data-evaluation-reminder="${escapeHTML(evaluation.id)}">Recordatorio por correo${evaluation.remindersEnabled ? ' · Activado' : ''}</button><button class="is-danger" role="menuitem" type="button" data-evaluation-delete="${escapeHTML(evaluation.id)}">Eliminar</button></div></div></div>
                    <h3>${escapeHTML(evaluation.title)}</h3>
                    <p class="evaluation-card-schedule">${escapeHTML(evaluation.type)} · ${escapeHTML(formatEvaluationDate(evaluation.date))}${evaluation.time ? ` · ${escapeHTML(ACEdunityTime.formatTime24ForDisplay(evaluation.time))}` : ''}</p>
                    <div class="evaluation-countdown-wrap"><span>⏱ Faltan</span><strong class="evaluation-countdown" data-evaluation-countdown="${escapeHTML(evaluation.id)}">${escapeHTML(getEvaluationCountdown(evaluation))}</strong></div>
                    <div class="evaluation-card-meta"><span>${evaluation.topics.length} ${evaluation.topics.length === 1 ? 'tema' : 'temas'}</span><span class="evaluation-status status-${evaluation.status}">${escapeHTML(getEvaluationStatusLabel(evaluation.status))}</span><span class="evaluation-priority priority-${evaluation.priority}">${escapeHTML(getEvaluationPriorityLabel(evaluation.priority))}</span></div>
                    ${isFuture ? `<button class="evaluation-tutor-button" type="button" data-evaluation-tutor="${escapeHTML(evaluation.id)}">Preparar con Tutor IA</button>` : ''}
                </article>`;
            }).join('') : emptyStateHTML({ title: 'No hay evaluaciones con estos filtros', icon: false, variant: 'compact', kind: 'filtered', primaryAction: { label: 'Mostrar todas', clearEvaluations: true } })) : emptyStateHTML('Aún no tienes evaluaciones', 'Nueva evaluación', 'openEvaluationForm()')}
        </div>`;
    container.querySelectorAll('[data-evaluation-status]').forEach(button => button.addEventListener('click', () => {
        evaluationStatusFilter = button.dataset.evaluationStatus;
        renderEvaluations(loadWorkspace());
    }));
    container.querySelector('[data-evaluation-subject]')?.addEventListener('change', event => {
        evaluationSubjectFilter = event.target.value;
        renderEvaluations(loadWorkspace());
    });
    container.querySelector('[data-clear-evaluation-filters]')?.addEventListener('click', () => {
        evaluationStatusFilter = 'all';
        evaluationSubjectFilter = 'all';
        renderEvaluations(loadWorkspace());
    });
    container.querySelectorAll('[data-evaluation-view]').forEach(button => button.addEventListener('click', () => openEvaluationDetail(button.dataset.evaluationView)));
    container.querySelectorAll('[data-evaluation-edit]').forEach(button => button.addEventListener('click', () => openEvaluationForm(button.dataset.evaluationEdit)));
    container.querySelectorAll('[data-evaluation-delete]').forEach(button => button.addEventListener('click', () => deleteEvaluation(button.dataset.evaluationDelete, button)));
    container.querySelectorAll('[data-evaluation-tutor]').forEach(button => button.addEventListener('click', () => prepareEvaluationWithTutor(button.dataset.evaluationTutor)));
    container.querySelectorAll('[data-evaluation-calendar]').forEach(button => button.addEventListener('click', () => setEvaluationCalendarState(button.dataset.evaluationCalendar, button.dataset.calendarEnabled !== 'true')));
    container.querySelectorAll('[data-evaluation-reminder]').forEach(button => button.addEventListener('click', () => openEvaluationReminderModal(button.dataset.evaluationReminder)));
    container.querySelectorAll('[data-evaluation-menu-button]').forEach(button => button.addEventListener('click', event => {
        event.stopPropagation();
        const menu = button.nextElementSibling;
        const opening = !menu.classList.contains('is-open');
        closeEvaluationMenus(opening ? menu : null);
        menu.classList.toggle('is-open', opening);
        button.setAttribute('aria-expanded', String(opening));
        if (opening) menu.querySelector('[role="menuitem"]')?.focus();
    }));
    ensureEvaluationCountdownTimer();
}

function initStudyPet() {
    const pet = document.getElementById('study-pet');
    if (!pet || pet.dataset.ready === 'true') return;

    pet.dataset.ready = 'true';
    let dragging = false;
    let moved = false;
    let offsetX = 0;
    let offsetY = 0;
    let startX = 0;
    let startY = 0;
    const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

    const robot = pet.querySelector('.pet-robot');
    const lead = pet.querySelector('.pet-bubble-writing strong');
    const rest = pet.querySelector('.pet-bubble-rest');
    const label = pet.getAttribute('aria-label') || '';
    const firstWordEnd = label.indexOf(' ');
    let pointerOnRobot = false;
    let keyboardFocus = false;
    let typingTimer = 0;

    const writePreview = length => {
        lead.textContent = label.slice(0, Math.min(firstWordEnd, length));
        rest.textContent = label.slice(firstWordEnd, length);
    };

    const syncPreview = () => {
        if (!robot || !lead || !rest || firstWordEnd < 1) return;
        const show = !dragging && (pointerOnRobot || keyboardFocus);
        if (show === pet.classList.contains('is-previewing')) return;

        window.clearTimeout(typingTimer);
        pet.classList.toggle('is-previewing', show);
        pet.classList.remove('is-typing');
        writePreview(0);
        if (!show) return;
        if (shouldReduceLandingTutorMotion()) {
            writePreview(label.length);
            return;
        }

        let length = 0;
        pet.classList.add('is-typing');
        const typeNext = () => {
            length = shouldReduceLandingTutorMotion() ? label.length : length + 1;
            writePreview(length);
            if (length < label.length) typingTimer = window.setTimeout(typeNext, 42);
            else pet.classList.remove('is-typing');
        };
        typingTimer = window.setTimeout(typeNext, 125);
    };

    robot?.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch') return;
        pointerOnRobot = true;
        syncPreview();
    });
    robot?.addEventListener('pointerleave', () => {
        pointerOnRobot = false;
        syncPreview();
    });
    pet.addEventListener('focus', () => {
        keyboardFocus = pet.matches(':focus-visible');
        syncPreview();
    });
    pet.addEventListener('blur', () => {
        keyboardFocus = false;
        syncPreview();
    });

    pet.addEventListener('pointerdown', event => {
        if (event.button !== undefined && event.button !== 0) return;
        dragging = true;
        moved = false;
        pet.classList.add('dragging');
        pet.setPointerCapture(event.pointerId);
        syncPreview();

        const rect = pet.getBoundingClientRect();
        startX = event.clientX;
        startY = event.clientY;
        offsetX = event.clientX - rect.left;
        offsetY = event.clientY - rect.top;
    });

    pet.addEventListener('pointermove', event => {
        if (!dragging) return;
        const distance = Math.abs(event.clientX - startX) + Math.abs(event.clientY - startY);
        if (distance > 6) moved = true;

        const width = pet.offsetWidth;
        const height = pet.offsetHeight;
        const left = clamp(event.clientX - offsetX, 8, window.innerWidth - width - 8);
        const top = clamp(event.clientY - offsetY, 8, window.innerHeight - height - 8);

        pet.style.left = `${left}px`;
        pet.style.top = `${top}px`;
        pet.style.right = 'auto';
        pet.style.bottom = 'auto';
    });

    const stopDrag = event => {
        if (!dragging) return;
        dragging = false;
        pet.classList.remove('dragging');
        if (pet.hasPointerCapture(event.pointerId)) pet.releasePointerCapture(event.pointerId);
        pointerOnRobot = event.type === 'pointerup'
            && event.pointerType !== 'touch' && Boolean(robot?.matches(':hover'));
        syncPreview();
    };

    pet.addEventListener('pointerup', stopDrag);
    pet.addEventListener('pointercancel', stopDrag);

    pet.addEventListener('click', () => {
        if (moved) return;
        showRegister();
    });

    pet.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            showRegister();
        }
    });
}

// ============================================
// SUPABASE AUTH + DATOS REALES
// ============================================

const SUPABASE_URL = 'https://pskbdeqaajprfhrjortm.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_M3ABI_7yU49LkGO3Op-CLA_qsCDP7Lz';
const RESET_REDIRECT_URL = 'https://edunity.me/#reset-password';

let supabaseClient = null;
let workspaceState = null;
let profileState = null;
let authListenerReady = false;
let loginInProgress = false;
let registerInProgress = false;
let logoutInProgress = false;
let accountSwitchInProgress = false;
let dashboardAuthorizedUserId = '';
let authOperationGeneration = 0;
let academicReportGenerating = false;
let academicYearSelector = null;
const academicYearManager = ACAcademicYears.createManager({ onChange: renderAcademicYearSelector });
let academicYearRolloverTimer = null;
let academicYearRolloverInProgress = false;
const dirtyWorkspaceSections = new Set();
let renderedWorkspace = null;
let renderedWorkspaceProgress = '';

function invalidateWorkspaceSections() {
    ['dashboard', 'subjects', 'tasks', 'calendar', 'grades', 'attendance', 'progress',
        'backpack', 'profile', 'evaluations', 'goals-projects'].forEach(id => dirtyWorkspaceSections.add(id));
    renderedWorkspace = workspaceState;
    renderedWorkspaceProgress = `${workspaceState?.xp}:${workspaceState?.streak}`;
}

function logAppTiming(phase, startedAt) {
    console.info(`[PERF] ${phase}: ${Math.round(performance.now() - startedAt)} ms`);
}

async function measureAppOperation(phase, operation) {
    const startedAt = performance.now();
    try { return await operation(); }
    finally { logAppTiming(phase, startedAt); }
}

const RESOURCE_METADATA_COLUMNS = 'id,user_id,subject_id,title,file_name,description,created_at,academic_year_id';
const resourceFileRequests = new Map();

function academicTable(name) {
    return academicYearManager.table(name, getSupabaseClient());
}

function renderAcademicYearSelector() {
    const select = document.getElementById('academic-year-select');
    if (!select) return;
    const state = academicYearManager.state;
    document.querySelector('#app-page .main-content')?.setAttribute('aria-busy', String(state.switching));
    document.querySelectorAll('#app-page .section').forEach(section => { section.inert = state.switching; });
    const signature = state.years.map(year => `${year.id}:${year.label}:${year.id === state.currentId}`).join('|');
    if (select.dataset.years !== signature) {
        select.innerHTML = state.years.map(year => `<option value="${escapeHTML(year.id)}">${escapeHTML(year.label)}${year.id === state.currentId ? ' · Año actual' : ' · Historial'}</option>`).join('');
        select.dataset.years = signature;
    }
    select.value = state.selectedId;
    document.getElementById('academic-year-label').textContent = state.years.find(year => year.id === state.selectedId)?.label || 'Año lectivo';
    document.getElementById('academic-year-trigger').setAttribute('aria-label', 'Seleccionar año lectivo, ' + document.getElementById('academic-year-label').textContent);
    select.disabled = !state.selectedId || state.switching || state.pending > 0 || academicReportGenerating;
    academicYearSelector ||= ACAcademicYears.createSelector(document.getElementById('academic-year-picker'), id => selectAcademicYear(id));
    academicYearSelector.update(state, select.disabled || Boolean(state.welcome) || state.welcomeSaving);
    const welcomeModal = document.getElementById('academic-year-welcome');
    if (!state.welcome) welcomeModal.hidden = true;
    const welcomeButton = document.getElementById('academic-year-welcome-start');
    welcomeButton.disabled = state.welcomeSaving || state.switching || state.pending > 0;
    welcomeButton.textContent = state.welcomeSaving ? 'Guardando…' : 'Comenzar nuevo año';
    document.getElementById('academic-report-year').textContent = state.years.find(year => year.id === state.selectedId)?.label || 'Sin año seleccionado';
    const reportButton = document.getElementById('academic-year-report');
    reportButton.disabled = !state.selectedId || state.switching || state.pending > 0 || academicReportGenerating;
    reportButton.setAttribute('aria-busy', String(academicReportGenerating));
    reportButton.querySelector('span').textContent = academicReportGenerating ? 'Generando reporte…' : 'Generar reporte';
    document.getElementById('academic-year-status').textContent = state.switching ? 'Cargando año lectivo…' : '';
}

function maybeShowAcademicYearWelcome() {
    const state = academicYearManager.state, modal = document.getElementById('academic-year-welcome');
    if (!state.welcome || !modal || state.ownerId !== currentUser?.id || dashboardAuthorizedUserId !== state.ownerId || !document.getElementById('app-page')?.classList.contains('active')) return;
    document.getElementById('academic-year-welcome-title').textContent = '¡Bienvenido a ' + state.welcome.label + '!';
    document.getElementById('academic-year-welcome-history').textContent = 'Tu información de ' + state.welcome.previousLabel + ' sigue guardada.';
    document.getElementById('academic-year-welcome-error').hidden = true;
    modal.hidden = false;
    document.getElementById('academic-year-welcome-start').focus();
}

async function completeAcademicYearWelcome() {
    const owner = currentUser?.id;
    if (!academicYearManager.state.welcome || academicYearManager.state.welcomeSaving) return;
    const errorMessage = document.getElementById('academic-year-welcome-error');
    errorMessage.hidden = true;
    try {
        if (academicYearManager.state.selectedId !== academicYearManager.state.currentId) await selectAcademicYear(academicYearManager.state.currentId);
        if (academicYearManager.state.selectedId !== academicYearManager.state.currentId) throw new Error('No se pudo abrir el año actual. Intenta de nuevo.');
        if (await academicYearManager.acknowledgeWelcome() && owner === currentUser?.id) navigateTo('dashboard');
    } catch (error) {
        if (owner !== currentUser?.id) return;
        errorMessage.textContent = 'No se pudo guardar la confirmación. Intenta de nuevo.';
        errorMessage.hidden = false;
    }
}

async function getAcademicYearReportData(academicYearId) {
    const scope = academicYearManager.scope();
    const sb = getSupabaseClient();
    const { data: auth, error: authError } = await sb.auth.getUser();
    if (authError || !auth?.user?.id || auth.user.id !== scope.userId || auth.user.id !== currentUser?.id) {
        throw new Error('Inicia sesión para generar el reporte.');
    }
    if (academicYearId !== scope.yearId) throw new Error('Selecciona el año lectivo que quieres consultar.');
    const { data, error } = await sb.rpc('get_academic_year_report', { p_academic_year_id: academicYearId });
    if (error) throw error;
    if (!academicYearManager.matches(scope) || currentUser?.id !== scope.userId) throw new Error('La cuenta o el año lectivo cambió durante la generación.');
    if (data?.year?.user_id !== scope.userId || data?.year?.id !== academicYearId) throw new Error('No se pudo verificar el propietario del reporte.');
    // The RPC supplies profiles.full_name; metadata is a display-only fallback, never email-derived.
    const raw = { ...data, student_name: ACAcademicReports.getStudentDisplayName(data.student_name, auth.user.user_metadata?.full_name) };
    return ACAcademicReports.normalize(raw, {
        gradeSummary: getSubjectGradeSummary, averageGrade: getAverageGrade, gradeItems: getGradeItems, gradeStatus: getGradeStatus,
        attendance: getAttendanceStats, projectStats: getProjectStats, stageStatus: getProjectStageStatus, taskStatus: normalizeTaskStatus,
        taskVisualStatus: getTaskVisualStatus, priority: getTaskPriorityLabel, level: getLevel,
        dateTime: (date, time) => {
            if (!date) return 'Sin fecha';
            const day = new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${date}T12:00:00-05:00`));
            return `${day}${time ? ` · ${ACEdunityTime.formatTime24ForDisplay(time)}` : ''}`;
        }
    });
}

async function generateAcademicYearReport() {
    if (academicReportGenerating || !academicYearManager.selected() || academicYearManager.state.switching) return;
    const owner = currentUser?.id, yearId = academicYearManager.state.selectedId;
    academicReportGenerating = true; renderAcademicYearSelector();
    try {
        const report = await getAcademicYearReportData(yearId);
        const pdf = await ACAcademicReports.createDocument(report);
        if (owner !== currentUser?.id) throw new Error('La sesión cambió. Vuelve a generar el reporte.');
        await pdf.save(report.filename, { returnPromise: true });
        notify('Reporte académico descargado correctamente.', 'success');
    } catch (error) {
        if (owner === currentUser?.id) notify(error.message || 'No se pudo generar el reporte. Inténtalo de nuevo.', 'error');
    } finally { academicReportGenerating = false; renderAcademicYearSelector(); }
}

async function ensureAcademicYearForUser(userId) {
    if (!userId || userId !== currentUser?.id) throw new Error('La cuenta no coincide con el espacio académico.');
    const year = await academicYearManager.start(getSupabaseClient(), userId);
    window.clearTimeout(academicYearRolloverTimer);
    scheduleAcademicYearRollover();
    return year;
}

function resetAcademicYearSession() {
    window.clearTimeout(academicYearRolloverTimer);
    academicYearManager.reset();
    clearWeeklyActivityState();
}

function clearAcademicYearViews() {
    clearWeeklyActivityState();
    window.ACAcademicNotifications?.stop();
    ACGoogleCalendarManual.reset();
    activeProjectId = '';
    activeProjectTab = 'summary';
    collapsedProjectStages.clear();
    expandedProjectSubtasks.clear();
    subjectFilterText = '';
    backpackFilterText = '';
    backpackSubjectFilter = 'all';
    evaluationSubjectFilter = 'all';
    currentTaskFilter = 'all';
    settingsReminderKey = '';
    workspaceState = getEmptyWorkspace();
    refreshWorkspaceUI();
}

async function selectAcademicYear(id) {
    if (document.querySelector('.quick-modal, .gp-modal, .password-modal') || goalsProjectsSaving || projectMapDownloading || tutorRequestInProgress) {
        renderAcademicYearSelector();
        notify('Cierra el formulario actual antes de cambiar de año lectivo.', 'info');
        return;
    }
    const previous = workspaceState;
    const owner = currentUser?.id;
    try {
        await academicYearManager.select(id, async () => {
            clearAcademicYearViews();
            await syncWorkspaceFromSupabase();
            await window.ACAcademicNotifications?.start({ userId: owner, workspace: loadWorkspace() });
            refreshWorkspaceUI();
        });
        await runSmartReminders({ force: true });
    } catch (error) {
        if (owner === currentUser?.id) {
            workspaceState = previous;
            await window.ACAcademicNotifications?.start({ userId: owner, workspace: loadWorkspace() });
            refreshWorkspaceUI();
            notify(error.message || 'No se pudo cambiar el año lectivo.', 'error');
        }
    } finally { renderAcademicYearSelector(); }
}

function scheduleAcademicYearRollover() {
    // A single daily check and visibility event, never a data polling loop.
    const now = new Date();
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const nextMidnight = new Date(`${localDate}T00:00:00-05:00`).getTime() + 86400000;
    academicYearRolloverTimer = window.setTimeout(checkAcademicYearRollover, Math.max(1000, nextMidnight - now.getTime() + 100));
}

async function checkAcademicYearRollover() {
    window.clearTimeout(academicYearRolloverTimer);
    if (!currentUser?.id || !academicYearManager.selected() || academicYearRolloverInProgress) return;
    const state = academicYearManager.state;
    const cycle = ACAcademicYears.getCurrentAcademicYear().startYear;
    if (state.years.some(year => year.start_year === cycle)) { scheduleAcademicYearRollover(); return; }
    if (state.pending || state.switching || document.querySelector('.quick-modal, .gp-modal') || tutorRequestInProgress) {
        academicYearRolloverTimer = window.setTimeout(checkAcademicYearRollover, 60000);
        return;
    }
    const owner = currentUser.id;
    academicYearRolloverInProgress = true;
    try {
        await ensureAcademicYearForUser(owner);
        clearAcademicYearViews();
        await syncWorkspaceFromSupabase();
        if (owner !== currentUser?.id) return;
        await window.ACAcademicNotifications?.start({ userId: owner, workspace: loadWorkspace() });
        refreshWorkspaceUI();
        maybeShowAcademicYearWelcome();
    } catch (error) { if(owner === currentUser?.id) { notify('No se pudo abrir el nuevo año lectivo. Intenta de nuevo.', 'error'); scheduleAcademicYearRollover(); } }
    finally { academicYearRolloverInProgress = false; }
}
const AUTH_PERSISTENCE_MODE_KEY = 'ac_auth_persistence_mode';
const APP_INSIDE_SESSION_KEY = 'ac_inside_student_app';
const APP_CURRENT_VIEW_SESSION_KEY = 'ac_current_student_view';
const LEGACY_APP_INSIDE_SESSION_KEY = 'ac_inside_app';
const LEGACY_APP_CURRENT_VIEW_SESSION_KEY = 'ac_current_view';
const VALID_APP_VIEWS = new Set([
    'dashboard',
    'subjects',
    'tasks',
    'calendar',
    'evaluations',
    'goals-projects',
    'grades',
    'attendance',
    'ai-assistant',
    'progress',
    'backpack',
    'profile',
    'settings'
]);

function normalizeAppView(view) {
    if (view === 'tutor') return 'ai-assistant';
    return VALID_APP_VIEWS.has(view) ? view : 'dashboard';
}

function rememberAppView(view) {
    const normalizedView = normalizeAppView(view);
    sessionStorage.setItem(APP_INSIDE_SESSION_KEY, 'true');
    sessionStorage.setItem(APP_CURRENT_VIEW_SESSION_KEY, normalizedView);
}

function clearAppViewSession() {
    sessionStorage.removeItem(APP_INSIDE_SESSION_KEY);
    sessionStorage.removeItem(APP_CURRENT_VIEW_SESSION_KEY);
    sessionStorage.removeItem(LEGACY_APP_INSIDE_SESSION_KEY);
    sessionStorage.removeItem(LEGACY_APP_CURRENT_VIEW_SESSION_KEY);
}

function shouldRestoreAppFromSession() {
    return sessionStorage.getItem(APP_INSIDE_SESSION_KEY) === 'true'
        || sessionStorage.getItem(LEGACY_APP_INSIDE_SESSION_KEY) === 'true';
}

function getStoredAppView() {
    return normalizeAppView(
        sessionStorage.getItem(APP_CURRENT_VIEW_SESSION_KEY)
        || sessionStorage.getItem(LEGACY_APP_CURRENT_VIEW_SESSION_KEY)
        || 'dashboard'
    );
}

function logSupabaseError(context, error) {
    if (!error) return;
    console.error("[SUPABASE ERROR]", error);
    console.error("ERROR SUPABASE:", error);
    console.error("Error exacto:", error);
    console.error(`[Supabase][${context}]`, {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        status: error.status,
        full: error
    });
}

function getAuthPersistenceMode() {
    try {
        return localStorage.getItem(AUTH_PERSISTENCE_MODE_KEY) === 'local' ? 'local' : 'session';
    } catch (error) {
        return 'session';
    }
}

let authPersistenceMode = getAuthPersistenceMode();

function setAuthPersistenceMode(remember) {
    authPersistenceMode = remember ? 'local' : 'session';
    try {
        if (remember) {
            localStorage.setItem(AUTH_PERSISTENCE_MODE_KEY, 'local');
        } else {
            localStorage.removeItem(AUTH_PERSISTENCE_MODE_KEY);
        }
    } catch (error) {
        authPersistenceMode = 'session';
    }
}

const supabaseAuthStorage = {
    getItem(key) {
        try {
            const sessionValue = sessionStorage.getItem(key);
            if (sessionValue !== null) return sessionValue;
            return localStorage.getItem(key);
        } catch (error) {
            return null;
        }
    },
    setItem(key, value) {
        try {
            const target = authPersistenceMode === 'local' ? localStorage : sessionStorage;
            const other = authPersistenceMode === 'local' ? sessionStorage : localStorage;
            target.setItem(key, value);
            other.removeItem(key);
        } catch (error) {
            sessionStorage.setItem(key, value);
        }
    },
    removeItem(key) {
        try { sessionStorage.removeItem(key); } catch (error) {}
        try { localStorage.removeItem(key); } catch (error) {}
    }
};

function getSupabaseClient() {
    if (supabaseClient) return supabaseClient;
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        throw new Error('Supabase no pudo cargarse en el navegador.');
    }

    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            persistSession: true,
            storage: supabaseAuthStorage,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    });

    console.log('[Supabase] Cliente iniciado', {
        url: SUPABASE_URL,
        authReady: true,
        persistence: authPersistenceMode
    });

    return supabaseClient;
}

function maskSessionEmail(email = '') {
    const [localPart = '', domain = ''] = String(email).split('@');
    if (!domain) return 'cuenta activa';
    const visible = localPart.slice(0, 2);
    return `${visible}${'*'.repeat(Math.max(2, Math.min(6, localPart.length - 2)))}@${domain}`;
}

function closeSessionChoice() {
    document.getElementById('session-choice-modal')?.remove();
}

function resetAuthForms() {
    document.getElementById('login-form')?.reset();
    document.getElementById('register-form')?.reset();
    document.querySelectorAll('[data-password-toggle]').forEach(toggle => {
        toggle.setAttribute('aria-pressed', 'false');
        toggle.setAttribute('aria-label', 'Mostrar contraseña');
    });
    document.querySelectorAll('#login-form input[type="text"], #register-form input[type="text"]').forEach(input => {
        if (input.id.includes('password')) input.type = 'password';
    });
}

function clearAuthenticatedClientState() {
    authOperationGeneration += 1;
    dashboardAuthorizedUserId = '';
    dirtyWorkspaceSections.clear();
    resourceFileRequests.clear();
    closeSessionChoice();
    setTutorAuthenticatedUser(null);
    switchAppSettingsUser(null);
    resetAcademicYearSession();
    currentUser = null;
    profileState = null;
    workspaceState = mergeWorkspaceState();
    clearAppViewSession();
    localStorage.removeItem('currentUser');
    localStorage.removeItem('acEdunityUser');
    resetAuthForms();
    document.body.classList.remove('is-dashboard', 'student-active');
    document.documentElement.classList.remove('is-dashboard');
    window.ACAcademicNotifications?.stop();
}

function isConfirmedAuthUser(user) {
    return Boolean(user?.email_confirmed_at || user?.confirmed_at);
}

async function getValidatedAuthUser() {
    const sb = getSupabaseClient();
    const { data: sessionData, error: sessionError } = await measureAppOperation('auth session lookup', () => sb.auth.getSession());
    if (sessionError || !sessionData?.session) return null;
    const { data: userData, error: userError } = await measureAppOperation('auth server verification', () => sb.auth.getUser());
    if (userError || !userData?.user || userData.user.id !== sessionData.session.user?.id) return null;
    if (!isConfirmedAuthUser(userData.user)) return null;
    return userData.user;
}

async function discardInvalidAuthSession() {
    accountSwitchInProgress = true;
    try {
        const { error } = await getSupabaseClient().auth.signOut({ scope: 'local' });
        if (error) console.warn('[AUTH] No se pudo descartar la sesión inválida:', error.message);
    } finally {
        accountSwitchInProgress = false;
    }
}

function showEmptyLogin() {
    closeSessionChoice();
    clearAuthMessages();
    resetAuthForms();
    showPage('login-page');
    document.getElementById('login-email')?.focus();
}

async function useAnotherAccount() {
    const generation = ++authOperationGeneration;
    const sb = getSupabaseClient();
    accountSwitchInProgress = true;
    try {
        const { error } = await sb.auth.signOut({ scope: 'local' });
        if (error) {
            logSupabaseError('auth switch account signOut', error);
            notify('No se pudo cerrar la sesión activa. Intenta nuevamente.', 'error');
            return;
        }
        const { data } = await sb.auth.getSession();
        if (generation !== authOperationGeneration || data?.session) {
            notify('No se pudo limpiar la sesión activa. Intenta nuevamente.', 'error');
            return;
        }
        clearAuthenticatedClientState();
        showEmptyLogin();
    } finally {
        accountSwitchInProgress = false;
    }
}

async function continueExistingSession() {
    const generation = ++authOperationGeneration;
    const user = await getValidatedAuthUser();
    if (generation !== authOperationGeneration) return;
    if (!user) {
        clearAuthenticatedClientState();
        notify('La sesión expiró. Inicia sesión nuevamente.', 'error');
        showEmptyLogin();
        return;
    }
    closeSessionChoice();
    await bootstrapAuthenticatedApp(user);
    if (generation !== authOperationGeneration) return;
    dashboardAuthorizedUserId = user.id;
    await showDashboard(getStoredAppView(), { validatedUser: user });
}

function showSessionChoice(user) {
    closeSessionChoice();
    showPage('login-page');
    const publicUser = getPublicUserFromAuth(user);
    const displayName = String(publicUser.name || '').trim();
    const identity = displayName || maskSessionEmail(user.email);
    const modal = document.createElement('div');
    modal.id = 'session-choice-modal';
    modal.className = 'session-choice-modal';
    modal.innerHTML = `
        <div class="session-choice-card" role="dialog" aria-modal="true" aria-labelledby="session-choice-title">
            <div class="session-choice-icon" aria-hidden="true">AC</div>
            <p class="session-choice-eyebrow">Sesión disponible</p>
            <h2 id="session-choice-title">¿Cómo quieres continuar?</h2>
            <p class="session-choice-identity">${escapeHTML(identity)}</p>
            <div class="session-choice-actions">
                <button type="button" class="btn-primary" data-session-action="continue">Continuar como ${escapeHTML(identity)}</button>
                <button type="button" class="btn-secondary" data-session-action="other">Usar otra cuenta</button>
                <button type="button" class="session-choice-cancel" data-session-action="cancel">Cancelar</button>
            </div>
        </div>
    `;
    modal.addEventListener('click', event => {
        const action = event.target.closest('[data-session-action]')?.dataset.sessionAction;
        if (action === 'continue') continueExistingSession();
        if (action === 'other') useAnotherAccount();
        if (action === 'cancel' || event.target === modal) {
            closeSessionChoice();
            showLanding();
        }
    });
    document.body.appendChild(modal);
    modal.querySelector('[data-session-action="continue"]')?.focus();
}

function closePasswordResetModal() {
    document.getElementById('password-reset-modal')?.remove();
}

function closePasswordUpdateModal() {
    document.getElementById('password-update-modal')?.remove();
}

let passwordRecoverySessionPromise = null;

function readAuthCallbackError(search = window.location.search, hash = window.location.hash) {
    const searchParams = new URLSearchParams(search);
    const rawHash = String(hash || '').replace(/^#/, '');
    const hashQuery = rawHash.includes('?')
        ? rawHash.slice(rawHash.indexOf('?') + 1)
        : rawHash.replace(/^reset-password[&]?/, '');
    const hashParams = new URLSearchParams(hashQuery);
    const getParam = name => searchParams.get(name) || hashParams.get(name) || '';
    const error = String(getParam('error')).trim();
    const code = String(getParam('error_code')).trim().toLowerCase();
    const description = String(getParam('error_description')).trim();

    if (!error && !code && !description) return null;

    return {
        error,
        code,
        description,
        source: searchParams.has('error') || searchParams.has('error_code') ? 'search' : 'hash'
    };
}

const passwordRecoveryCallbackErrorAtLoad = readAuthCallbackError();

function getAuthCallbackErrorFromUrl() {
    return readAuthCallbackError() || passwordRecoveryCallbackErrorAtLoad;
}

function clearAuthCallbackErrorFromUrl() {
    window.history.replaceState({}, document.title, window.location.pathname || '/');
}

function handlePasswordRecoveryCallbackError() {
    if (isEmailConfirmationReturn()) return null;

    const callbackError = getAuthCallbackErrorFromUrl();
    if (!callbackError) return null;

    const callbackText = `${callbackError.error} ${callbackError.code} ${callbackError.description}`.toLowerCase();
    const isExpired = callbackError.code === 'otp_expired'
        || callbackText.includes('token has expired')
        || callbackText.includes('already been used')
        || callbackText.includes('already used')
        || callbackText.includes('cannot be reused')
        || callbackText.includes('cannot reuse')
        || callbackText.includes('link is invalid or has expired');

    if (!isExpired) return null;

    clearAuthCallbackErrorFromUrl();
    console.warn('[PASSWORD RECOVERY] Callback rechazado:', {
        code: callbackError.code || 'unknown_auth_error',
        source: callbackError.source
    });

    return { isExpired, code: callbackError.code || 'unknown_auth_error' };
}

function clearPasswordRecoveryResultUrl() {
    window.history.replaceState({}, document.title, '/');
}

function showPasswordRecoveryResult(state = 'expired') {
    const page = document.getElementById('password-recovery-result-page');
    const card = page?.querySelector('[data-recovery-result-state]');
    const title = document.getElementById('password-recovery-result-title');
    const message = document.getElementById('password-recovery-result-message');
    if (!page || !card || !title || !message) return;

    const isSuccess = state === 'success';
    card.dataset.recoveryResultState = isSuccess ? 'success' : 'expired';
    title.textContent = isSuccess ? 'Tu contraseña ha sido actualizada' : 'Este enlace ya fue utilizado';
    message.textContent = isSuccess
        ? 'Tu nueva contraseña se guardó correctamente. Ya puedes continuar utilizando AC Edunity.'
        : 'Por seguridad, los enlaces para cambiar tu contraseña solo pueden utilizarse una vez. Si ya realizaste el cambio, puedes continuar normalmente en AC Edunity.';
    page.querySelectorAll('[data-recovery-expired-only]').forEach(element => {
        element.hidden = isSuccess;
    });

    clearPasswordRecoveryResultUrl();
    showPage('password-recovery-result-page');
    finishBooting();
    window.requestAnimationFrame(() => page.querySelector('[data-recovery-result-action="home"]')?.focus());
}

function leavePasswordRecoveryResult(action = 'home') {
    clearPasswordRecoveryResultUrl();
    if (action === 'request') {
        showEmptyLogin();
        window.requestAnimationFrame(() => openPasswordResetModal());
        return;
    }
    showLanding({ preserveAppView: true });
}

function getPasswordRecoveryTokensFromUrl() {
    const hash = String(window.location.hash || '').replace(/^#/, '');
    const search = String(window.location.search || '').replace(/^\?/, '');
    const tokenFragment = hash.includes('access_token=')
        ? hash.slice(hash.indexOf('access_token='))
        : '';
    const hashParams = new URLSearchParams(tokenFragment || hash.replace(/^reset-password[?&]?/, ''));
    const searchParams = new URLSearchParams(search);

    return {
        accessToken: hashParams.get('access_token') || searchParams.get('access_token') || '',
        refreshToken: hashParams.get('refresh_token') || searchParams.get('refresh_token') || '',
        type: hashParams.get('type') || searchParams.get('type') || ''
    };
}

function getPasswordRecoveryErrorMessage(error) {
    const message = String(error?.message || error || '').toLowerCase();

    if (message.includes('refresh token') || message.includes('jwt') || message.includes('expired') || message.includes('session')) {
        return 'La sesión de recuperación expiró. Solicita un enlace nuevo.';
    }
    if (message.includes('password') || message.includes('weak')) {
        return 'Supabase rechazó la contraseña. Usa una contraseña diferente y segura de al menos 8 caracteres.';
    }
    if (message.includes('fetch') || message.includes('network') || message.includes('connection')) {
        return 'No se pudo conectar con Supabase. Revisa tu conexión e intenta nuevamente.';
    }

    return 'No se pudo actualizar la contraseña. Solicita un enlace nuevo e intenta otra vez.';
}

async function ensurePasswordRecoverySession(sb = getSupabaseClient()) {
    if (passwordRecoverySessionPromise) return passwordRecoverySessionPromise;

    passwordRecoverySessionPromise = (async () => {
        const { data: currentData, error: currentError } = await sb.auth.getSession();
        console.log('[PASSWORD RECOVERY] Sesión existente:', Boolean(currentData?.session));

        if (currentData?.session) {
            return { session: currentData.session, error: null, restored: false };
        }

        const recoveryTokens = getPasswordRecoveryTokensFromUrl();
        const hasRecoveryTokens = Boolean(recoveryTokens.accessToken && recoveryTokens.refreshToken);
        console.log('[PASSWORD RECOVERY] Tokens disponibles en URL:', hasRecoveryTokens);

        if (!hasRecoveryTokens) {
            return { session: null, error: currentError || new Error('Recovery session missing'), restored: false };
        }

        const { data: sessionData, error: sessionError } = await sb.auth.setSession({
            access_token: recoveryTokens.accessToken,
            refresh_token: recoveryTokens.refreshToken
        });

        if (sessionError) {
            console.error('[PASSWORD RECOVERY] setSession falló:', sessionError.message);
            return { session: null, error: sessionError, restored: false };
        }

        const { data: verifiedData, error: verifiedError } = await sb.auth.getSession();
        const verifiedSession = verifiedData?.session || sessionData?.session || null;
        console.log('[PASSWORD RECOVERY] Sesión después de setSession:', Boolean(verifiedSession));
        return { session: verifiedSession, error: verifiedError, restored: Boolean(verifiedSession) };
    })();

    try {
        return await passwordRecoverySessionPromise;
    } finally {
        passwordRecoverySessionPromise = null;
    }
}

async function openPasswordRecoveryFlow(sb = getSupabaseClient()) {
    const { session, error } = await ensurePasswordRecoverySession(sb);
    if (!session) {
        showLanding();
        showToast(getPasswordRecoveryErrorMessage(error), 'error');
        return false;
    }

    clearAppViewSession();
    showLanding();
    openPasswordUpdateModal();
    return true;
}

function openPasswordResetModal(prefillEmail = '') {
    const existingModal = document.querySelector('.quick-modal');
    if (existingModal) existingModal.remove();

    const loginEmail = document.getElementById('login-email')?.value?.trim() || '';
    const emailValue = prefillEmail || loginEmail;
    const modal = document.createElement('div');
    modal.id = 'password-reset-modal';
    modal.className = 'quick-modal password-modal';
    modal.innerHTML = `
        <div class="quick-modal-card password-modal-card" role="dialog" aria-modal="true" aria-label="Restablecer contraseña">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">x</button>
            <h3>Restablecer contraseña</h3>
            <p class="password-modal-text">Ingresa tu correo y te enviaremos un enlace para cambiar tu contraseña.</p>
            <form class="quick-modal-form password-reset-form">
                <label>
                    <span>Correo electrónico</span>
                    <input type="email" name="email" placeholder="tu@email.com" value="${escapeHTML(emailValue)}" required>
                </label>
                <div class="quick-modal-actions password-modal-actions">
                    <button class="btn-secondary btn-small" type="button" data-cancel>Cancelar</button>
                    <button class="btn-primary btn-small" type="submit">Enviar enlace</button>
                </div>
            </form>
        </div>
    `;

    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.classList.contains('quick-modal-close') || event.target.matches('[data-cancel]')) {
            closePasswordResetModal();
        }
    });

    modal.querySelector('form').addEventListener('submit', event => {
        event.preventDefault();
        const email = new FormData(event.currentTarget).get('email');
        handlePasswordReset(email);
    });

    document.body.appendChild(modal);
    modal.querySelector('input')?.focus();
}

function openPasswordUpdateModal() {
    if (document.getElementById('password-update-modal')) return;

    const existingModal = document.querySelector('.quick-modal');
    if (existingModal) existingModal.remove();

    const modal = document.createElement('div');
    modal.id = 'password-update-modal';
    modal.className = 'quick-modal password-modal';
    modal.innerHTML = `
        <div class="quick-modal-card password-modal-card" role="dialog" aria-modal="true" aria-label="Crear nueva contraseña">
            <button class="quick-modal-close" type="button" aria-label="Cerrar">x</button>
            <h3>Crear nueva contraseña</h3>
            <p class="password-modal-text">Escribe tu nueva contraseña para volver a entrar a AC Edunity.</p>
            <form class="quick-modal-form password-update-form">
                <label>
                    <span>Nueva contraseña</span>
                    <span class="password-field-shell">
                        <input type="password" name="newPassword" placeholder="Mínimo 8 caracteres" minlength="8" autocomplete="new-password" required>
                        <button type="button" class="password-toggle" data-password-toggle aria-label="Mostrar contraseña" aria-pressed="false">
                            <svg class="password-toggle-eye-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"></path><circle cx="12" cy="12" r="2.5"></circle></svg>
                            <svg class="password-toggle-eye-closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"></path><path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-2.1 2.9"></path><path d="M6.1 6.1C3.5 8 2 12 2 12s3.5 6 10 6c1.6 0 3-.4 4.2-1"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path></svg>
                        </button>
                    </span>
                </label>
                <label>
                    <span>Confirmar contraseña</span>
                    <span class="password-field-shell">
                        <input type="password" name="confirmPassword" placeholder="Repite la contraseña" minlength="8" autocomplete="new-password" required>
                        <button type="button" class="password-toggle" data-password-toggle aria-label="Mostrar contraseña" aria-pressed="false">
                            <svg class="password-toggle-eye-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"></path><circle cx="12" cy="12" r="2.5"></circle></svg>
                            <svg class="password-toggle-eye-closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"></path><path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-2.1 2.9"></path><path d="M6.1 6.1C3.5 8 2 12 2 12s3.5 6 10 6c1.6 0 3-.4 4.2-1"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path></svg>
                        </button>
                    </span>
                </label>
                <div class="quick-modal-actions password-modal-actions">
                    <button class="btn-secondary btn-small" type="button" data-cancel>Cancelar</button>
                    <button class="btn-primary btn-small" type="submit">Actualizar contraseña</button>
                </div>
            </form>
        </div>
    `;

    modal.addEventListener('click', event => {
        if (event.target === modal || event.target.classList.contains('quick-modal-close') || event.target.matches('[data-cancel]')) {
            closePasswordUpdateModal();
        }
    });

    modal.querySelector('form').addEventListener('submit', event => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        handleUpdatePassword(formData.get('newPassword'), formData.get('confirmPassword'));
    });

    document.body.appendChild(modal);
    modal.querySelector('input')?.focus();
}

async function handlePasswordReset(email) {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) {
        showToast("Ingresa tu correo.", "error");
        return;
    }

    try {
        const sb = getSupabaseClient();
        console.log("[PASSWORD RESET] Enviando correo a:", cleanEmail);

        const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, {
            redirectTo: RESET_REDIRECT_URL
        });

        if (error) {
            console.error("[PASSWORD RESET ERROR]", error);
            logSupabaseError('auth resetPasswordForEmail', error);
            showToast("No se pudo enviar el correo. Revisa el email.", "error");
            return;
        }

        showToast("Te enviamos un enlace para restablecer tu contraseña. Revisa tu correo o spam.", "success");
        closePasswordResetModal();
    } catch (error) {
        console.error("[PASSWORD RESET ERROR]", error);
        showToast("No se pudo enviar el correo. Revisa el email.", "error");
    }
}

async function handleUpdatePassword(newPassword, confirmPassword) {
    const cleanPassword = String(newPassword || '');

    if (cleanPassword.length < 8) {
        showToast("La contraseña debe tener mínimo 8 caracteres.", "error");
        return;
    }

    if (cleanPassword !== String(confirmPassword || '')) {
        showToast("Las contraseñas no coinciden.", "error");
        return;
    }

    try {
        const sb = getSupabaseClient();
        const { session, error: sessionError } = await ensurePasswordRecoverySession(sb);
        console.log('[PASSWORD UPDATE] Sesión válida antes de updateUser:', Boolean(session));

        if (!session) {
            showToast('La sesión de recuperación expiró. Solicita un enlace nuevo.', 'error');
            if (sessionError) {
                console.error('[PASSWORD UPDATE] Sesión ausente:', sessionError.message);
            }
            return;
        }

        const { error } = await sb.auth.updateUser({
            password: cleanPassword
        });

        if (error) {
            console.error('[PASSWORD UPDATE] updateUser falló:', {
                message: error.message,
                code: error.code,
                status: error.status
            });
            logSupabaseError('auth updateUser password', error);
            showToast(getPasswordRecoveryErrorMessage(error), 'error');
            return;
        }

        document.querySelector('#password-update-modal form')?.reset();
        closePasswordUpdateModal();
        clearPasswordRecoveryResultUrl();
        try {
            await sb.auth.signOut();
        } catch (signOutError) {
            console.warn('[PASSWORD UPDATE] La contraseña se actualizó, pero no se pudo cerrar la sesión temporal:', signOutError?.message || signOutError);
        }
        currentUser = null;
        profileState = null;
        workspaceState = mergeWorkspaceState();
        clearAppViewSession();
        showPasswordRecoveryResult('success');
    } catch (error) {
        console.error('[PASSWORD UPDATE] Error inesperado:', error?.message || error);
        showToast(getPasswordRecoveryErrorMessage(error), 'error');
    }
}

function isPasswordRecoveryUrl() {
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    return hash.includes('reset-password') || hash.includes('type=recovery') || search.includes('type=recovery');
}

function getWorkspaceExtrasKey() {
    return `acEdunityExtras:${currentUser?.id || 'guest'}:${academicYearManager.selected()?.id || 'unresolved'}`;
}

function getWorkspaceClone(data) {
    if (typeof structuredClone === 'function') return structuredClone(data);
    return JSON.parse(JSON.stringify(data));
}

function getEmptyWorkspace() {
    return {
        subjects: [],
        tasks: [],
        events: [],
        evaluations: [],
        projects: [],
        goals: [],
        projectStages: [],
        projectSubtasks: [],
        grades: [],
        attendance: [],
        resources: [],
        xp: 0,
        streak: 0,
        recent: [],
        taskMeta: {}
    };
}

function loadWorkspaceExtras() {
    try {
        let raw = localStorage.getItem(getWorkspaceExtrasKey());
        const legacyRaw = currentUser?.id ? localStorage.getItem(`acEdunityExtras:${currentUser.id}`) : null;
        // Only the baseline may read legacy academic extras; other cycles receive global profile extras alone.
        if (!raw && academicYearManager.selected()?.start_year === 2026) raw = legacyRaw;
        const globalProfile = legacyRaw ? JSON.parse(legacyRaw).profileExtras || {} : {};
        if (!raw) return {
            events: [],
            grades: [],
            attendance: [],
            resources: [],
            recent: [],
            taskMeta: {},
            profileExtras: globalProfile,
            tutorHistory: []
        };
        const parsed = JSON.parse(raw);
        return {
            events: Array.isArray(parsed.events) ? parsed.events : [],
            grades: Array.isArray(parsed.grades) ? parsed.grades : [],
            attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
            resources: Array.isArray(parsed.resources) ? parsed.resources : [],
            recent: Array.isArray(parsed.recent) ? parsed.recent : [],
            taskMeta: parsed.taskMeta && typeof parsed.taskMeta === 'object' ? parsed.taskMeta : {},
            profileExtras: parsed.profileExtras && typeof parsed.profileExtras === 'object' ? parsed.profileExtras : globalProfile,
            tutorHistory: Array.isArray(parsed.tutorHistory) ? parsed.tutorHistory : []
        };
    } catch (error) {
        localStorage.removeItem(getWorkspaceExtrasKey());
        return {
            events: [],
            grades: [],
            attendance: [],
            resources: [],
            recent: [],
            taskMeta: {},
            profileExtras: {},
            tutorHistory: []
        };
    }
}

function saveWorkspaceExtras(extras) {
    localStorage.setItem(getWorkspaceExtrasKey(), JSON.stringify(extras));
    if (currentUser?.id) {
        const key = `acEdunityExtras:${currentUser.id}`;
        const previous = JSON.parse(localStorage.getItem(key) || '{}');
        localStorage.setItem(key, JSON.stringify({ ...previous, profileExtras: extras.profileExtras || previous.profileExtras || {} }));
    }
}

function extractTaskMeta(tasks = []) {
    return tasks.reduce((acc, task) => {
        acc[task.id] = {
            emailReminder: !!task.emailReminder,
            email: task.email || ''
        };
        return acc;
    }, {});
}

function getOptionValue(option) {
    if (typeof option === 'string') return option;
    if (option && typeof option === 'object') {
        return option.value ?? option.name ?? option.color ?? option.label ?? '';
    }
    return option == null ? '' : String(option);
}

function getOptionLabel(option) {
    if (typeof option === 'string') return option;
    if (option && typeof option === 'object') {
        return option.label ?? option.name ?? option.value ?? option.color ?? '';
    }
    return option == null ? '' : String(option);
}

function normalizeSubjectColor(color) {
    if (!color) return 'Morado';
    const rawColor = getOptionValue(color);
    const normalizedColor = String(rawColor || '').trim().toLowerCase();
    const match = subjectColorOptions.find(option => {
        const optionValue = String(getOptionValue(option)).trim().toLowerCase();
        const optionLabel = String(getOptionLabel(option)).trim().toLowerCase();
        return optionValue === normalizedColor || optionLabel === normalizedColor;
    });
    return getOptionValue(match) || rawColor || 'Morado';
}

function getAcademicColorValue(color) {
    const rawColor = getOptionValue(color);
    if (typeof rawColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(rawColor.trim())) {
        return rawColor.trim();
    }
    const normalizedColor = normalizeSubjectColor(color);
    return subjectColorMap[normalizedColor] || subjectColorMap[rawColor] || '#38bdf8';
}

function getAcademicCardStyle(color) {
    const safeColor = getAcademicColorValue(color);
    return `--subject-color:${safeColor};--resource-color:${safeColor};--subject-color-soft:color-mix(in srgb, ${safeColor} 22%, transparent);--subject-color-glow:color-mix(in srgb, ${safeColor} 56%, transparent);`;
}

function neonLinesHTML() {
    return `
        <div class="neon-border-lines" aria-hidden="true">
            <span class="neon-line neon-top"></span>
            <span class="neon-line neon-right"></span>
            <span class="neon-line neon-bottom"></span>
            <span class="neon-line neon-left"></span>
        </div>
    `;
}

function normalizeTaskPriority(priority) {
    const value = String(priority || 'media').toLowerCase();
    if (['alta', 'high'].includes(value)) return 'alta';
    if (['baja', 'low'].includes(value)) return 'baja';
    if (['normal'].includes(value)) return 'normal';
    return 'media';
}

function normalizeTaskStatus(status) {
    return String(status || 'pending').toLowerCase() === 'completed' ? 'completed' : 'pending';
}

function mergeWorkspaceState(remoteState = {}) {
    if (!currentUser?.id) {
        ACGoogleCalendarManual.reset();
        resetAcademicYearSession();
    }
    const extras = loadWorkspaceExtras();
    const taskMeta = extras.taskMeta || {};
    const tasks = (remoteState.tasks || []).map(task => ({
        ...task,
        emailReminder: !!taskMeta[task.id]?.emailReminder,
        email: taskMeta[task.id]?.email || currentUser?.email || ''
    }));

    workspaceState = {
        ...getEmptyWorkspace(),
        ...extras,
        ...remoteState,
        subjects: remoteState.subjects || [],
        tasks,
        evaluations: remoteState.evaluations || [],
        projects: remoteState.projects || [],
        goals: remoteState.goals || [],
        projectStages: remoteState.projectStages || [],
        projectSubtasks: remoteState.projectSubtasks || [],
        xp: Number(remoteState.xp || 0),
        streak: Number(remoteState.streak || 0),
        taskMeta
    };

    return workspaceState;
}

function loadWorkspace() {
    if (!workspaceState) {
        workspaceState = mergeWorkspaceState();
    }
    return getWorkspaceClone(workspaceState);
}

function saveWorkspace(workspace) {
    const current = workspaceState || getEmptyWorkspace();
    const merged = {
        ...current,
        ...workspace,
        subjects: Array.isArray(workspace.subjects) ? workspace.subjects : current.subjects,
        tasks: Array.isArray(workspace.tasks) ? workspace.tasks : current.tasks,
        evaluations: Array.isArray(workspace.evaluations) ? workspace.evaluations : current.evaluations
    };

    const extras = loadWorkspaceExtras();
    const nextExtras = {
        ...extras,
        events: merged.events || [],
        grades: merged.grades || [],
        attendance: merged.attendance || [],
        resources: merged.resources || [],
        recent: merged.recent || [],
        taskMeta: extractTaskMeta(merged.tasks || []),
        profileExtras: extras.profileExtras || {},
        tutorHistory: extras.tutorHistory || []
    };

    saveWorkspaceExtras(nextExtras);
    workspaceState = mergeWorkspaceState({
        subjects: merged.subjects || [],
        evaluations: merged.evaluations || [],
        tasks: (merged.tasks || []).map(task => ({
            ...task,
            emailReminder: !!nextExtras.taskMeta[task.id]?.emailReminder,
            email: nextExtras.taskMeta[task.id]?.email || task.email || ''
        })),
        xp: academicYearManager.selected()?.xp || 0,
        streak: academicYearManager.selected()?.streak || 0
    });
}

function getPublicUserFromAuth(user, profile = null) {
    const fullName = profile?.full_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Estudiante';
    return {
        id: user.id,
        email: user.email,
        name: fullName,
        role: profile?.role || 'Estudiante',
        createdAt: profile?.created_at || user.created_at || ''
    };
}

function normalizeInterests(value = '') {
    if (Array.isArray(value)) {
        return value
            .filter(Boolean)
            .map(item => String(item).trim())
            .filter(Boolean);
    }

    if (typeof value === 'string') {
        return value
            .split(',')
            .map(item => item.trim())
            .filter(Boolean);
    }

    return [];
}

function profileInterestsToString(value = '') {
    if (Array.isArray(value) || typeof value === 'string') return normalizeInterests(value).join(', ');
    if (value && typeof value === 'object') return normalizeInterests(Object.values(value)).join(', ');
    return String(value || '');
}

async function ensureProfileRow(user, fallbackName = '') {
    const sb = getSupabaseClient();
    const { data: existing, error: selectError } = await sb
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

    if (selectError) {
        logSupabaseError('profiles select own', selectError);
        throw selectError;
    }

    if (existing) {
        console.log('[Supabase] Perfil ya existente para usuario actual', {
            userId: user.id,
            profile: existing
        });
        if ((!existing.full_name || !existing.role) && (fallbackName || user.email)) {
            const patch = {
                full_name: existing.full_name || fallbackName || user.email.split('@')[0],
                role: existing.role || 'Estudiante'
            };
            const { data: updated, error: updateError } = await sb
                .from('profiles')
                .update(patch)
                .eq('id', user.id)
                .select()
                .single();

            if (updateError) {
                logSupabaseError('profiles update own', updateError);
                throw updateError;
            }
            console.log('[Supabase] Perfil actualizado', updated);
            return updated;
        }
        return existing;
    }

    const payload = {
        id: user.id,
        full_name: fallbackName || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Estudiante',
        role: 'Estudiante',
        xp: 0,
        streak: 0,
        level: 1,
        study_area: '',
        bio: '',
        interests: [],
        avatar_type: 'initials',
        avatar_url: ''
    };

    const { data: created, error: insertError } = await sb
        .from('profiles')
        .insert(payload)
        .select()
        .single();

    if (insertError) {
        logSupabaseError('profiles insert own', insertError);
        throw insertError;
    }
    console.log('[Supabase] Perfil creado en profiles', created);
    return created;
}

async function syncWorkspaceFromSupabase({ profile = null } = {}) {
    if (!currentUser?.id) {
        profileState = null;
        workspaceState = mergeWorkspaceState();
        return workspaceState;
    }

    const scope = academicYearManager.scope();
    if (!scope.yearId) throw new Error('No hay un año lectivo seleccionado.');
    const sb = getSupabaseClient();
    const [profileRes, subjectsRes, tasksRes, eventsRes, evaluationsRes, attendanceRes, resourcesRes, gradesRes, projectsRes, goalsRes, stagesRes, subtasksRes] = await Promise.all([
        profile?.id === currentUser.id
            ? Promise.resolve({ data: profile, error: null })
            : sb.from('profiles').select('*').eq('id', currentUser.id).maybeSingle(),
        academicTable('subjects').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: true }),
        academicTable('tasks').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false }),
        academicTable('events').select('*').eq('user_id', currentUser.id).order('event_date', { ascending: true }),
        academicTable('evaluations').select('*').eq('user_id', currentUser.id).order('evaluation_date', { ascending: true }),
        academicTable('attendance').select('*').eq('user_id', currentUser.id).order('date', { ascending: false }),
        measureAppOperation('data resource metadata', () => academicTable('resources').select(RESOURCE_METADATA_COLUMNS).eq('user_id', currentUser.id).order('created_at', { ascending: false })),
        academicTable('grades').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false }),
        academicTable('projects').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false }),
        academicTable('goals').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false }),
        academicTable('project_stages').select('*').eq('user_id', currentUser.id).order('position', { ascending: true }),
        academicTable('project_subtasks').select('*').eq('user_id', currentUser.id).order('position', { ascending: true })
    ]);

    if (profileRes.error) {
        logSupabaseError('profiles sync select', profileRes.error);
        throw profileRes.error;
    }
    if (subjectsRes.error) {
        logSupabaseError('subjects sync select', subjectsRes.error);
        throw subjectsRes.error;
    }
    if (tasksRes.error) {
        logSupabaseError('tasks sync select', tasksRes.error);
        throw tasksRes.error;
    }
    if (eventsRes.error) {
        logSupabaseError('events sync select', eventsRes.error);
        throw eventsRes.error;
    }
    if (evaluationsRes.error) {
        logSupabaseError('evaluations sync select', evaluationsRes.error);
        throw evaluationsRes.error;
    }
    if (attendanceRes.error) {
        logSupabaseError('attendance sync select', attendanceRes.error);
        throw attendanceRes.error;
    }
    if (resourcesRes.error) {
        logSupabaseError('resources sync select', resourcesRes.error);
        throw resourcesRes.error;
    }
    if (gradesRes.error) {
        logSupabaseError('grades sync select', gradesRes.error);
        throw gradesRes.error;
    }
    for (const [label, response] of [['projects', projectsRes], ['goals', goalsRes], ['project_stages', stagesRes], ['project_subtasks', subtasksRes]]) {
        if (response.error) {
            logSupabaseError(`${label} sync select`, response.error);
            throw response.error;
        }
    }

    if (!academicYearManager.matches(scope)) throw new Error('El año lectivo cambió durante la carga.');
    profileState = profileRes.data || {
        id: currentUser.id,
        full_name: currentUser.name,
        role: currentUser.role || 'Estudiante',
        xp: 0,
        streak: 0,
        level: 1,
        study_area: '',
        bio: '',
        interests: [],
        avatar_type: 'initials',
        avatar_url: '',
        created_at: currentUser.createdAt || ''
    };

    currentUser = {
        ...currentUser,
        name: profileState.full_name || currentUser.name,
        role: profileState.role || 'Estudiante',
        createdAt: profileState.created_at || currentUser.createdAt || ''
    };
    localStorage.setItem('currentUser', JSON.stringify(currentUser));

    const subjects = (subjectsRes.data || []).map(subject => ({
        id: subject.id,
        name: subject.name,
        icon: subject.icon || '',
        color: normalizeSubjectColor(subject.color),
        createdAt: subject.created_at || ''
    }));

    const subjectMap = new Map(subjects.map(subject => [subject.id, subject.name]));
    const tasks = (tasksRes.data || []).map(task => ({
        id: task.id,
        subjectId: task.subject_id || '',
        subject: subjectMap.get(task.subject_id) || '',
        title: task.title,
        description: task.description || '',
        due: task.due_date || '',
        dueTime: String(task.due_time || '').slice(0, 5),
        priority: normalizeTaskPriority(task.priority),
        status: normalizeTaskStatus(task.status),
        remindersEnabled: task.reminders_enabled === true,
        createdAt: task.created_at || ''
    }));

    const events = (eventsRes.data || []).map(event => ({
        id: event.id,
        subjectId: event.subject_id || '',
        subject: subjectMap.get(event.subject_id) || '',
        title: event.title || '',
        type: event.type || 'evento',
        date: event.event_date || '',
        day: event.event_date || '',
        time: String(event.event_time || '').slice(0, 5),
        description: event.description || '',
        remindersEnabled: event.reminders_enabled === true,
        createdAt: event.created_at || ''
    }));

    const evaluations = (evaluationsRes.data || []).map(evaluation => ({
        id: evaluation.id,
        subjectId: evaluation.subject_id || '',
        subject: subjectMap.get(evaluation.subject_id) || 'Materia eliminada',
        title: evaluation.title || '',
        type: evaluation.evaluation_type || 'Examen',
        date: evaluation.evaluation_date || '',
        time: String(evaluation.evaluation_time || '').slice(0, 5),
        topics: Array.isArray(evaluation.topics) ? evaluation.topics.filter(Boolean) : [],
        description: evaluation.description || '',
        status: evaluation.status || 'pending',
        priority: evaluation.priority || 'medium',
        showInCalendar: evaluation.show_in_calendar !== false,
        remindersEnabled: evaluation.reminders_enabled === true,
        createdAt: evaluation.created_at || '',
        updatedAt: evaluation.updated_at || ''
    }));

    const projects = (projectsRes.data || []).map(row => mapProjectRow(row, subjectMap));
    const goals = (goalsRes.data || []).map(row => mapGoalRow(row, subjectMap));
    const projectStages = (stagesRes.data || []).map(mapProjectStageRow);
    const projectSubtasks = (subtasksRes.data || []).map(mapProjectSubtaskRow);

    const attendance = (attendanceRes.data || []).map(record => ({
        id: record.id,
        subjectId: record.subject_id || '',
        subject: subjectMap.get(record.subject_id) || 'General',
        date: record.date || '',
        status: record.status || 'Asisti',
        createdAt: record.created_at || ''
    }));

    const resources = (resourcesRes.data || []).map(resource => ({
        id: resource.id,
        subjectId: resource.subject_id || '',
        subject: subjectMap.get(resource.subject_id) || 'General',
        title: resource.title || '',
        fileName: resource.file_name || 'PDF',
        fileDataUrl: resource.file_url || '',
        fileUrl: resource.file_url || '',
        fileLoaded: Object.prototype.hasOwnProperty.call(resource, 'file_url'),
        fileMime: 'application/pdf',
        description: resource.description || '',
        content: resource.description || '',
        type: 'PDF',
        tag: resource.tag || 'Apunte',
        uploadedAt: resource.created_at || new Date().toISOString(),
        usedAI: Boolean(resource.used_ai || resource.usedAI)
    }));

    const gradeRows = gradesRes.data || [];
    const gradeIds = gradeRows.map(grade => grade.id).filter(Boolean);
    let gradeItemsRows = [];
    if (gradeIds.length) {
        const gradeItemsRes = await measureAppOperation('data grade items', () => academicTable('grade_items')
            .select('*')
            .in('grade_id', gradeIds)
            .order('item_date', { ascending: true }));

        if (gradeItemsRes.error) {
            logSupabaseError('grade_items sync select', gradeItemsRes.error);
            throw gradeItemsRes.error;
        }
        gradeItemsRows = gradeItemsRes.data || [];
    }

    const gradeItemsByGrade = gradeItemsRows.reduce((acc, item) => {
        if (!acc[item.grade_id]) acc[item.grade_id] = [];
        acc[item.grade_id].push({
            id: item.id,
            activity: item.activity || '',
            date: item.item_date || '',
            value: Number(item.value || 0)
        });
        return acc;
    }, {});

    const grades = gradeRows.map(grade => {
        const items = gradeItemsByGrade[grade.id] || [];
        return {
            id: grade.id,
            subjectId: grade.subject_id || '',
            subject: subjectMap.get(grade.subject_id) || 'General',
            period: grade.period || 'p1',
            category: grade.category || 'partial1',
            evaluation: grade.evaluation || 'Calificación',
            value: Number(grade.final_value || 0),
            finalValue: Number(grade.final_value || 0),
            date: getFirstGradeItemDate(items),
            observation: grade.observation || '',
            items,
            createdAt: grade.created_at || ''
        };
    });

    if (!academicYearManager.matches(scope)) throw new Error('El año lectivo cambió durante la carga.');
    return mergeWorkspaceState({
        subjects,
        tasks,
        events,
        evaluations,
        projects,
        goals,
        projectStages,
        projectSubtasks,
        attendance,
        resources,
        grades,
        xp: Number(academicYearManager.selected()?.xp || 0),
        streak: Number(academicYearManager.selected()?.streak || 0)
    });
}

const welcomeEmailRequests = new Set();

function requestWelcomeEmailForConfirmedUser(user) {
    const confirmedAt = user?.email_confirmed_at || user?.confirmed_at;
    if (!user?.id || !user?.email || !confirmedAt || welcomeEmailRequests.has(user.id)) return;

    welcomeEmailRequests.add(user.id);
    Promise.resolve()
        .then(async () => {
            const { data, error } = await getSupabaseClient().functions.invoke('welcome-email', {
                body: {}
            });

            if (error || !data?.ok) {
                welcomeEmailRequests.delete(user.id);
                console.warn('[WELCOME EMAIL] Envío aplazado:', {
                    message: error?.message || data?.error || 'Respuesta no válida'
                });
                return;
            }

            console.info('[WELCOME EMAIL] Estado:', data.status || 'processed');
        })
        .catch(error => {
            welcomeEmailRequests.delete(user.id);
            console.warn('[WELCOME EMAIL] Envío aplazado:', {
                message: error instanceof Error ? error.message : 'Error desconocido'
            });
        });
}

async function bootstrapAuthenticatedApp(user, fallbackName = '') {
    const generation = authOperationGeneration;
    const startedAt = performance.now();
    setTutorAuthenticatedUser(user);
    currentUser = getPublicUserFromAuth(user);
    // Apply this account's existing preferences immediately; remote preferences
    // and notices must not hold the academic workspace behind another round trip.
    const preferencesReady = switchAppSettingsUser(user, { deferReminders: true })
        .catch(error => console.warn('[SETTINGS] Preferencias aplazadas:', error?.message || 'network_error'));
    // Both operations depend only on the already validated Auth user. The year
    // RPC references auth.users, not profiles; academic queries still wait for both.
    const [profile] = await Promise.all([
        measureAppOperation('data profile', () => ensureProfileRow(user, fallbackName)),
        measureAppOperation('data academic year', () => ensureAcademicYearForUser(user.id))
    ]);
    if (generation !== authOperationGeneration) throw new Error('La sesión cambió durante la carga.');
    currentUser = getPublicUserFromAuth(user, profile);
    console.log('[Supabase] Usuario autenticado validado', { userId: user.id });
    localStorage.setItem('currentUser', JSON.stringify(currentUser));
    requestWelcomeEmailForConfirmedUser(user);
    await measureAppOperation('data initial academic workspace', () => syncWorkspaceFromSupabase({ profile }));
    if (generation !== authOperationGeneration) throw new Error('La sesión cambió durante la carga.');
    const scope = academicYearManager.scope();
    const stillCurrent = () => generation === authOperationGeneration && currentUser?.id === user.id && academicYearManager.matches(scope);
    dashboardAuthorizedUserId = user.id;
    updateDashboardGreeting();
    logAppTiming('authenticated workspace', startedAt);
    // Yield the first frame to the validated, fully loaded academic view.
    window.requestAnimationFrame(() => {
        if (!stillCurrent()) return;
        void window.ACAcademicNotifications?.start({ userId: user.id, workspace: loadWorkspace() })
            .catch(error => console.warn('[ACADEMIC NOTIFICATIONS] Carga aplazada:', error?.message || 'network_error'));
    });
    void preferencesReady.then(() => {
        if (stillCurrent()) return runSmartReminders();
    }).catch(error => console.warn('[SETTINGS] Preferencias aplazadas:', error?.message || 'network_error'));
}

async function updateProfileProgress(deltaXp, { bumpStreak = false } = {}) {
    const scope = academicYearManager.scope();
    if (!currentUser?.id || !scope.yearId || academicYearManager.state.historical) return;
    const { data, error } = await getSupabaseClient().rpc('increment_academic_year_progress', {
        p_year_id: scope.yearId, p_delta: Number(deltaXp || 0), p_bump_streak: bumpStreak
    });
    if (error) throw error;
    const progress = Array.isArray(data) ? data[0] : data;
    if (!academicYearManager.matches(scope) || !progress) return;
    academicYearManager.updateProgress(progress);
    if (workspaceState) { workspaceState.xp = progress.xp; workspaceState.streak = progress.streak; }
}

function pushRecentMessage(text) {
    const extras = loadWorkspaceExtras();
    extras.recent = [
        { text, time: 'Ahora' },
        ...(extras.recent || [])
    ].slice(0, 6);
    saveWorkspaceExtras(extras);

    if (workspaceState) {
        workspaceState.recent = extras.recent;
    }
}

function getCurrentUserProfile() {
    const extras = loadWorkspaceExtras().profileExtras || {};
    const safeName = currentUser?.name || profileState?.full_name || 'Estudiante';
    const supabaseInterests = profileInterestsToString(profileState?.interests);
    const fallbackAvatarStyle = extras.avatarStyle || 'initials';
    const avatarType = profileState?.avatar_type || fallbackAvatarStyle;
    const avatarUrl = profileState?.avatar_url || '';
    return {
        name: safeName,
        role: profileState?.role || 'Estudiante',
        career: profileState?.study_area || extras.career || '',
        bio: profileState?.bio || extras.bio || '',
        interests: supabaseInterests || extras.interests || '',
        avatarStyle: avatarType,
        avatarText: avatarUrl || extras.avatarText || '',
        avatarUrl,
        createdAt: profileState?.created_at || currentUser?.createdAt || '',
        goals: Array.isArray(extras.goals) ? extras.goals : []
    };
}

async function uploadProfileAvatar(file) {
    if (!currentUser?.id) throw new Error('No hay usuario activo.');
    if (!(file instanceof File) || file.size === 0) return '';
    if (!file.type || !file.type.startsWith('image/')) {
        throw new Error('Selecciona un archivo de imagen válido.');
    }
    if (file.size > 2 * 1024 * 1024) {
        throw new Error('La imagen debe pesar maximo 2MB.');
    }

    const sb = getSupabaseClient();
    const extension = (file.name.split('.').pop() || file.type.split('/').pop() || 'png')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 8) || 'png';
    const filePath = `${currentUser.id}/avatar-${Date.now()}.${extension}`;

    console.log('[PROFILE AVATAR] subiendo avatar', { path: filePath, size: file.size, type: file.type });
    const { error: uploadError } = await sb.storage
        .from('profile-avatars')
        .upload(filePath, file, {
            cacheControl: '3600',
            upsert: true,
            contentType: file.type
        });

    if (uploadError) {
        logSupabaseError('profile avatar upload', uploadError);
        throw uploadError;
    }

    const { data } = sb.storage.from('profile-avatars').getPublicUrl(filePath);
    return data?.publicUrl || '';
}

async function saveCurrentUserProfile(profileUpdates = {}) {
    if (!currentUser?.id) return;

    const extras = loadWorkspaceExtras();
    const currentProfile = getCurrentUserProfile();
    const avatarFile = profileUpdates.avatarFile instanceof File && profileUpdates.avatarFile.size > 0
        ? profileUpdates.avatarFile
        : null;

    extras.profileExtras = {
        ...(extras.profileExtras || {}),
        career: profileUpdates.career ?? extras.profileExtras?.career ?? currentProfile.career ?? '',
        bio: profileUpdates.bio ?? extras.profileExtras?.bio ?? currentProfile.bio ?? '',
        interests: profileUpdates.interests ?? extras.profileExtras?.interests ?? currentProfile.interests ?? '',
        avatarStyle: profileUpdates.avatarStyle ?? extras.profileExtras?.avatarStyle ?? currentProfile.avatarStyle ?? 'initials',
        avatarText: profileUpdates.avatarText ?? extras.profileExtras?.avatarText ?? currentProfile.avatarText ?? '',
        goals: profileUpdates.goals ?? extras.profileExtras?.goals ?? []
    };
    saveWorkspaceExtras(extras);

    if (profileUpdates.name !== undefined) {
        currentUser.name = profileUpdates.name;
        localStorage.setItem('currentUser', JSON.stringify(currentUser));
        if (profileState) profileState.full_name = profileUpdates.name;
    }
    if (profileUpdates.role !== undefined && profileState) {
        profileState.role = profileUpdates.role;
    }

    const shouldPersistRemote = ['name', 'role', 'career', 'bio', 'interests', 'avatarStyle', 'avatarText'].some(key => key in profileUpdates) || !!avatarFile;
    if (!shouldPersistRemote) return;

    const sb = getSupabaseClient();
    const { data: userData, error: userError } = await sb.auth.getUser();
    if (userError) {
        logSupabaseError('profiles getUser', userError);
        throw userError;
    }
    const user = userData?.user;
    if (!user?.id) throw new Error('No hay sesión activa para guardar el perfil.');

    let avatarUrl = profileUpdates.avatarText ?? currentProfile.avatarUrl ?? currentProfile.avatarText ?? '';
    let avatarType = profileUpdates.avatarStyle ?? currentProfile.avatarStyle ?? 'initials';

    if (avatarFile) {
        avatarUrl = await uploadProfileAvatar(avatarFile);
        avatarType = 'custom';
        extras.profileExtras.avatarStyle = 'custom';
        extras.profileExtras.avatarText = avatarUrl;
        saveWorkspaceExtras(extras);
    }

    const payload = {
        id: user.id,
        full_name: profileUpdates.name ?? currentProfile.name ?? currentUser.name ?? user.email?.split('@')[0] ?? 'Estudiante',
        role: profileUpdates.role ?? currentProfile.role ?? 'Estudiante',
        study_area: profileUpdates.career ?? currentProfile.career ?? '',
        bio: profileUpdates.bio ?? currentProfile.bio ?? '',
        interests: normalizeInterests(profileUpdates.interests ?? currentProfile.interests),
        avatar_type: avatarUrl ? 'custom' : avatarType || 'initials',
        avatar_url: avatarUrl || null,
        updated_at: new Date().toISOString()
    };

    console.log('[PROFILE] guardando perfil en Supabase', { id: payload.id, avatar_type: payload.avatar_type });
    const { data, error } = await sb
        .from('profiles')
        .upsert(payload, { onConflict: 'id' })
        .select()
        .single();

    if (error) {
        console.error('Error guardando perfil:', error);
        logSupabaseError('profiles upsert own', error);
        throw error;
    }

    const { data: savedProfile, error: reloadError } = await sb
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

    if (reloadError) {
        console.error('Error guardando perfil:', reloadError);
        logSupabaseError('profiles reload own', reloadError);
        throw reloadError;
    }

    profileState = savedProfile || data;
    currentUser = getPublicUserFromAuth(user, profileState);
    localStorage.setItem('currentUser', JSON.stringify(currentUser));
    console.log('[PROFILE] perfil guardado correctamente', { id: profileState.id });
}

async function removeCustomProfileAvatar() {
    if (!currentUser?.id) return;

    const confirmed = window.confirm('¿Seguro que quieres borrar tu foto de perfil?');
    if (!confirmed) return;

    try {
        const sb = getSupabaseClient();
        const { data: userData, error: userError } = await sb.auth.getUser();
        if (userError) {
            logSupabaseError('profiles getUser remove avatar', userError);
            throw userError;
        }

        const user = userData?.user;
        if (!user?.id) throw new Error('No hay sesión activa para borrar el avatar.');

        console.log('[PROFILE AVATAR] borrando avatar personalizado', { id: user.id });
        const { data, error } = await sb
            .from('profiles')
            .update({
                avatar_url: null,
                avatar_type: 'initials',
                updated_at: new Date().toISOString()
            })
            .eq('id', user.id)
            .select()
            .single();

        if (error) {
            console.error('Error guardando perfil:', error);
            logSupabaseError('profiles remove avatar', error);
            throw error;
        }

        profileState = data;
        const extras = loadWorkspaceExtras();
        extras.profileExtras = {
            ...(extras.profileExtras || {}),
            avatarStyle: 'initials',
            avatarText: ''
        };
        saveWorkspaceExtras(extras);

        currentUser = getPublicUserFromAuth(user, profileState);
        localStorage.setItem('currentUser', JSON.stringify(currentUser));

        const fileInput = document.querySelector('.quick-modal-form input[name="avatarFile"]');
        if (fileInput) fileInput.value = '';
        const removeButton = document.querySelector('.remove-avatar-btn');
        if (removeButton) removeButton.disabled = true;

        refreshWorkspaceUI();
        notify('Avatar eliminado. Volviste a usar tus iniciales.', 'success');
    } catch (error) {
        console.error('[PROFILE AVATAR REMOVE ERROR]', error);
        notify('No se pudo borrar el avatar. Intenta otra vez.', 'error');
    }
}

function hasCustomProfileAvatar(profile = getCurrentUserProfile()) {
    const avatarValue = String(profile?.avatarUrl || profile?.avatarText || profileState?.avatar_url || '').trim();
    return Boolean(
        avatarValue ||
        profileState?.avatar_type === 'custom' ||
        profile?.avatarStyle === 'custom'
    );
}

function setupProfileAvatarUploadControls(canRemoveAvatar) {
    const avatarInput = document.querySelector('.quick-modal-form input[name="avatarFile"]');
    const avatarLabel = avatarInput?.closest('label');
    if (!avatarInput || !avatarLabel) return;

    let row = avatarLabel.querySelector('.avatar-upload-row');
    if (!row) {
        row = document.createElement('div');
        row.className = 'avatar-upload-row';
        avatarInput.parentNode.insertBefore(row, avatarInput);
        row.appendChild(avatarInput);
    }

    let removeButton = row.querySelector('.remove-avatar-btn');
    if (!removeButton) {
        removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'remove-avatar-btn';
        removeButton.textContent = 'Borrar avatar';
        removeButton.addEventListener('click', removeCustomProfileAvatar);
        row.appendChild(removeButton);
    }

    removeButton.disabled = !canRemoveAvatar;
}

function openProfileForm() {
    const profile = getCurrentUserProfile();
    const hasCustomAvatar = hasCustomProfileAvatar(profile);
    openQuickForm({
        title: 'Editar perfil',
        submitLabel: 'Guardar perfil',
        fields: [
            { name: 'name', label: 'Nombre', value: profile.name, placeholder: 'Tu nombre' },
            { name: 'career', label: 'Carrera o area de estudio', value: profile.career, placeholder: 'Ej: Informatica' },
            { name: 'bio', label: 'Descripción personal', type: 'textarea', rows: 3, value: profile.bio, placeholder: 'Ej: Construyendo mi camino de aprendizaje.' },
            { name: 'interests', label: 'Intereses', value: profile.interests, placeholder: 'Ej: IA educativa, programación, robótica' },
            { name: 'avatarFile', label: 'Subir foto o imagen personalizada', type: 'file', accept: 'image/*', required: false }
        ],
        onSubmit: async values => {
            try {
                await saveCurrentUserProfile({
                    name: values.name.trim(),
                    career: values.career.trim(),
                    bio: values.bio.trim(),
                    interests: values.interests.trim(),
                    avatarFile: values.avatarFile
                });
                refreshWorkspaceUI();
                notify('Perfil actualizado.', 'success');
            } catch (error) {
                console.error('[PROFILE ERROR]', error);
                notify('No se pudo guardar el perfil. Revisa los datos e intenta otra vez.', 'error');
            }
        }
    });

    setupProfileAvatarUploadControls(hasCustomAvatar);
}

function showLanding(options = {}) {
    dashboardAuthorizedUserId = '';
    if (!options.preserveAppView) {
        clearAppViewSession();
    }
    clearAuthMessages();
    ['login-email', 'login-password', 'register-name', 'register-email', 'register-password', 'register-password-confirmation'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.value = '';
    });
    showPage('landing-page');
    resetLandingReveal();
    finishBooting();
    console.log("[APP] Mostrando landing");
}

async function showDashboard(sectionId = 'dashboard', options = {}) {
    const dashboardStartedAt = performance.now();
    const generation = authOperationGeneration;
    let authUser = options.validatedUser || null;
    if (!authUser || dashboardAuthorizedUserId !== authUser.id) {
        authUser = await getValidatedAuthUser();
    }
    if (generation !== authOperationGeneration) return;
    if (!authUser || !isConfirmedAuthUser(authUser) || !currentUser || currentUser.id !== authUser.id || dashboardAuthorizedUserId !== authUser.id) {
        await discardInvalidAuthSession();
        clearAuthenticatedClientState();
        showLanding();
        notify('Valida tu sesión antes de entrar al panel.', 'info');
        return;
    }

    const appPage = document.getElementById('app-page');
    if (!appPage) {
        console.error('[LOGIN] No se encontro #app-page para mostrar el dashboard');
        return;
    }

    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });

    appPage.classList.add('active');
    document.documentElement.classList.remove('landing-mode', 'is-landing');
    document.documentElement.classList.add('is-dashboard');
    document.body.classList.remove('landing-mode', 'is-landing');
    document.body.classList.add('is-dashboard');
    document.body.classList.remove('landing-active');
    document.body.classList.add('student-active');
    const targetSection = normalizeAppView(sectionId);
    rememberAppView(targetSection);
    currentSection = targetSection;

    applySidebarCollapsedState();

    try {
        updateDashboardGreeting();
        refreshWorkspaceUI();
        applyDashboardModulePreferences();
        navigateTo(targetSection);
    } catch (error) {
        console.error('[LOGIN] Error renderizando dashboard:', error);
        const dashboardSection = document.getElementById('dashboard');
        if (dashboardSection) {
            document.querySelectorAll('.section').forEach(section => section.classList.remove('active'));
            dashboardSection.classList.add('active');
            rememberAppView('dashboard');
            currentSection = 'dashboard';
        }
    }

    window.scrollTo(0, 0);
    finishBooting();
    maybeShowAcademicYearWelcome();
    logAppTiming('dashboard render', dashboardStartedAt);
    if (Number.isFinite(options.startedAt)) {
        window.requestAnimationFrame(() => {
            if (generation === authOperationGeneration && dashboardAuthorizedUserId === authUser.id) {
                logAppTiming(`${options.source || 'app'} dashboard interactive`, options.startedAt);
            }
        });
    }
}

function showApp() {
    showDashboard('dashboard');
}

const SIGNUP_PASSWORD_MIN_LENGTH = 6;
const SIGNUP_EMAIL_REDIRECT_URL = 'https://edunity.me/?email-confirmed=1';
const SIGNUP_CONFIRMATION_MESSAGE = 'Cuenta creada. Revisa tu correo y confirma tu cuenta antes de iniciar sesión.';
const EMAIL_CONFIRMATION_SUCCESS_MESSAGE = 'Correo confirmado. Inicia sesión cuando quieras.';
const EMAIL_CONFIRMATION_INVALID_MESSAGE = 'El enlace de confirmación no es válido o ha vencido. Solicita un nuevo correo.';
const RECENT_EMAIL_CONFIRMATION_KEY = 'acEdunityRecentEmailConfirmation';
const RECENT_EMAIL_CONFIRMATION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
let resendConfirmationInProgress = false;

function isEmailConfirmationReturn() {
    return new URLSearchParams(window.location.search).get('email-confirmed') === '1';
}

function clearEmailConfirmationMarker() {
    const url = new URL(window.location.href);
    url.searchParams.delete('email-confirmed');
    if (url.hash.includes('access_token') || url.hash.includes('refresh_token') || url.hash.includes('error_code')) url.hash = '';
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
}

function getEmailConfirmationErrorCode() {
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    return String(searchParams.get('error_code') || hashParams.get('error_code') || '').trim().toLowerCase();
}

function rememberSuccessfulEmailConfirmation() {
    try {
        localStorage.setItem(RECENT_EMAIL_CONFIRMATION_KEY, String(Date.now()));
    } catch (error) {
        console.warn('[EMAIL CONFIRMATION] No se pudo guardar el comprobante local:', error?.message || error);
    }
}

function hasRecentSuccessfulEmailConfirmation() {
    try {
        const confirmedAt = Number(localStorage.getItem(RECENT_EMAIL_CONFIRMATION_KEY));
        return Number.isFinite(confirmedAt)
            && confirmedAt > 0
            && Date.now() - confirmedAt <= RECENT_EMAIL_CONFIRMATION_MAX_AGE_MS;
    } catch (error) {
        console.warn('[EMAIL CONFIRMATION] No se pudo leer el comprobante local:', error?.message || error);
        return false;
    }
}

async function resendSignupConfirmation(email, pageId = 'login') {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail || resendConfirmationInProgress) return;

    resendConfirmationInProgress = true;
    try {
        const { error } = await getSupabaseClient().auth.resend({
            type: 'signup',
            email: cleanEmail,
            options: {
                emailRedirectTo: SIGNUP_EMAIL_REDIRECT_URL
            }
        });
        if (error) throw error;
        showToast('Si la dirección es válida, recibirás un nuevo correo de confirmación.', 'success');
    } catch (error) {
        logSupabaseError('auth resend signup confirmation', error);
        setAuthMessage(pageId, translateSupabaseError(error?.message), 'error');
    } finally {
        resendConfirmationInProgress = false;
    }
}

async function showConfirmedAccountLogin(sb) {
    const confirmationErrorCode = getEmailConfirmationErrorCode();
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    let confirmedUser = null;

    if (!sessionError && sessionData?.session) {
        const { data: userData, error: userError } = await sb.auth.getUser();
        if (!userError && isConfirmedAuthUser(userData?.user)) {
            confirmedUser = userData.user;
        }
    }

    if (!confirmedUser) {
        const isUsedOrExpiredToken = confirmationErrorCode === 'otp_expired';
        const wasRecentlyConfirmed = isUsedOrExpiredToken && hasRecentSuccessfulEmailConfirmation();
        clearEmailConfirmationMarker();
        showEmptyLogin();
        finishBooting();
        setAuthMessage(
            'login',
            wasRecentlyConfirmed ? EMAIL_CONFIRMATION_SUCCESS_MESSAGE : EMAIL_CONFIRMATION_INVALID_MESSAGE,
            wasRecentlyConfirmed ? 'success' : 'error'
        );
        return;
    }

    rememberSuccessfulEmailConfirmation();
    accountSwitchInProgress = true;
    try {
        await sb.auth.signOut({ scope: 'local' });
    } finally {
        accountSwitchInProgress = false;
    }
    clearAuthenticatedClientState();
    clearEmailConfirmationMarker();
    showEmptyLogin();
    finishBooting();
    setAuthMessage('login', EMAIL_CONFIRMATION_SUCCESS_MESSAGE, 'success');
}

function invalidateRegisterField(input, message) {
    if (!input) return;
    input.setCustomValidity(message);
    input.setAttribute('aria-invalid', 'true');
    setAuthMessage('register', message, 'error');
    input.focus();
    input.reportValidity();
}

async function handleRegister(event) {
    event.preventDefault();
    if (registerInProgress) return;

    clearAuthMessages();

    const registerForm = event.currentTarget || document.getElementById('register-form');
    const nameInput = document.getElementById('register-name');
    const emailInput = document.getElementById('register-email');
    const passwordInput = document.getElementById('register-password');
    const confirmPasswordInput = document.getElementById('register-password-confirmation');
    const submitButton = registerForm?.querySelector('button[type="submit"]');
    const submitLabel = submitButton?.querySelector('span');
    const originalSubmitLabel = submitLabel?.textContent || 'Crear cuenta';

    [passwordInput, confirmPasswordInput].forEach(input => {
        input?.setCustomValidity('');
        input?.removeAttribute('aria-invalid');
    });

    const name = String(nameInput?.value || '').trim();
    const email = String(emailInput?.value || '').trim();
    const password = String(passwordInput?.value || '');
    const confirmPassword = String(confirmPasswordInput?.value || '');

    if (!name) {
        setAuthMessage('register', 'Ingresa tu nombre completo.', 'error');
        nameInput?.focus();
        return;
    }

    if (!email || !emailInput?.validity.valid) {
        setAuthMessage('register', 'Escribe un correo válido.', 'error');
        emailInput?.focus();
        emailInput?.reportValidity();
        return;
    }

    if (!password.trim()) {
        invalidateRegisterField(passwordInput, 'Ingresa una contraseña.');
        return;
    }

    if (!confirmPassword.trim()) {
        invalidateRegisterField(confirmPasswordInput, 'Confirma tu contraseña.');
        return;
    }

    if (password.length < SIGNUP_PASSWORD_MIN_LENGTH) {
        invalidateRegisterField(passwordInput, `La contraseña debe tener al menos ${SIGNUP_PASSWORD_MIN_LENGTH} caracteres.`);
        return;
    }

    if (password !== confirmPassword) {
        invalidateRegisterField(confirmPasswordInput, 'Las contraseñas no coinciden.');
        return;
    }

    registerInProgress = true;
    if (submitButton) {
        submitButton.disabled = true;
        submitButton.setAttribute('aria-busy', 'true');
    }
    if (submitLabel) submitLabel.textContent = 'Creando cuenta...';

    try {
        const sb = getSupabaseClient();
        const { data, error } = await sb.auth.signUp({
            email,
            password,
            options: {
                data: { full_name: name },
                emailRedirectTo: SIGNUP_EMAIL_REDIRECT_URL
            }
        });

        if (error) {
            logSupabaseError('auth signUp', error);
            throw error;
        }
        if (!data.user) throw new Error('No se pudo crear el usuario en Auth.');

        if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
            setAuthMessage('register', 'Este correo ya está registrado. Inicia sesión o usa otro correo.', 'error', {
                label: 'Iniciar sesión con este correo',
                onClick: () => showLoginWithEmail(email)
            });
            return;
        }

        console.log('[Supabase] Resultado signUp', {
            userId: data.user.id,
            email: data.user.email,
            hasSession: !!data.session
        });

        registerForm?.reset();

        if (!data.session) {
            showToast(SIGNUP_CONFIRMATION_MESSAGE, 'success');
            return;
        }

        // Cierre seguro: una cuenta nueva nunca debe entrar al panel antes de confirmar.
        accountSwitchInProgress = true;
        try {
            await sb.auth.signOut({ scope: 'local' });
        } finally {
            accountSwitchInProgress = false;
        }
        clearAuthenticatedClientState();
        showRegister();
        showToast(SIGNUP_CONFIRMATION_MESSAGE, 'success');
    } catch (error) {
        const translated = translateSupabaseError(error.message);
        const message = translated === 'No se pudo completar la acción. Revisa los datos e intenta otra vez.'
            ? 'No se pudo crear la cuenta. Revisa los datos e inténtalo otra vez.'
            : translated;
        const action = isAlreadyRegisteredError(error.message) ? {
            label: 'Iniciar sesión con este correo',
            onClick: () => showLoginWithEmail(email)
        } : null;
        setAuthMessage('register', message, 'error', action);
    } finally {
        registerInProgress = false;
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.removeAttribute('aria-busy');
        }
        if (submitLabel) submitLabel.textContent = originalSubmitLabel;
    }
}

async function handleLogin(event) {
    if (event?.preventDefault) event.preventDefault();
    if (loginInProgress) return;

    loginInProgress = true;
    const loginStartedAt = performance.now();
    const generation = ++authOperationGeneration;
    const loginForm = document.getElementById('login-form');
    const loginButton = loginForm?.querySelector('button[type="submit"]');
    const originalButtonText = loginButton?.textContent || '';
    if (loginButton) {
        loginButton.disabled = true;
        loginButton.textContent = 'Entrando...';
    }
    clearAuthMessages();

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value.trim();
    const remember = Boolean(loginForm?.querySelector('.remember-option input[type="checkbox"]')?.checked);

    if (!email || !password) {
        setAuthMessage('login', 'Escribe tu correo y contraseña para iniciar sesión.', 'error');
        loginInProgress = false;
        if (loginButton) {
            loginButton.disabled = false;
            loginButton.textContent = originalButtonText;
        }
        return;
    }

    try {
        setAuthPersistenceMode(remember);
        const sb = getSupabaseClient();
        console.log('[LOGIN] Iniciando autenticación', { persistence: remember ? 'local' : 'session' });
        const { data, error } = await measureAppOperation('auth signInWithPassword', () => sb.auth.signInWithPassword({ email, password }));
        if (error) {
            logSupabaseError('auth signInWithPassword', error);
            throw error;
        }
        const authUser = data.user || data.session?.user;
        if (!data.session || !authUser) throw new Error('No se encontró una sesión válida.');
        logAppTiming('login credentials accepted', loginStartedAt);

        const validatedUser = await getValidatedAuthUser();
        if (generation !== authOperationGeneration) return;
        if (!validatedUser || validatedUser.id !== authUser.id) {
            throw new Error('La sesión no pudo validarse.');
        }
        logAppTiming('login session validated', loginStartedAt);

        await bootstrapAuthenticatedApp(validatedUser);
        if (generation !== authOperationGeneration) return;

        resetAuthForms();
        notify('Sesión iniciada correctamente.', 'success');
        playInterfaceSound();
        await showDashboard('dashboard', { validatedUser, startedAt: loginStartedAt, source: 'login' });
    } catch (error) {
        if (generation === authOperationGeneration) {
            console.error('[LOGIN] Error de autenticación:', error?.message || error);
            const translated = translateSupabaseError(error.message);
            const needsConfirmation = translated === 'Debes confirmar tu correo antes de iniciar sesión.';
            setAuthMessage('login', translated, 'error', needsConfirmation ? {
                label: 'Reenviar correo de confirmación',
                onClick: () => resendSignupConfirmation(email, 'login')
            } : null);
        }
    } finally {
        loginInProgress = false;
        if (loginButton) {
            loginButton.disabled = false;
            loginButton.textContent = originalButtonText;
        }
    }
}

async function handleLogout(event) {
    if (event?.preventDefault) event.preventDefault();
    if (logoutInProgress) return;
    logoutInProgress = true;
    const generation = ++authOperationGeneration;
    console.log('[LOGOUT] Cierre de sesión solicitado');

    try {
        const sb = getSupabaseClient();
        const { error } = await sb.auth.signOut({ scope: 'local' });
        if (error) throw error;

        const { data, error: verificationError } = await sb.auth.getSession();
        if (verificationError || data?.session) {
            throw verificationError || new Error('Supabase aún reporta una sesión activa.');
        }
        if (generation !== authOperationGeneration) return;

        clearAuthenticatedClientState();
        setAuthPersistenceMode(false);
        console.log('[LOGOUT] Sesión local eliminada y verificada');
        playInterfaceSound();
        showLanding();
        notify('Sesión cerrada.', 'info');
    } catch (error) {
        console.error('[LOGOUT] No se confirmó el cierre:', error?.message || error);
        notify('No se pudo confirmar el cierre de sesión. Intenta otra vez.', 'error');
    } finally {
        logoutInProgress = false;
    }
}

async function toggleTask(checkbox) {
    const card = checkbox.closest('[data-id]');
    const taskId = card?.dataset.id;
    if (!taskId) return;

    try {
        const workspace = loadWorkspace();
        const task = workspace.tasks.find(item => item.id === taskId);
        if (!task) return;

        const nextStatus = checkbox.checked ? 'completed' : 'pending';
        const justCompleted = task.status !== 'completed' && nextStatus === 'completed';

        commitTaskStatusToWorkspace(taskId, nextStatus);
        refreshTaskDependentUI();

        const { error } = await academicTable('tasks')
            .update({ status: nextStatus })
            .eq('id', taskId)
            .eq('user_id', currentUser.id);

        if (error) throw error;

        if (justCompleted) {
            pushRecentMessage(`Completaste la tarea ${task.title}.`);
            updateProfileProgress(25, { bumpStreak: true }).catch(error => logTaskPersistenceError('profile progress', error));
            refreshTaskActivityAfterSave(taskId, 'task_completed').catch(error => logTaskPersistenceError('activity refresh', error));
        }
    } catch (error) {
        checkbox.checked = !checkbox.checked;
        const workspace = loadWorkspace();
        const task = workspace.tasks.find(item => item.id === taskId);
        if (task) {
            commitTaskStatusToWorkspace(taskId, checkbox.checked ? 'completed' : 'pending');
            refreshTaskDependentUI();
        }
        notify(error.message || 'No se pudo actualizar la tarea.', 'error');
    }
}

function getWorkspaceSubjectName(subjectId, fallback = 'General') {
    return (workspaceState?.subjects || []).find(subject => subject.id === subjectId)?.name || fallback;
}

function replaceWorkspaceItem(key, item) {
    if (!workspaceState || !item?.id) return;
    const list = workspaceState[key] || [];
    workspaceState = {
        ...workspaceState,
        [key]: list.some(entry => entry.id === item.id)
            ? list.map(entry => entry.id === item.id ? item : entry)
            : [...list, item]
    };
}

function removeWorkspaceItems(key, predicate) {
    if (!workspaceState) return;
    workspaceState = { ...workspaceState, [key]: (workspaceState[key] || []).filter(item => !predicate(item)) };
}

function mapSavedSubjectRow(row) {
    return { id: row.id, name: row.name, icon: row.icon || '', color: normalizeSubjectColor(row.color), createdAt: row.created_at || '' };
}

function mapSavedEventRow(row) {
    return { id: row.id, subjectId: row.subject_id || '', subject: getWorkspaceSubjectName(row.subject_id, ''), title: row.title || '', type: row.type || 'evento', date: row.event_date || '', day: row.event_date || '', time: String(row.event_time || '').slice(0, 5), description: row.description || '', remindersEnabled: row.reminders_enabled === true, createdAt: row.created_at || '' };
}

function mapSavedEvaluationRow(row) {
    return { id: row.id, subjectId: row.subject_id || '', subject: getWorkspaceSubjectName(row.subject_id, 'Materia eliminada'), title: row.title || '', type: row.evaluation_type || 'Examen', date: row.evaluation_date || '', time: String(row.evaluation_time || '').slice(0, 5), topics: Array.isArray(row.topics) ? row.topics.filter(Boolean) : [], description: row.description || '', status: row.status || 'pending', priority: row.priority || 'medium', showInCalendar: row.show_in_calendar !== false, remindersEnabled: row.reminders_enabled === true, createdAt: row.created_at || '', updatedAt: row.updated_at || '' };
}

function mapSavedAttendanceRow(row) {
    return { id: row.id, subjectId: row.subject_id || '', subject: getWorkspaceSubjectName(row.subject_id), date: row.date || '', status: row.status || 'Asisti', createdAt: row.created_at || '' };
}

function mapSavedResourceRow(row) {
    return { id: row.id, subjectId: row.subject_id || '', subject: getWorkspaceSubjectName(row.subject_id), title: row.title || '', fileName: row.file_name || 'PDF', fileDataUrl: row.file_url || '', fileUrl: row.file_url || '', fileLoaded: Object.prototype.hasOwnProperty.call(row, 'file_url'), fileMime: 'application/pdf', description: row.description || '', content: row.description || '', type: 'PDF', tag: row.tag || 'Apunte', uploadedAt: row.created_at || new Date().toISOString(), usedAI: Boolean(row.used_ai || row.usedAI) };
}

function mapSavedGradeRow(row, items = []) {
    return { id: row.id, subjectId: row.subject_id || '', subject: getWorkspaceSubjectName(row.subject_id), period: row.period || 'p1', category: row.category || 'partial1', evaluation: row.evaluation || 'Calificación', value: Number(row.final_value || 0), finalValue: Number(row.final_value || 0), date: getFirstGradeItemDate(items), observation: row.observation || '', items, createdAt: row.created_at || '' };
}

function refreshEventViews() { const workspace = loadWorkspace(); renderCalendarSection(workspace); renderDashboard(workspace); window.ACAcademicNotifications?.refresh(workspace); }
function refreshEvaluationViews() { const workspace = loadWorkspace(); renderEvaluations(workspace); renderCalendarSection(workspace); renderDashboard(workspace); window.ACAcademicNotifications?.refresh(workspace); }
function refreshGradeViews() { const workspace = loadWorkspace(); renderGrades(workspace); renderDashboard(workspace); renderProgress(workspace); }
function refreshAttendanceViews() { const workspace = loadWorkspace(); renderAttendance(workspace); renderDashboard(workspace); renderProgress(workspace); }
function refreshResourceViews() { const workspace = loadWorkspace(); renderBackpack(workspace); renderDashboard(workspace); }
const workspaceDeletesInProgress = new Set();
function beginWorkspaceDelete(key) { if (workspaceDeletesInProgress.has(key)) return false; workspaceDeletesInProgress.add(key); return true; }
function finishWorkspaceDelete(key) { workspaceDeletesInProgress.delete(key); }

function removeSubjectFromWorkspace(subjectId) {
    if (!workspaceState) return;
    const withoutSubject = item => item.subjectId === subjectId ? { ...item, subjectId: '', subject: 'General' } : item;
    workspaceState = {
        ...workspaceState,
        subjects: (workspaceState.subjects || []).filter(subject => subject.id !== subjectId),
        tasks: (workspaceState.tasks || []).filter(task => task.subjectId !== subjectId),
        events: (workspaceState.events || []).map(withoutSubject),
        evaluations: (workspaceState.evaluations || []).map(item => item.subjectId === subjectId ? { ...item, subjectId: '', subject: 'Materia eliminada' } : item),
        attendance: (workspaceState.attendance || []).map(withoutSubject),
        resources: (workspaceState.resources || []).map(withoutSubject),
        grades: (workspaceState.grades || []).map(withoutSubject),
        projects: (workspaceState.projects || []).map(withoutSubject),
        goals: (workspaceState.goals || []).map(withoutSubject)
    };
}

function refreshSubjectDependentViews() {
    const workspace = loadWorkspace();
    renderDashboard(workspace); renderSubjects(workspace); renderTasks(workspace); renderCalendarSection(workspace);
    renderEvaluations(workspace); renderGrades(workspace); renderAttendance(workspace); renderBackpack(workspace); renderProgress(workspace);
    if (typeof renderGoalsProjects === 'function') renderGoalsProjects(workspace);
}

function openSubjectForm(subjectId = null) {
    const workspace = loadWorkspace();
    const subject = workspace.subjects.find(item => item.id === subjectId);

    openQuickForm({
        title: subject ? 'Editar materia' : 'Crear materia',
        submitLabel: subject ? 'Actualizar materia' : 'Guardar materia',
        fields: [
            { name: 'name', label: 'Nombre de la materia', value: subject?.name || '', placeholder: 'Ej: Matemática' },
            {
                name: 'icon',
                label: 'Icono de la materia',
                type: 'icon-grid',
                options: subjectBookOptions,
                value: String(subject?.icon || 'book-blue'),
                selectedValue: normalizeSubjectIcon(subject?.icon)
            },
            { name: 'color', label: 'Color identificador', type: 'choice-grid', options: subjectColorOptions, value: normalizeSubjectColor(subject?.color || 'Azul') },
            { name: 'description', label: 'Descripción corta', type: 'textarea', rows: 3, value: subject?.description || '', required: false, placeholder: 'Ej: Álgebra, geometría y resolución de problemas.' },
            { name: 'goal', label: 'Objetivo de la materia', type: 'textarea', rows: 3, value: subject?.goal || '', required: false, placeholder: 'Ej: Subir mi promedio y entregar tareas a tiempo.' }
        ],
        onSubmit: async values => {
            const name = values.name.trim();
            if (!name) {
                notify('Escribe el nombre de la materia.', 'error');
                return;
            }

            try {
                const sb = getSupabaseClient();
                const requestedIcon = String(values.icon || '').trim();
                const existingIcon = String(subject?.icon || '').trim();
                const payload = {
                    user_id: currentUser.id,
                    name,
                    icon: isKnownSubjectIcon(requestedIcon) ? requestedIcon : (existingIcon || 'book-blue'),
                    color: normalizeSubjectColor(values.color || 'Azul')
                };

                if (subjectId) {
                    const { data, error } = await academicTable('subjects')
                        .update(payload)
                        .eq('id', subjectId)
                        .eq('user_id', currentUser.id);

                    if (error) {
                        logSupabaseError('subjects update', error);
                        throw error;
                    }
                    console.log('[Supabase] Materia actualizada', {
                        userId: currentUser.id,
                        subjectId,
                        payload,
                        result: data
                    });
                    pushRecentMessage(`Editaste la materia ${name}.`);
                } else {
                    const { data, error } = await academicTable('subjects')
                        .insert(payload);

                    if (error) {
                        logSupabaseError('subjects insert', error);
                        throw error;
                    }
                    console.log('[Supabase] Materia insertada', {
                        userId: currentUser.id,
                        subject: payload,
                        result: data
                    });
                    pushRecentMessage(`Creaste la materia ${name}.`);
                    await updateProfileProgress(30, { bumpStreak: true });
                }

                await syncWorkspaceFromSupabase();
                refreshWorkspaceUI();
                notify(subjectId ? 'Materia actualizada.' : 'Materia creada correctamente.', 'success');
            } catch (error) {
                notify(error.message || 'No se pudo guardar la materia.', 'error');
            }
        }
    });
}

async function deleteSubject(subjectId) {
    const deleteKey = `subject:${subjectId}`;
    if (!beginWorkspaceDelete(deleteKey)) return;
    const workspace = loadWorkspace();
    const subject = workspace.subjects.find(item => item.id === subjectId);
    if (!subject) return;

    try {
        const sb = getSupabaseClient();
        const subjectTasks = workspace.tasks.filter(task => task.subjectId === subjectId);

        if (subjectTasks.length) {
            const { error: taskError } = await academicTable('tasks')
                .delete()
                .eq('user_id', currentUser.id)
                .eq('subject_id', subjectId);

            if (taskError) {
                logSupabaseError('tasks delete by subject', taskError);
                throw taskError;
            }
        }

        const { error } = await academicTable('subjects')
            .delete()
            .eq('id', subjectId)
            .eq('user_id', currentUser.id);

        if (error) {
            logSupabaseError('subjects delete', error);
            throw error;
        }

        const extras = loadWorkspaceExtras();
        subjectTasks.forEach(task => delete extras.taskMeta?.[task.id]);
        saveWorkspaceExtras(extras);

        pushRecentMessage(`Eliminaste la materia ${subject.name}.`);
        removeSubjectFromWorkspace(subjectId);
        refreshSubjectDependentViews();
        notify('Materia eliminada junto con sus tareas.', 'info');
    } catch (error) {
        notify(error.message || 'No se pudo eliminar la materia.', 'error');
    } finally {
        finishWorkspaceDelete(deleteKey);
    }
}

function renderSubjects(workspace) {
    const grid = document.querySelector('.subjects-grid');
    if (!grid) return;
    ensureSubjectsToolbar(grid);
    const filteredSubjects = sortSubjectsForView(
        workspace.subjects.filter(subject => normalizeTutorText(subject.name).includes(normalizeTutorText(subjectFilterText))),
        workspace
    );

    grid.innerHTML = workspace.subjects.length ? (filteredSubjects.length ? filteredSubjects.map(subject => {
        const metrics = getSubjectMetrics(workspace, subject);
        const color = getAcademicColorValue(subject.color);

        return `
            <div class="subject-card subject-custom ac-colored-card subject-space-card" style="${getAcademicCardStyle(color)}">
                ${neonLinesHTML()}
                <div class="subject-orbit" aria-hidden="true"></div>
                <div class="subject-header">
                    <div class="subject-title">
                        ${getSubjectIconMarkup(subject)}
                        <div>
                            <h3>${escapeHTML(subject.name)}</h3>
                            <p>${escapeHTML(subject.description || 'Espacio académico personalizado')}</p>
                        </div>
                    </div>
                    <span class="subject-chip">${escapeHTML(subject.color || 'Morado')}</span>
                </div>
                <div class="subject-progress-block">
                    <div><span>Progreso</span><strong>${metrics.progress}%</strong></div>
                    <div class="progress-bar"><div class="progress-fill" style="width:${metrics.progress}%; background:linear-gradient(90deg, ${color}, #49ccf9)"></div></div>
                </div>
                <div class="subject-metric-grid">
                    <div><span>Pendientes</span><strong>${metrics.pendingTasks.length}</strong></div>
                    <div><span>Completadas</span><strong>${metrics.completedTasks.length}</strong></div>
                    <div><span>Promedio</span><strong>${metrics.average ? metrics.average.toFixed(2) : '--'}</strong></div>
                    <div><span>Apuntes</span><strong>${metrics.resources.length}</strong></div>
                </div>
                <div class="subject-card-footer">
                    <p><strong>Próxima entrega:</strong> ${metrics.nextEvent ? escapeHTML(`${metrics.nextEvent.title} - ${metrics.nextEvent.date || metrics.nextEvent.day || 'Sin fecha'}`) : 'Sin entregas programadas'}</p>
                    <p><strong>Ultima actividad:</strong> ${escapeHTML(metrics.recentText)}</p>
                </div>
                <div class="card-actions">
                    <button class="btn-primary btn-small" data-subject-open="${escapeHTML(subject.id)}">Abrir materia</button>
                    <button class="btn-secondary btn-small" data-subject-edit="${escapeHTML(subject.id)}">Editar</button>
                    <button class="btn-danger btn-small" data-subject-delete="${escapeHTML(subject.id)}">Eliminar</button>
                </div>
            </div>
        `;
    }).join('') : emptyStateHTML('No se encontraron materias con esa búsqueda.', 'Limpiar búsqueda', "clearSubjectSearch()")) : emptyStateHTML('No tienes materias todavía. Organiza tu aprendizaje creando tu primera materia.', '+ Crear materia', 'addSubjectUI()');

    bindSubjectsToolbar();
    grid.querySelectorAll('[data-subject-open]').forEach(button => button.addEventListener('click', () => openSubjectDetails(button.dataset.subjectOpen)));
    grid.querySelectorAll('[data-subject-edit]').forEach(button => button.addEventListener('click', () => openSubjectForm(button.dataset.subjectEdit)));
    grid.querySelectorAll('[data-subject-delete]').forEach(button => button.addEventListener('click', () => deleteSubject(button.dataset.subjectDelete)));
}

function isValidTaskUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
}

function normalizeTaskDateForDatabase(value) {
    const cleanDate = String(value || '').trim();
    if (!cleanDate) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;

    const [year, month, day] = cleanDate.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
    ) return null;

    return cleanDate;
}

function normalizeTaskTimeForDatabase(value) {
    const cleanTime = String(value || '').trim();
    if (!cleanTime) return null;
    const match = /^(\d{2}):(\d{2})$/.exec(cleanTime);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return cleanTime;
}

function logTaskPersistenceError(stage, error) {
    console.error('[TASK PERSISTENCE]', {
        stage,
        code: error?.code || null,
        message: error?.message || 'Error desconocido',
        details: error?.details || null
    });
}

async function refreshTaskActivityAfterSave(taskId, activityType) {
    if (!isValidTaskUuid(taskId)) return [];
    return refreshActivityAfterSourceMutation(taskId, activityType);
}

function mapSavedTaskRow(row, subjectName = '') {
    return {
        id: row.id,
        subjectId: row.subject_id || '',
        subject: subjectName || 'General',
        title: row.title || '',
        description: row.description || '',
        due: row.due_date || '',
        dueTime: String(row.due_time || '').slice(0, 5),
        priority: normalizeTaskPriority(row.priority),
        status: normalizeTaskStatus(row.status),
        remindersEnabled: row.reminders_enabled === true,
        createdAt: row.created_at || ''
    };
}

function commitSavedTaskToWorkspace(savedRow, subjectName = '') {
    if (!workspaceState || !savedRow?.id) return;
    const savedTask = mapSavedTaskRow(savedRow, subjectName);
    const otherTasks = (workspaceState.tasks || []).filter(item => item.id !== savedTask.id);
    workspaceState = {
        ...workspaceState,
        tasks: [savedTask, ...otherTasks]
    };
}

function commitTaskStatusToWorkspace(taskId, status) {
    if (!workspaceState || !taskId) return;
    workspaceState = {
        ...workspaceState,
        tasks: (workspaceState.tasks || []).map(task => task.id === taskId ? { ...task, status } : task)
    };
}

function removeTaskFromWorkspace(taskId) {
    if (!workspaceState || !taskId) return;
    workspaceState = {
        ...workspaceState,
        tasks: (workspaceState.tasks || []).filter(task => task.id !== taskId)
    };
}

function refreshTaskDependentUI() {
    const workspace = loadWorkspace();
    renderDashboard(workspace);
    renderSubjects(workspace);
    renderTasks(workspace);
    renderProgress(workspace);
    window.ACAcademicNotifications?.refresh(workspace);
}

function openTaskForm(taskId = null) {
    const initialWorkspace = loadWorkspace();
    const task = initialWorkspace.tasks.find(item => item.id === taskId);
    const formOwnerId = currentUser?.id || '';

    openQuickForm({
        title: task ? 'Editar tarea' : 'Crear tarea',
        submitLabel: task ? 'Actualizar tarea' : 'Guardar tarea',
        closeOnlyAfterSuccess: true,
        fields: [
            { name: 'title', label: 'Título', value: task?.title || '', placeholder: 'Ej: Taller de funciones' },
            { name: 'subject', label: 'Materia', type: 'select', options: getSubjectOptions(initialWorkspace), value: task?.subject || 'General' },
            { name: 'description', label: 'Descripción', type: 'textarea', value: task?.description || '', placeholder: 'Detalles de la tarea', required: false },
            { name: 'due', label: 'Fecha límite', type: 'date', value: normalizeDate(task?.due), required: false },
            { name: 'dueTime', label: 'Hora límite', type: 'time12', value: task?.dueTime || '', required: false, help: 'Selecciona la hora y especifica AM o PM.' },
            { name: 'priority', label: 'Prioridad', type: 'select', options: taskPriorityOptions, value: task?.priority || 'media' },
            { name: 'remindersEnabled', label: 'Recordatorios', type: 'checkbox', checked: task ? task.remindersEnabled === true : false, help: 'Activar recordatorio por correo para esta tarea' }
        ],
        onSubmit: async values => {
            let savedRow = null;
            let activityType = null;

            try {
                if (academicYearManager.state.historical) {
                    notify('Año histórico: solo puedes consultar sus datos.', 'error');
                    return false;
                }
                const authUser = await getCurrentSupabaseUser();
                if (!authUser?.id || !currentUser?.id || authUser.id !== currentUser.id) {
                    notify('La sesión cambió. Abre nuevamente el formulario.', 'error');
                    return false;
                }
                if (formOwnerId && formOwnerId !== authUser.id) {
                    notify('La sesión cambió. Abre nuevamente el formulario.', 'error');
                    return false;
                }

                const title = String(values.title || '').trim();
                if (!title) {
                    notify('Escribe un título para la tarea.', 'error');
                    return false;
                }

                const workspace = loadWorkspace();
                const subjectName = String(values.subject || 'General').trim() || 'General';
                const subject = findSubjectByName(workspace, subjectName);
                const usesGeneralSubject = normalizeTutorText(subjectName) === 'general';

                if (!usesGeneralSubject && (!subject || !isValidTaskUuid(subject.id))) {
                    notify('Selecciona una materia válida.', 'error');
                    return false;
                }

                const dueInput = String(values.due || '').trim();
                const dueDate = normalizeTaskDateForDatabase(dueInput);
                if (dueInput && !dueDate) {
                    notify('Selecciona una fecha válida.', 'error');
                    return false;
                }

                const dueTimeInput = String(values.dueTime || '').trim();
                const dueTime = normalizeTaskTimeForDatabase(dueTimeInput);
                if (dueTimeInput && !dueTime) {
                    notify('Selecciona una hora válida.', 'error');
                    return false;
                }

                const payload = {
                    user_id: authUser.id,
                    subject_id: subject?.id || null,
                    title,
                    description: String(values.description || '').trim() || null,
                    due_date: dueDate,
                    due_time: dueTime,
                    priority: normalizeTaskPriority(values.priority),
                    status: taskId && task?.status === 'completed' ? 'completed' : 'pending',
                    reminders_enabled: values.remindersEnabled === 'yes'
                };

                const sb = getSupabaseClient();

                if (taskId) {
                    if (!isValidTaskUuid(taskId)) {
                        notify('No se pudo identificar la tarea.', 'error');
                        return false;
                    }

                    const { data, error } = await academicTable('tasks')
                        .update(payload)
                        .eq('id', taskId)
                        .eq('user_id', authUser.id)
                        .select('*')
                        .single();

                    if (error) throw error;
                    savedRow = data;
                    pushRecentMessage(`Editaste la tarea ${title}.`);
                } else {
                    const { data, error } = await academicTable('tasks')
                        .insert(payload)
                        .select('*')
                        .single();

                    if (error) throw error;
                    savedRow = data;
                    activityType = 'task_created';
                    pushRecentMessage(`Agregaste la tarea ${title}.`);
                }

                if (!savedRow?.id || savedRow.user_id !== authUser.id) {
                    throw new Error('Supabase no devolvió una tarea válida.');
                }

                commitSavedTaskToWorkspace(savedRow, subject?.name || 'General');

                refreshTaskDependentUI();

                if (activityType) {
                    refreshTaskActivityAfterSave(savedRow.id, activityType).catch(error => {
                        logTaskPersistenceError('activity refresh', error);
                    });
                    updateProfileProgress(15, { bumpStreak: true }).catch(error => {
                        logTaskPersistenceError('profile progress', error);
                    });
                }

                const extras = loadWorkspaceExtras();
                if (savedRow.id && extras.taskMeta) delete extras.taskMeta[savedRow.id];
                saveWorkspaceExtras(extras);

                notify(taskId ? 'Tarea actualizada.' : 'Tarea creada correctamente.', 'success');
                return true;
            } catch (error) {
                logTaskPersistenceError(taskId ? 'update' : 'insert', error);
                notify('No se pudo guardar la tarea. Inténtalo nuevamente.', 'error');
                return false;
            }
        }
    });
}

function openTaskDeleteDialog(taskId, triggerElement = null) {
    const task = loadWorkspace().tasks.find(item => item.id === taskId);
    if (!task || academicYearManager.state.historical || document.querySelector('.task-delete-modal')) return;
    const ownerId = currentUser?.id;
    const scope = academicYearManager.scope();
    const modal = document.createElement('div');
    modal.className = 'quick-modal task-delete-modal';
    modal.innerHTML = `
        <div class="quick-modal-card task-delete-card" role="dialog" aria-modal="true" aria-labelledby="task-delete-title" aria-describedby="task-delete-description task-delete-name" tabindex="-1">
            <span class="task-delete-icon">${taskCardIcon('delete')}</span>
            <h3 id="task-delete-title">¿Seguro que quieres borrar la tarea?</h3>
            <p id="task-delete-description">Esta acción eliminará la tarea seleccionada y no se podrá deshacer.</p>
            <strong id="task-delete-name">${escapeHTML(task.title)}</strong>
            <p class="task-delete-error" role="alert" hidden></p>
            <div class="task-delete-actions">
                <button class="btn-secondary" type="button" data-cancel-task-delete>Cancelar</button>
                <button class="btn-danger" type="button" data-confirm-task-delete>Eliminar tarea</button>
            </div>
        </div>`;

    const card = modal.querySelector('[role="dialog"]');
    const cancel = modal.querySelector('[data-cancel-task-delete]');
    const confirm = modal.querySelector('[data-confirm-task-delete]');
    const errorText = modal.querySelector('.task-delete-error');
    let isDeleting = false;
    let isClosing = false;
    const close = (deleted = false) => {
        if (isClosing) return;
        isClosing = true;
        document.removeEventListener('keydown', handleKeydown);
        modal.classList.add('is-closing');
        const animations = modal.getAnimations?.({ subtree: true }) || [];
        void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
            modal.remove();
            const target = !deleted && triggerElement?.isConnected
                ? triggerElement : document.querySelector('#tasks button:not(:disabled)');
            target?.focus({ preventScroll: true });
        });
    };
    const handleKeydown = event => {
        if (isClosing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            if (!isDeleting) close();
        }
        if (event.key === 'Tab') {
            const buttons = [...modal.querySelectorAll('button:not(:disabled)')];
            const first = buttons[0], last = buttons[buttons.length - 1];
            if (!first) { event.preventDefault(); card.focus(); }
            else if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
                event.preventDefault(); last.focus();
            } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
                event.preventDefault(); first.focus();
            }
        }
    };
    modal.addEventListener('click', event => {
        if (!isDeleting && (event.target === modal || event.target.closest('[data-cancel-task-delete]'))) close();
    });
    confirm.addEventListener('click', async () => {
        if (isDeleting || isClosing) return;
        if (currentUser?.id !== ownerId || !academicYearManager.matches(scope) || academicYearManager.state.historical) {
            errorText.textContent = 'La cuenta o el año lectivo cambió. Cierra este aviso y vuelve a abrir la tarea.';
            errorText.hidden = false;
            return;
        }
        isDeleting = true;
        cancel.disabled = confirm.disabled = true;
        confirm.textContent = 'Eliminando…';
        card.setAttribute('aria-busy', 'true');
        errorText.hidden = true;
        try {
            const deleted = await deleteTask(taskId);
            if (deleted) { close(true); return; }
            errorText.textContent = 'No se pudo eliminar la tarea. Tus datos se conservan; inténtalo nuevamente.';
        } catch (_) {
            errorText.textContent = 'No se pudo eliminar la tarea. Tus datos se conservan; inténtalo nuevamente.';
        }
        isDeleting = false;
        cancel.disabled = confirm.disabled = false;
        confirm.textContent = 'Eliminar tarea';
        card.setAttribute('aria-busy', 'false');
        errorText.hidden = false;
        confirm.focus();
    });
    document.body.appendChild(modal);
    document.addEventListener('keydown', handleKeydown);
    cancel.focus();
}

async function deleteTask(taskId) {
    const userId = currentUser?.id;
    if (!userId) return false;
    const deleteKey = `task:${taskId}`;
    const workspace = loadWorkspace();
    const task = workspace.tasks.find(item => item.id === taskId);
    if (!task || !beginWorkspaceDelete(deleteKey)) return false;

    try {
        const { data, error } = await academicTable('tasks')
            .delete()
            .eq('id', taskId)
            .eq('user_id', userId).select('id').maybeSingle();

        if (error) {
            logSupabaseError('tasks delete', error);
            throw error;
        }

        if (!data?.id) throw new Error('No se encontró la tarea seleccionada.');
        if (currentUser?.id !== userId) return true;
        const deleteMessage = ACGoogleCalendarManual.afterDelete('task', taskId);
        const extras = loadWorkspaceExtras();
        delete extras.taskMeta?.[taskId];
        saveWorkspaceExtras(extras);

        pushRecentMessage(`Eliminaste la tarea ${task.title}.`);
        removeTaskFromWorkspace(taskId);
        refreshTaskDependentUI();
        notify(deleteMessage, 'info');
        return true;
    } catch (error) {
        notify(error.message || 'No se pudo eliminar la tarea.', 'error');
        return false;
    } finally {
        finishWorkspaceDelete(deleteKey);
    }
}

async function completeTask(taskId) {
    const workspace = loadWorkspace();
    const task = workspace.tasks.find(item => item.id === taskId);
    if (!task) return;
    if (task.status === 'completed') return;

    try {
        const { error } = await academicTable('tasks')
            .update({ status: 'completed' })
            .eq('id', taskId)
            .eq('user_id', currentUser.id);

        if (error) {
            logSupabaseError('tasks complete', error);
            throw error;
        }

        pushRecentMessage(`Completaste la tarea ${task.title}.`);
        commitTaskStatusToWorkspace(taskId, 'completed');
        refreshTaskDependentUI();
        updateProfileProgress(25, { bumpStreak: true }).catch(error => logTaskPersistenceError('profile progress', error));
        refreshTaskActivityAfterSave(taskId, 'task_completed').catch(error => logTaskPersistenceError('activity refresh', error));
        notify('Tarea marcada como completada.', 'success');
    } catch (error) {
        notify(error.message || 'No se pudo completar la tarea.', 'error');
    }
}

function renderWorkspaceSection(sectionId, workspace) {
    // Directed CRUD helpers replace workspaceState; no full sync is needed to
    // invalidate previously visited views. XP/streak also have in-place updates.
    if (renderedWorkspace !== workspaceState || renderedWorkspaceProgress !== `${workspaceState?.xp}:${workspaceState?.streak}`) {
        invalidateWorkspaceSections();
    }
    if (!dirtyWorkspaceSections.has(sectionId)) return;
    const renderers = {
        dashboard: renderDashboard, subjects: renderSubjects, tasks: renderTasks,
        calendar: renderCalendarSection, grades: renderGrades, attendance: renderAttendance,
        progress: renderProgress, backpack: renderBackpack, profile: renderProfile,
        evaluations: renderEvaluations, 'goals-projects': renderGoalsProjects
    };
    const render = renderers[sectionId];
    if (!render) return;
    const snapshot = workspace || loadWorkspace();
    render(snapshot);
    if (sectionId === 'grades') updateGradeSubjectOptions(snapshot);
    dirtyWorkspaceSections.delete(sectionId);
}

function refreshWorkspaceUI() {
    const workspace = loadWorkspace();
    invalidateWorkspaceSections();
    renderWorkspaceSection(currentSection, workspace);
    window.ACAcademicNotifications?.refresh(workspace);
}

async function initializeApp() {
    const appStartedAt = performance.now();
    document.getElementById('academic-year-select')?.addEventListener('change', event => selectAcademicYear(event.target.value));
    document.addEventListener('keydown', event => {
        const modal = document.getElementById('academic-year-welcome');
        if (!modal || modal.hidden || !document.getElementById('app-page')?.classList.contains('active')) return;
        if (event.key === 'Escape') event.preventDefault();
        if (event.key === 'Tab') {
            event.preventDefault();
            const button = document.getElementById('academic-year-welcome-start');
            (button.disabled ? modal : button).focus();
        }
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void checkAcademicYearRollover();
    });
    document.documentElement.classList.add('is-landing', 'landing-mode');
    document.documentElement.classList.remove('is-dashboard');
    document.body.classList.add('is-landing', 'landing-mode', 'landing-active');
    document.body.classList.remove('is-dashboard', 'student-active');

    bindAuthForms();
    initInterfaceSound();
    bindInterfaceSoundEvents();
    updateInterfaceSoundControls();
    initializeAppSettings();

    if (isDarkTheme) {
        document.body.classList.remove('light-theme');
        updateThemeIcon('theme');
    } else {
        document.body.classList.add('light-theme');
        updateThemeIcon('theme');
    }

    window.addEventListener('resize', handleWindowResize);
    if (!document.body.dataset.authPageShowBound) {
        document.body.dataset.authPageShowBound = 'true';
        window.addEventListener('pageshow', async event => {
            if (!event.persisted && !document.body.classList.contains('is-dashboard')) return;
            const user = await getValidatedAuthUser();
            if (!user || (currentUser && currentUser.id !== user.id)) {
                await discardInvalidAuthSession();
                clearAuthenticatedClientState();
                showLanding();
                return;
            }
            if (document.body.classList.contains('is-dashboard')) {
                dashboardAuthorizedUserId = user.id;
            }
        });
    }
    generateCalendar();
    initStudyPet();
    initLandingReveal();
    initLandingTutorDemo();
    initLandingWheelControl();

    const shouldRestoreStudentApp = shouldRestoreAppFromSession();
    removeLegacyTutorStorage();
    setTutorAuthenticatedUser(null);
    console.log(shouldRestoreStudentApp ? "[APP] Restauración de panel pendiente" : "[APP] Landing inicial");
    currentUser = null;
    profileState = null;
    workspaceState = mergeWorkspaceState();
    localStorage.removeItem('currentUser');
    localStorage.removeItem('acEdunityUser');

    try {
        const sb = getSupabaseClient();
        console.log('[Supabase] initializeApp usando cliente real');

        if (!authListenerReady) {
            sb.auth.onAuthStateChange(async (authEvent, session) => {
                const callbackStartedAt = performance.now();
                console.log('[Supabase Auth] Evento recibido:', {
                    event: authEvent,
                    hasSession: Boolean(session)
                });

                if (['SIGNED_IN', 'USER_UPDATED', 'TOKEN_REFRESHED'].includes(authEvent)) {
                    setTutorAuthenticatedUser(session?.user || null);
                }

                if (authEvent === 'PASSWORD_RECOVERY') {
                    console.log('[PASSWORD UPDATE] Modo recuperación detectado; preparando sesión');
                    currentUser = null;
                    profileState = null;
                    workspaceState = mergeWorkspaceState();
                    showLanding();
                    window.setTimeout(() => {
                        openPasswordRecoveryFlow(sb);
                    }, 0);
                    return;
                }

                if (authEvent === 'SIGNED_OUT') {
                    if (!logoutInProgress && !accountSwitchInProgress) {
                        clearAuthenticatedClientState();
                        showLanding();
                    }
                    return;
                }
                logAppTiming(`auth callback ${authEvent}`, callbackStartedAt);
            });
            authListenerReady = true;
        }

        const passwordRecoveryCallbackError = handlePasswordRecoveryCallbackError();
        if (passwordRecoveryCallbackError) {
            showPasswordRecoveryResult('expired');
            return;
        }

        const { data: sessionData, error } = await sb.auth.getSession();
        if (error) throw error;
        console.log('[PASSWORD RECOVERY] Sesión al iniciar:', Boolean(sessionData?.session));
        setTutorAuthenticatedUser(sessionData?.session?.user || null);
        if (isPasswordRecoveryUrl()) {
            console.log('[PASSWORD UPDATE] Link de recuperación detectado en URL; validando sesión');
            await openPasswordRecoveryFlow(sb);
            return;
        }

        if (isEmailConfirmationReturn()) {
            await showConfirmedAccountLogin(sb);
            return;
        }

        if (sessionData?.session?.user && shouldRestoreAppFromSession()) {
            const authUser = await getValidatedAuthUser();
            if (authUser) {
                const restoredView = getStoredAppView();
                console.log('[APP] Restaurando panel con sesión validada:', restoredView);
                await bootstrapAuthenticatedApp(authUser);
                await showDashboard(restoredView, { validatedUser: authUser, startedAt: appStartedAt, source: 'restore' });
                return;
            }
        }

        currentUser = null;
        profileState = null;
        workspaceState = mergeWorkspaceState();
        localStorage.removeItem('currentUser');
        localStorage.removeItem('acEdunityUser');
        clearAppViewSession();
        showLanding();
    } catch (error) {
        currentUser = null;
        profileState = null;
        workspaceState = mergeWorkspaceState();
        showLanding();
        notify(error.message || 'No se pudo iniciar Supabase.', 'error');
    }
}


/* ============================================
   CONFIGURACIÓN DE EXPERIENCIA
   Supabase es la fuente principal; caché aislada por usuario
   ============================================ */
const APP_SETTINGS_CACHE_PREFIX = 'acedunity_preferences';
const LEGACY_USER_SETTINGS_PREFIX = 'ac_edunity_settings_v2';
const LEGACY_GLOBAL_SETTINGS_KEYS = ['ac_edunity_settings_v1', INTERFACE_SOUND_STORAGE_KEY];
const DEFAULT_APP_SETTINGS = Object.freeze({
    sounds: true,
    animations: true,
    tutorSuggestions: true,
    notifications: true,
    performanceMode: false,
    dashboardModules: {
        subjects: true,
        tasks: true,
        calendar: true,
        grades: true,
        nextEvaluation: true,
        tutor: true,
        progress: true,
        day: true,
        studentCenter: true,
        weekly: true
    }
});
let appSettings = null;
let appSettingsOwnerId = 'guest';
let dashboardSettingsDraft = null;
let settingsReminderKey = '';

function cloneDefaultAppSettings() {
    return {
        ...DEFAULT_APP_SETTINGS,
        dashboardModules: { ...DEFAULT_APP_SETTINGS.dashboardModules }
    };
}

function getAppSettingsStorageKey(ownerId = appSettingsOwnerId) {
    const safeOwner = String(ownerId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '');
    return `${APP_SETTINGS_CACHE_PREFIX}_${safeOwner || 'guest'}`;
}

function getLegacyUserSettingsKey(ownerId = appSettingsOwnerId) {
    return `${LEGACY_USER_SETTINGS_PREFIX}:${String(ownerId || 'guest')}`;
}

function mergeAppSettings(value) {
    const stored = value && typeof value === 'object' ? value : {};
    return {
        ...cloneDefaultAppSettings(),
        ...stored,
        sounds: stored.sounds !== false,
        dashboardModules: {
            ...DEFAULT_APP_SETTINGS.dashboardModules,
            ...(stored.dashboardModules || {})
        }
    };
}

function readCachedAppSettings(ownerId = appSettingsOwnerId) {
    try {
        const cacheValue = localStorage.getItem(getAppSettingsStorageKey(ownerId));
        if (cacheValue) return mergeAppSettings(JSON.parse(cacheValue));

        const legacyValue = localStorage.getItem(getLegacyUserSettingsKey(ownerId));
        if (legacyValue) return mergeAppSettings(JSON.parse(legacyValue));
    } catch (error) {
        console.warn('[SETTINGS] Caché local inválida; se usarán valores seguros.');
    }
    return cloneDefaultAppSettings();
}

function writeAppSettingsCache(settings = appSettings) {
    try {
        localStorage.setItem(getAppSettingsStorageKey(), JSON.stringify(settings));
        localStorage.removeItem(getLegacyUserSettingsKey());
    } catch (error) {
        console.warn('[SETTINGS] No se pudo actualizar la caché local:', error?.message || 'storage_error');
    }
}

function clearLegacyGlobalSettings() {
    LEGACY_GLOBAL_SETTINGS_KEYS.forEach(key => {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            // La preferencia global se ignora aunque el almacenamiento no esté disponible.
        }
    });
}

function appSettingsFromDatabase(row) {
    return mergeAppSettings({
        sounds: row?.sounds_enabled,
        animations: row?.animations_enabled,
        tutorSuggestions: row?.ai_suggestions_enabled,
        notifications: row?.reminders_enabled,
        performanceMode: row?.performance_mode,
        dashboardModules: row?.dashboard_modules
    });
}

function appSettingsToDatabase(settings = appSettings) {
    return {
        user_id: appSettingsOwnerId,
        sounds_enabled: settings.sounds !== false,
        animations_enabled: settings.animations !== false,
        ai_suggestions_enabled: settings.tutorSuggestions !== false,
        reminders_enabled: settings.notifications !== false,
        performance_mode: Boolean(settings.performanceMode),
        dashboard_modules: { ...settings.dashboardModules },
        updated_at: new Date().toISOString()
    };
}

async function persistAppSettings(nextSettings = appSettings) {
    if (!currentUser?.id || appSettingsOwnerId === 'guest' || String(currentUser.id) !== String(appSettingsOwnerId)) {
        notify('Inicia sesión para guardar tus preferencias.', 'error');
        return false;
    }

    try {
        const { error } = await getSupabaseClient()
            .from('user_preferences')
            .upsert(appSettingsToDatabase(nextSettings), { onConflict: 'user_id' });

        if (error) throw error;
        writeAppSettingsCache(nextSettings);
        return true;
    } catch (error) {
        console.error('[SETTINGS] Error guardando preferencias:', {
            message: error?.message || 'unknown_error',
            code: error?.code || null
        });
        notify('No se pudo guardar la preferencia. Se restauró el valor anterior.', 'error');
        return false;
    }
}

async function switchAppSettingsUser(user, { deferReminders = false } = {}) {
    const userId = user?.id ? String(user.id) : '';
    const generation = authOperationGeneration;
    dashboardSettingsDraft = null;
    settingsReminderKey = '';

    if (!userId) {
        appSettingsOwnerId = 'guest';
        appSettings = cloneDefaultAppSettings();
        clearLegacyGlobalSettings();
        applyAppSettings();
        return;
    }

    appSettingsOwnerId = userId;
    const cached = readCachedAppSettings(userId);
    appSettings = {
        ...cached,
        sounds: typeof user?.user_metadata?.interface_sounds_enabled === 'boolean'
            ? user.user_metadata.interface_sounds_enabled
            : cached.sounds
    };
    applyAppSettings();

    try {
        const { data, error } = await getSupabaseClient()
            .from('user_preferences')
            .select('user_id, sounds_enabled, animations_enabled, ai_suggestions_enabled, reminders_enabled, performance_mode, dashboard_modules, updated_at')
            .eq('user_id', userId)
            .maybeSingle();

        if (error) throw error;
        if (generation !== authOperationGeneration || appSettingsOwnerId !== userId) return;

        if (data) {
            appSettings = appSettingsFromDatabase(data);
            writeAppSettingsCache(appSettings);
        } else {
            const initialSettings = mergeAppSettings(appSettings);
            appSettings = initialSettings;
            if (!await persistAppSettings(initialSettings)) {
                console.warn('[SETTINGS] Se mantiene la caché aislada hasta poder crear la fila remota.');
            }
        }
    } catch (error) {
        console.warn('[SETTINGS] No se pudieron cargar preferencias remotas; se usa la caché de esta cuenta.', {
            message: error?.message || 'network_error',
            code: error?.code || null
        });
    }

    if (generation !== authOperationGeneration || appSettingsOwnerId !== userId) return;
    clearLegacyGlobalSettings();
    applyAppSettings();
    if (!deferReminders) await runSmartReminders();
}

function updateSettingsSwitchLabel(input) {
    const switchControl = input.closest('.settings-switch');
    const label = switchControl?.querySelector('.settings-switch-label');
    const card = input.closest('.settings-card');
    const disabledNote = card?.querySelector('.settings-disabled-note');
    const enabled = Boolean(input.checked);

    if (label) label.textContent = enabled ? 'Activado' : 'Desactivado';
    if (card) card.dataset.settingState = enabled ? 'enabled' : 'disabled';
    if (disabledNote) disabledNote.setAttribute('aria-hidden', String(enabled));

    if (input.dataset.settingToggle === 'notifications') {
        const description = card?.querySelector('#notifications-description');
        if (description) {
            description.textContent = enabled
                ? 'Recibe avisos internos y correos sobre tareas próximas a vencer, además de recordatorios para eventos compatibles creados desde AC Edunity.'
                : 'No recibirás correos ni avisos automáticos de AC Edunity. Tus tareas, exámenes y eventos seguirán guardados. Las notificaciones configuradas directamente en Google Calendar se administran desde Google.';
        }
    }
}

function syncAppSettingsControls() {
    if (!appSettings) return;
    document.querySelectorAll('[data-setting-toggle]').forEach(input => {
        const key = input.dataset.settingToggle;
        input.checked = Boolean(appSettings[key]);
        input.setAttribute('aria-checked', String(input.checked));
        updateSettingsSwitchLabel(input);
    });
    document.querySelectorAll('[data-dashboard-module]').forEach(input => {
        if (input.matches('input')) {
            const source = dashboardSettingsDraft || appSettings.dashboardModules;
            input.checked = source[input.dataset.dashboardModule] !== false;
        }
    });
}

function applyTutorSuggestionPreference() {
    const hasConversationMessages = Boolean(activeTutorUserId && Array.isArray(tutorState?.history) && tutorState.history.length);
    const shouldShowSuggestions = Boolean(appSettings?.tutorSuggestions && activeTutorUserId && !hasConversationMessages);

    document.querySelectorAll('[data-tutor-auto-suggestions]').forEach(element => {
        element.hidden = !shouldShowSuggestions;
    });
}

function applyAppSettings() {
    if (!appSettings) appSettings = cloneDefaultAppSettings();
    const reduceMotion = !appSettings.animations;
    applyInterfaceSoundPreference(appSettings.sounds, { persistLocal: false });
    document.documentElement.classList.toggle('reduce-app-motion', reduceMotion);
    document.body.classList.toggle('reduce-app-motion', reduceMotion);
    document.documentElement.classList.toggle('performance-mode', appSettings.performanceMode);
    document.body.classList.toggle('performance-mode', appSettings.performanceMode);
    landingTutorDemoController?.syncMotionPreference?.();
    applyTutorSuggestionPreference();
    applyDashboardModulePreferences();
    syncAppSettingsControls();
}

async function updateAppSetting(key, value, input) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_APP_SETTINGS, key) || key === 'dashboardModules') return;
    const previousSettings = mergeAppSettings(appSettings);
    appSettings = { ...appSettings, [key]: Boolean(value) };
    applyAppSettings();

    if (!await persistAppSettings(appSettings)) {
        appSettings = previousSettings;
        applyAppSettings();
        return;
    }

    if (key === 'sounds' && appSettings.sounds) playInterfaceSound();
    if (key === 'notifications' && appSettings.notifications) runSmartReminders({ force: true });
    notify('Preferencia guardada.', 'success');
    if (input) updateSettingsSwitchLabel(input);
}

function applyDashboardModulePreferences() {
    const dashboard = document.getElementById('dashboard');
    if (!dashboard || !appSettings) return;
    let visibleModules = 0;
    dashboard.querySelectorAll('[data-dashboard-module]').forEach(module => {
        const key = module.dataset.dashboardModule;
        if (!module.matches('input') && Object.prototype.hasOwnProperty.call(appSettings.dashboardModules, key)) {
            const isVisible = appSettings.dashboardModules[key] !== false;
            module.hidden = !isVisible;
            if (isVisible) visibleModules += 1;
        }
    });
    const emptyState = dashboard.querySelector('[data-dashboard-modules-empty]');
    if (emptyState) emptyState.hidden = visibleModules > 0;
}

function openSettingsModal(name) {
    const modal = document.querySelector(`[data-settings-modal="${name}"]`);
    if (!modal) return;
    if (name === 'dashboard') {
        dashboardSettingsDraft = { ...appSettings.dashboardModules };
        syncAppSettingsControls();
    }
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('settings-modal-open');
    modal.querySelector('button, input, select, a')?.focus();
}

function closeSettingsModal(name) {
    const modal = document.querySelector(`[data-settings-modal="${name}"]`);
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('settings-modal-open');
    dashboardSettingsDraft = null;
    syncAppSettingsControls();
    document.querySelector(`[data-open-settings-modal="${name}"]`)?.focus();
}

function updateDashboardSettingsDraft(key, enabled) {
    if (!dashboardSettingsDraft || !Object.prototype.hasOwnProperty.call(DEFAULT_APP_SETTINGS.dashboardModules, key)) return;
    dashboardSettingsDraft[key] = Boolean(enabled);
}

async function saveDashboardSettings() {
    if (!dashboardSettingsDraft) return;
    const previousSettings = mergeAppSettings(appSettings);
    appSettings = { ...appSettings, dashboardModules: { ...dashboardSettingsDraft } };
    applyAppSettings();

    if (!await persistAppSettings(appSettings)) {
        appSettings = previousSettings;
        dashboardSettingsDraft = { ...previousSettings.dashboardModules };
        applyAppSettings();
        return;
    }

    closeSettingsModal('dashboard');
    applyAppSettings();
    notify('Panel actualizado correctamente.', 'success');
}

async function restoreDashboardSettingsDefaults() {
    dashboardSettingsDraft = { ...DEFAULT_APP_SETTINGS.dashboardModules };
    syncAppSettingsControls();
    await saveDashboardSettings();
}

function useTutorSuggestion(promptText) {
    const input = document.getElementById('ai-topic');
    if (!input) return;

    const suggestionTemplates = {
        'Explícame un tema paso a paso con un ejemplo sencillo.': 'Explícame un tema sobre ',
        'Crea cinco preguntas para repasar mi próxima evaluación.': 'Prepárame una evaluación sobre ',
        'Ayúdame a crear un plan breve de estudio para hoy.': 'Crea un plan de estudio sobre '
    };
    const template = suggestionTemplates[String(promptText || '').trim()];
    if (!template) return;

    const currentText = String(input.value || '');
    const currentTrimmed = currentText.trim();
    const isPreviousTemplate = Object.values(suggestionTemplates)
        .some(value => value.trim() === currentTrimmed);

    if (currentTrimmed && !isPreviousTemplate) {
        notify('Borra el texto actual para usar esta sugerencia.', 'info');
        input.focus();
        input.setSelectionRange(currentText.length, currentText.length);
        return;
    }

    input.value = template;
    input.focus();
    input.setSelectionRange(template.length, template.length);
}

function getReminderCandidates(workspace) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return (workspace?.tasks || [])
        .filter(task => task.status !== 'completed' && task.due)
        .map(task => {
            const normalized = normalizeDate(task.due);
            const date = normalized ? new Date(`${normalized}T00:00:00`) : null;
            const days = date && !Number.isNaN(date.getTime()) ? Math.round((date - today) / 86400000) : null;
            return { task, days };
        })
        .filter(item => item.days !== null && item.days <= 3)
        .sort((a, b) => a.days - b.days);
}

async function runSmartReminders({ force = false } = {}) {
    if (!appSettings?.notifications || !currentUser?.id || !academicYearManager.selected()) return;
    const reminderKey = `${currentUser.id}:${academicYearManager.selected().id}:unread`;
    if (!force && settingsReminderKey === reminderKey) return;
    settingsReminderKey = reminderKey;

    try {
        const sb = getSupabaseClient();
        const { data, error } = await academicTable('internal_notifications')
            .select('id,title,message,notification_type,created_at')
            .eq('user_id', currentUser.id)
            .is('read_at', null)
            .order('created_at', { ascending: true })
            .limit(10);

        if (error) throw error;
        if (!data?.length) return;

        data.forEach(item => notify(
            `${item.title}: ${item.message}`,
            item.notification_type === 'due_2h' || item.notification_type === 'overdue' ? 'error' : 'info'
        ));

        const ids = data.map(item => item.id);
        const { error: readError } = await academicTable('internal_notifications')
            .update({ read_at: new Date().toISOString() })
            .in('id', ids)
            .eq('user_id', currentUser.id);
        if (readError) throw readError;
    } catch (error) {
        settingsReminderKey = '';
        console.warn('[REMINDERS] No se pudieron sincronizar avisos internos:', {
            message: error?.message || 'network_error',
            code: error?.code || null
        });
    }
}

function bindAppSettingsControls() {
    document.querySelectorAll('[data-setting-toggle]').forEach(input => {
        if (input.dataset.settingsBound === 'true') return;
        input.dataset.settingsBound = 'true';
        input.addEventListener('change', () => updateAppSetting(input.dataset.settingToggle, input.checked, input));
    });
    document.querySelectorAll('[data-setting-toggle]').forEach(input => {
        if (input.dataset.settingsKeyboardBound === 'true') return;
        input.dataset.settingsKeyboardBound = 'true';
        input.addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            input.click();
        });
    });
    document.querySelectorAll('[data-dashboard-module]').forEach(input => {
        if (!input.matches('input') || input.dataset.settingsBound === 'true') return;
        input.dataset.settingsBound = 'true';
        input.addEventListener('change', () => updateDashboardSettingsDraft(input.dataset.dashboardModule, input.checked));
    });
    document.querySelectorAll('[data-open-settings-modal]').forEach(button => {
        if (button.dataset.settingsBound === 'true') return;
        button.dataset.settingsBound = 'true';
        button.addEventListener('click', () => openSettingsModal(button.dataset.openSettingsModal));
    });
    document.querySelectorAll('[data-close-settings-modal]').forEach(button => {
        if (button.dataset.settingsBound === 'true') return;
        button.dataset.settingsBound = 'true';
        button.addEventListener('click', () => closeSettingsModal(button.dataset.closeSettingsModal));
    });
    const saveDashboardButton = document.querySelector('[data-save-dashboard-settings]');
    if (saveDashboardButton && saveDashboardButton.dataset.settingsBound !== 'true') {
        saveDashboardButton.dataset.settingsBound = 'true';
        saveDashboardButton.addEventListener('click', saveDashboardSettings);
    }
    const restoreDashboardButton = document.querySelector('[data-restore-dashboard-settings]');
    if (restoreDashboardButton && restoreDashboardButton.dataset.settingsBound !== 'true') {
        restoreDashboardButton.dataset.settingsBound = 'true';
        restoreDashboardButton.addEventListener('click', restoreDashboardSettingsDefaults);
    }
    document.querySelectorAll('[data-tutor-suggestion]').forEach(button => {
        if (button.dataset.settingsBound === 'true') return;
        button.dataset.settingsBound = 'true';
        button.addEventListener('click', () => useTutorSuggestion(button.dataset.tutorSuggestion));
    });
    if (document.body.dataset.settingsEscapeBound !== 'true') {
        document.body.dataset.settingsEscapeBound = 'true';
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            const openModal = document.querySelector('[data-settings-modal]:not([hidden])');
            if (openModal) closeSettingsModal(openModal.dataset.settingsModal);
        });
    }
    syncAppSettingsControls();
}

function initializeAppSettings() {
    appSettingsOwnerId = 'guest';
    appSettings = cloneDefaultAppSettings();
    clearLegacyGlobalSettings();
    bindAppSettingsControls();
    applyAppSettings();
}

// Forzamos que los handlers globales apunten a las funciones finales con Supabase.
window.handleRegister = handleRegister;
window.handleLogin = handleLogin;
window.handleLogout = handleLogout;
window.openPasswordResetModal = openPasswordResetModal;
window.closePasswordResetModal = closePasswordResetModal;
window.handlePasswordReset = handlePasswordReset;
window.handleUpdatePassword = handleUpdatePassword;
window.toggleInterfaceSounds = toggleInterfaceSounds;
window.openSubjectForm = openSubjectForm;
window.openTaskForm = openTaskForm;
window.toggleTask = toggleTask;
window.showDashboard = showDashboard;
window.showApp = showApp;
window.showLanding = showLanding;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeApp);
} else {
    initializeApp();
}
