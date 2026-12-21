// Форма обратной связи: проверка полей и отправка на FastAPI без перезагрузки.
(function () {
    const form = document.getElementById("contact-form");
    if (!form) return;
    const status = document.getElementById("contact-status");

    function setError(name, message) {
        const node = form.querySelector('[data-error-for="' + name + '"]');
        if (node) node.textContent = message;
    }

    function validate(data) {
        let valid = true;
        setError("name", "");
        setError("email", "");
        setError("message", "");
        if (data.name.length < 2) {
            setError("name", "Введите имя (не менее 2 символов).");
            valid = false;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
            setError("email", "Введите корректный адрес электронной почты.");
            valid = false;
        }
        if (data.text.length < 10) {
            setError("message", "Сообщение должно содержать не менее 10 символов.");
            valid = false;
        }
        return valid;
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = {
            name: form.elements.name.value.trim(),
            email: form.elements.email.value.trim(),
            text: form.elements.message.value.trim()
        };
        status.textContent = "";
        status.classList.remove("form-status--error");
        if (!validate(data)) return;

        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        submit.textContent = "Отправляем…";
        try {
            const response = await fetch(window.API_BASE + "/messages", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data)
            });
            if (!response.ok) {
                const result = await response.json().catch(function () { return {}; });
                throw new Error(result.detail || "Не удалось отправить сообщение.");
            }
            status.textContent = "Спасибо! Сообщение отправлено.";
            form.reset();
        } catch (error) {
            status.textContent = error.message || "Ошибка сети. Попробуйте позже.";
            status.classList.add("form-status--error");
        } finally {
            submit.disabled = false;
            submit.textContent = "Отправить заявку";
        }
    });
})();
