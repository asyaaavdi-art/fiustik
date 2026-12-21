// Регистрация, вход и переключение форм личного кабинета.
(function () {
    const API = window.API_BASE;

    const tabLogin = document.getElementById("tab-login");
    const tabRegister = document.getElementById("tab-register");
    const formLogin = document.getElementById("form-login");
    const formRegister = document.getElementById("form-register");
    const loginMessage = document.getElementById("login-message");
    const registerMessage = document.getElementById("register-message");

    const loginEmail = formLogin.querySelector('input[name="email"]');
    const loginPassword = formLogin.querySelector('input[name="password"]');
    const registerName = formRegister.querySelector('input[name="name"]');
    const registerEmail = formRegister.querySelector('input[name="email"]');
    const registerPassword = formRegister.querySelector('input[name="password"]');

    function showTab(which) {
        const isLogin = which === "login";
        tabLogin.classList.toggle("auth__tab--active", isLogin);
        tabLogin.setAttribute("aria-selected", String(isLogin));
        tabRegister.classList.toggle("auth__tab--active", !isLogin);
        tabRegister.setAttribute("aria-selected", String(!isLogin));
        formLogin.hidden = !isLogin;
        formRegister.hidden = isLogin;
    }

    function showMessage(element, message, success) {
        element.textContent = message;
        element.classList.toggle("auth__message--ok", Boolean(success));
    }

    tabLogin.addEventListener("click", function () { showTab("login"); });
    tabRegister.addEventListener("click", function () { showTab("register"); });

    const navProfile = document.getElementById("nav-profile");
    const token = localStorage.getItem("token");
    if (navProfile) {
        navProfile.textContent = token ? "Профиль" : "Войти";
        navProfile.href = token ? "profile.html" : "auth.html";
    }

    if (token) {
        showMessage(loginMessage, "Вы уже вошли. Открываем профиль…", true);
        window.setTimeout(function () {
            window.location.href = "profile.html";
        }, 1000);
    }

    formLogin.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = {
            email: loginEmail.value.trim(),
            password: loginPassword.value,
        };
        if (!data.email || !data.password) {
            showMessage(loginMessage, "Заполните email и пароль.", false);
            return;
        }

        const submitButton = formLogin.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        try {
            const response = await fetch(API + "/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            });
            if (!response.ok) {
                showMessage(loginMessage, "Неверный email или пароль.", false);
                return;
            }
            const result = await response.json();
            localStorage.setItem("token", result.access_token);
            showMessage(loginMessage, "Вход выполнен! Открываем профиль…", true);
            window.setTimeout(function () {
                window.location.href = "profile.html";
            }, 800);
        } catch (error) {
            showMessage(loginMessage, "Сервер недоступен. Проверьте, что он запущен.", false);
            console.error(error);
        } finally {
            submitButton.disabled = false;
        }
    });

    formRegister.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = {
            name: registerName.value.trim(),
            email: registerEmail.value.trim(),
            password: registerPassword.value,
        };
        const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email);
        if (data.name.length < 2 || !validEmail || data.password.length < 8) {
            showMessage(registerMessage, "Укажите имя (минимум 2 символа), корректный email и пароль не короче 8 символов.", false);
            return;
        }

        const submitButton = formRegister.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        try {
            const response = await fetch(API + "/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            });
            if (response.status === 409) {
                showMessage(registerMessage, "Этот email уже зарегистрирован. Попробуйте войти.", false);
                return;
            }
            if (!response.ok) {
                showMessage(registerMessage, "Не удалось зарегистрироваться. Проверьте введённые данные.", false);
                return;
            }
            showMessage(registerMessage, "Регистрация завершена. Теперь войдите под своими данными.", true);
            showTab("login");
            loginEmail.value = data.email;
        } catch (error) {
            showMessage(registerMessage, "Сервер недоступен. Проверьте, что он запущен.", false);
            console.error(error);
        } finally {
            submitButton.disabled = false;
        }
    });
})();
