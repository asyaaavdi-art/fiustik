// Корзина: загрузка позиций, изменение количества, удаление, итоги, оформление заказа
(function () {
    const API = window.API_BASE;
    const token = localStorage.getItem("token");

    const list = document.getElementById("cart-list");
    const summary = document.querySelector(".cart-summary");
    const cartGrid = document.querySelector(".cart");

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

    function formatPrice(value) {
        return value.toLocaleString("ru-RU") + " ₽";
    }

    // ---------- Переключение вида: пустая корзина / с товарами ----------

    function showSummary(visible) {
        if (summary) summary.hidden = !visible;
    }

    function setEmptyMode(empty) {
        if (cartGrid) cartGrid.classList.toggle("cart--empty", empty);
    }

    // ---------- Отрисовка: пустая корзина ----------

    function renderEmptyCart() {
        list.innerHTML = "";
        setEmptyMode(true);
        showSummary(false);

        const block = document.createElement("div");
        block.className = "cart-empty";
        block.innerHTML =
            '<span class="cart-empty__icon">✦</span>' +
            '<h2 class="cart-empty__title">Пока пусто</h2>' +
            '<p class="cart-empty__text">В корзине ещё нет костюмов. Загляните в каталог — там вас ждут платья для программ любой сложности.</p>' +
            '<a class="button cart-empty__cta" href="catalog.html">Перейти в каталог</a>';
        list.append(block);
    }

    // ---------- Отрисовка: заказ успешно оформлен ----------

    function renderOrderSuccess() {
        list.innerHTML = "";
        setEmptyMode(true);
        showSummary(false);

        const block = document.createElement("div");
        block.className = "cart-empty";
        block.innerHTML =
            '<span class="cart-empty__icon">✦</span>' +
            '<h2 class="cart-empty__title">Заказ оформлен!</h2>' +
            '<p class="cart-empty__text">Спасибо! Ваш заказ принят. С вами свяжется наш менеджер по вашей контактной почте.</p>' +
            '<div class="cart-empty__actions">' +
            '<a class="button cart-empty__cta" href="profile.html">Посмотреть в профиле</a>' +
            '<a class="button cart-empty__cta" href="catalog.html">Вернуться в каталог</a>' +
            '</div>';
        list.append(block);
    }

    // ---------- Отрисовка: товары ----------

    function render(items) {
        list.innerHTML = "";

        if (items.length === 0) {
            renderEmptyCart();
            return;
        }

        setEmptyMode(false);
        showSummary(true);

        items.forEach(function (item) {
            const card = document.createElement("article");
            card.className = "cart-item";

            const link = document.createElement("a");
            link.className = "cart-item__link";
            link.href = "item.html?id=" + item.costume_id;

            const photo = document.createElement("div");
            photo.className = "cart-item__photo";
            const img = document.createElement("img");
            img.src = item.image_url || "images/logo.png";
            img.alt = item.name;
            photo.append(img);

            const info = document.createElement("div");
            info.className = "cart-item__info";
            const title = document.createElement("h3");
            title.className = "cart-item__title";
            title.textContent = item.name;
            const program = document.createElement("p");
            program.className = "cart-item__program";
            program.textContent = item.label
                ? "Размер: " + item.label
                : "Размер не выбран";
            const stock = document.createElement("p");
            stock.className = "cart-item__program";
            stock.textContent = "Остаток на складе: " + (item.stock ?? "—") + " шт.";
            const price = document.createElement("p");
            price.className = "cart-item__price";
            price.textContent = formatPrice(item.price);
            info.append(title, program, stock, price);

            link.append(photo, info);

            const actions = document.createElement("div");
            actions.className = "cart-item__actions";

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "cart-item__remove";
            remove.setAttribute("aria-label", "Удалить из корзины");
            remove.textContent = "✕";
            remove.addEventListener("click", function () {
                removeItem(item.id);
            });

            const qty = document.createElement("div");
            qty.className = "cart-item__qty";

            const minus = document.createElement("button");
            minus.type = "button";
            minus.className = "cart-item__btn";
            minus.setAttribute("aria-label", "Уменьшить количество");
            minus.textContent = "−";
            minus.addEventListener("click", function () {
                changeQty(item.id, item.quantity - 1);
            });

            const count = document.createElement("span");
            count.className = "cart-item__count";
            count.setAttribute("aria-live", "polite");
            count.textContent = item.quantity;

            const plus = document.createElement("button");
            plus.type = "button";
            plus.className = "cart-item__btn";
            plus.setAttribute("aria-label", "Увеличить количество");
            plus.textContent = "+";
            plus.addEventListener("click", function () {
                changeQty(item.id, item.quantity + 1);
            });

            qty.append(minus, count, plus);
            actions.append(remove, qty);
            card.append(link, actions);
            list.append(card);
        });

        // Итоги
        const totalQty = items.reduce(function (sum, item) {
            return sum + item.quantity;
        }, 0);
        const total = items.reduce(function (sum, item) {
            return sum + item.price * item.quantity;
        }, 0);
        document.getElementById("summary-count").textContent = "Товары (" + totalQty + ")";
        document.getElementById("summary-goods").textContent = formatPrice(total);
        document.getElementById("summary-total").textContent = formatPrice(total);
    }

    // ---------- Загрузка ----------

    async function loadCart() {
        try {
            const response = await fetch(API + "/cart", { headers: authHeaders() });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (!response.ok) throw new Error("Статус " + response.status);
            render(await response.json());
        } catch (error) {
            console.error(error);
            setEmptyMode(false);
            showSummary(true);
            list.innerHTML = "";
            const note = document.createElement("p");
            note.className = "cart__intro";
            note.textContent = "Не удалось загрузить корзину. Проверьте, что сервер запущен.";
            list.append(note);
        }
    }

    // ---------- Действия ----------

    async function changeQty(itemId, quantity) {
        if (quantity < 1) {
            removeItem(itemId);
            return;
        }
        if (quantity > 99) return;
        try {
            const response = await fetch(API + "/cart/" + itemId, {
                method: "PATCH",
                headers: authHeaders({ "Content-Type": "application/json" }),
                body: JSON.stringify({ quantity: quantity }),
            });
            if (response.ok) loadCart();
        } catch (error) {
            console.error(error);
        }
    }

    async function removeItem(itemId) {
        try {
            const response = await fetch(API + "/cart/" + itemId, {
                method: "DELETE",
                headers: authHeaders(),
            });
            if (response.ok) loadCart();
        } catch (error) {
            console.error(error);
        }
    }

    // ---------- Оформление заказа ----------

    const checkoutBtn = document.querySelector(".cart-summary__checkout");

    if (checkoutBtn) {
        checkoutBtn.addEventListener("click", async function () {
            checkoutBtn.disabled = true;
            checkoutBtn.textContent = "Оформляем…";

            try {
                const response = await fetch(API + "/orders", {
                    method: "POST",
                    headers: authHeaders({ "Content-Type": "application/json" }),
                    body: JSON.stringify({ comment: "" }),
                });

                if (response.status === 401) {
                    localStorage.removeItem("token");
                    window.location.href = "auth.html";
                    return;
                }

                if (response.status === 400) {
                    const err = await response.json().catch(() => ({}));
                    alert(err.detail || "Заполните телефон и адрес доставки в профиле");
                    window.location.href = "profile.html";
                    return;
                }

                if (response.ok) {
                    // Корзина на сервере уже пуста — показываем благодарность
                    renderOrderSuccess();
                    return;
                }

                const err = await response.json().catch(() => ({}));
                alert(err.detail || "Не удалось оформить заказ");
            } catch (error) {
                console.error(error);
                alert("Ошибка сети. Проверьте, что сервер запущен.");
            } finally {
                checkoutBtn.disabled = false;
                checkoutBtn.textContent = "Оформить заказ";
            }
        });
    }

    loadCart();
})();
