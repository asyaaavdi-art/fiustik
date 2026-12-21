// Профиль: данные пользователя, телефон и адрес для доставки
(function () {
    const API = window.API_BASE;
    const token = localStorage.getItem("token");

    // ---------- Меню ----------

    // Умный пункт меню: вошёл — «Профиль», гость — «Войти»
    const navProfile = document.getElementById("nav-profile");
    if (navProfile) {
        if (token) {
            navProfile.textContent = "Профиль";
            navProfile.href = "profile.html";
        } else {
            navProfile.textContent = "Войти";
            navProfile.href = "auth.html";
        }
    }

    // Подсветка активного пункта меню
    const page = location.pathname.split("/").pop() || "index.html";
    document.querySelectorAll(".nav__list a").forEach(function (link) {
        const target = link.getAttribute("href").split("?")[0];
        if (target === page) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });

    // ---------- Доступ ----------

    // Без токена — на авторизацию
    if (!token) {
        window.location.href = "auth.html";
        return;
    }

    function authHeaders(extra) {
        const headers = { "Authorization": "Bearer " + token };
        if (extra) Object.assign(headers, extra);
        return headers;
    }

    const form = document.getElementById("profile-form");
    const status = document.getElementById("profile-status");

    // ВАЖНО: form.name — это имя самой формы, а не поле «Имя»,
    // поэтому поля достаём через querySelector
    const nameInput = form.querySelector('input[name="name"]');
    const phoneInput = form.querySelector('input[name="phone"]');
    const addressInput = form.querySelector('textarea[name="address"]');

    // Элементы сворачивания
    const summary = document.getElementById("delivery-summary");
    const toggleBtn = document.getElementById("delivery-toggle");
    const cancelBtn = document.getElementById("delivery-cancel");

    let lastMe = null;

    // ---------- Сворачивание данных доставки ----------

    // Заполнены ли данные доставки
    function hasDeliveryData(me) {
        return Boolean(me.phone && me.address);
    }

    // Показать сводку и спрятать форму (или наоборот)
    function collapseDelivery(me) {
        if (!summary || !toggleBtn) return;
        if (hasDeliveryData(me)) {
            document.getElementById("summary-name").textContent = me.name || "—";
            document.getElementById("summary-phone").textContent = me.phone;
            document.getElementById("summary-address").textContent = me.address;
            summary.hidden = false;
            toggleBtn.hidden = false;
            form.hidden = true;
            if (cancelBtn) cancelBtn.hidden = true;
        } else {
            // данных ещё нет — показываем форму, чтобы заполнить
            summary.hidden = true;
            toggleBtn.hidden = true;
            form.hidden = false;
        }
    }

    function expandDelivery() {
        summary.hidden = true;
        toggleBtn.hidden = true;
        form.hidden = false;
        if (cancelBtn) cancelBtn.hidden = false;
        nameInput.focus();
    }

    if (toggleBtn) {
        toggleBtn.addEventListener("click", expandDelivery);
    }

    if (cancelBtn) {
        cancelBtn.addEventListener("click", function () {
            if (lastMe) {
                nameInput.value = lastMe.name || "";
                phoneInput.value = lastMe.phone || "";
                addressInput.value = lastMe.address || "";
            }
            collapseDelivery(lastMe || {});
        });
    }

    // ---------- Загрузка профиля ----------

    async function loadProfile() {
        try {
            const response = await fetch(API + "/me", { headers: authHeaders() });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (!response.ok) throw new Error("Статус " + response.status);
            const me = await response.json();

            document.getElementById("profile-name").textContent = me.name;
            document.getElementById("profile-email").textContent = me.email;

            nameInput.value = me.name || "";
            phoneInput.value = me.phone || "";
            addressInput.value = me.address || "";

            lastMe = me;
            collapseDelivery(me);
        } catch (error) {
            console.error(error);
            document.getElementById("profile-name").textContent = "Не удалось загрузить профиль";
        }
    }

    // ---------- Мои заказы ----------

    function formatPrice(value) {
        return value.toLocaleString("ru-RU") + " ₽";
    }

    function formatDate(iso) {
        const d = new Date(iso);
        return d.toLocaleDateString("ru-RU") + " " +
            d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    }

    async function loadOrders() {
        const wrap = document.getElementById("orders-list");
        if (!wrap) return;

        try {
            const response = await fetch(API + "/orders", { headers: authHeaders() });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (!response.ok) throw new Error("Статус " + response.status);
            const orders = await response.json();

            wrap.innerHTML = "";

            if (orders.length === 0) {
                wrap.innerHTML = '<p class="orders__empty">Заказов пока нет. Загляните в каталог ✦</p>';
                return;
            }

            orders.forEach(function (order) {
                const card = document.createElement("article");
                card.className = "orders__item";

                const head = document.createElement("div");
                head.className = "orders__head";

                const title = document.createElement("h3");
                title.className = "orders__number";
                title.textContent = "Заказ №" + order.id;

                const statusBadge = document.createElement("span");
                statusBadge.className = "orders__status";
                statusBadge.textContent = order.status;

                head.append(title, statusBadge);

                const meta = document.createElement("p");
                meta.className = "orders__meta";
                meta.textContent = formatDate(order.created_at);

                const list = document.createElement("ul");
                list.className = "orders__goods";
                order.items.forEach(function (item) {
                    const li = document.createElement("li");
                    li.textContent = (item.name || "Костюм") +
                        (item.label ? ", размер " + item.label : "") +
                        " × " + item.quantity;
                    list.append(li);
                });

                const total = document.createElement("p");
                total.className = "orders__total";
                total.textContent = "Итого: " + formatPrice(order.total);

                card.append(head, meta, list, total);
                wrap.append(card);
            });
        } catch (error) {
            console.error(error);
            wrap.innerHTML = '<p class="orders__empty">Не удалось загрузить заказы. Проверьте, что сервер запущен.</p>';
        }
    }

    // ---------- Сохранение данных доставки ----------

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        status.textContent = "Сохраняем…";
        try {
            const response = await fetch(API + "/me", {
                method: "PATCH",
                headers: authHeaders({ "Content-Type": "application/json" }),
                body: JSON.stringify({
                    name: nameInput.value.trim(),
                    phone: phoneInput.value.trim(),
                    address: addressInput.value.trim(),
                }),
            });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (response.ok) {
                const me = await response.json();
                document.getElementById("profile-name").textContent = me.name;
                status.textContent = "Сохранено ✓";
                lastMe = me;
                setTimeout(function () {
                    status.textContent = "";
                    collapseDelivery(me);
                }, 1200);
            } else {
                const err = await response.json().catch(() => ({}));
                status.textContent = err.detail || "Не удалось сохранить";
            }
        } catch (error) {
            console.error(error);
            status.textContent = "Ошибка сети. Проверьте, что сервер запущен.";
        }
    });

    // ---------- Выход ----------

    document.getElementById("logout-btn").addEventListener("click", function () {
        localStorage.removeItem("token");
        window.location.href = "auth.html";
    });

    loadProfile();
    loadOrders();
})();
