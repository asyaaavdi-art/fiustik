// Избранное: список, удаление, выбор размера и добавление в корзину
(function () {
    const API = window.API_BASE;
    const token = localStorage.getItem("token");
    const list = document.getElementById("favorites-list");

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

    // Кэш размеров по id костюма: грузим один раз при первом клике
    const sizesCache = {};

    async function loadSizes(costumeId) {
        if (sizesCache[costumeId]) return sizesCache[costumeId];
        const response = await fetch(API + "/costumes/" + costumeId, { headers: authHeaders() });
        if (!response.ok) throw new Error("Статус " + response.status);
        const costume = await response.json();
        sizesCache[costumeId] = costume.sizes || [];
        return sizesCache[costumeId];
    }

    async function removeFromFavorites(costumeId) {
        try {
            const resp = await fetch(API + "/favorites/" + costumeId, {
                method: "DELETE",
                headers: authHeaders(),
            });
            // 404 — значит уже удалено, это тоже «успех»
            return resp.ok || resp.status === 404;
        } catch (err) {
            console.error(err);
            return false;
        }
    }

    async function addToCart(item, sizeId, feedback) {
        try {
            const response = await fetch(API + "/cart", {
                method: "POST",
                headers: authHeaders({ "Content-Type": "application/json" }),
                body: JSON.stringify({
                    costume_id: item.costume_id,
                    size_id: sizeId,
                    quantity: 1,
                }),
            });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (response.ok) {
                // Товар попал в корзину — убираем его из избранного
                const removed = await removeFromFavorites(item.costume_id);
                if (removed) {
                    feedback.textContent = "";
                    feedback.className = "favorites__feedback favorites__feedback--ok";
                    loadFavorites();
                } else {
                    feedback.textContent = "не удалось убрать из избранного";
                    feedback.className = "favorites__feedback favorites__feedback--ok";
                    loadFavorites();
                }
            } else {
                feedback.textContent = "Не удалось добавить в корзину";
                feedback.className = "favorites__feedback favorites__feedback--err";
            }
        } catch (error) {
            console.error(error);
            feedback.textContent = "Сервер недоступен";
            feedback.className = "favorites__feedback favorites__feedback--err";
        }
    }

    async function loadFavorites() {
        try {
            const response = await fetch(API + "/favorites", { headers: authHeaders() });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (!response.ok) throw new Error("Статус " + response.status);
            const favorites = await response.json();

            list.innerHTML = "";
            if (favorites.length === 0) {
                const note = document.createElement("p");
                note.className = "favorites__empty";
                note.textContent = "В избранном пока пусто. Отмечайте костюмы в каталоге — они появятся здесь.";
                list.append(note);
                return;
            }

            favorites.forEach(function (item) {
                const row = document.createElement("div");
                row.className = "favorites__item";

                const img = document.createElement("img");
                img.className = "favorites__img";
                img.src = item.image_url || "images/logo.png";
                img.alt = item.name;
                const photoLink = document.createElement("a");
                photoLink.href = "item.html?id=" + item.costume_id;
                photoLink.append(img);

                const info = document.createElement("div");
                info.className = "favorites__info";
                const link = document.createElement("a");
                link.href = "item.html?id=" + item.costume_id;
                link.textContent = item.name;
                const price = document.createElement("p");
                price.className = "favorites__price";
                price.textContent = formatPrice(item.price);

                // Выбор размера + кнопка «В корзину»
                const buy = document.createElement("div");
                buy.className = "favorites__buy";
                const sizeSelect = document.createElement("select");
                sizeSelect.className = "favorites__size";
                const placeholder = document.createElement("option");
                placeholder.value = "";
                placeholder.textContent = "Размер";
                sizeSelect.append(placeholder);
                sizeSelect.addEventListener("focus", async function () {
                    if (sizeSelect.options.length > 1) return;
                    try {
                        const sizes = await loadSizes(item.costume_id);
                        sizes.forEach(function (size) {
                            const option = document.createElement("option");
                            option.value = size.id;
                            option.textContent = size.label;
                            sizeSelect.append(option);
                        });
                    } catch (error) {
                        console.error(error);
                    }
                });

                const addButton = document.createElement("button");
                addButton.type = "button";
                addButton.className = "button";
                addButton.textContent = "В корзину";

                const feedback = document.createElement("p");
                feedback.className = "favorites__feedback";

                addButton.addEventListener("click", function () {
                    feedback.textContent = "";
                    feedback.className = "favorites__feedback";
                    if (!sizeSelect.value) {
                        feedback.textContent = "Выберите размер";
                        feedback.className = "favorites__feedback favorites__feedback--err";
                        return;
                    }
                    addToCart(item, Number(sizeSelect.value), feedback);
                });

                buy.append(sizeSelect, addButton);

                info.append(link, price, buy, feedback);

                const remove = document.createElement("button");
                remove.type = "button";
                remove.className = "favorites__remove";
                remove.textContent = "Убрать";
                remove.addEventListener("click", async function () {
                    const removed = await removeFromFavorites(item.costume_id);
                    if (removed) {
                        loadFavorites();
                    } else {
                        feedback.textContent = "Не удалось убрать из избранного";
                        feedback.className = "favorites__feedback favorites__feedback--err";
                    }
                });

                row.append(photoLink, info, remove);
                list.append(row);
            });
        } catch (error) {
            console.error(error);
            list.innerHTML = "";
            const note = document.createElement("p");
            note.className = "favorites__empty";
            note.textContent = "Не удалось загрузить избранное. Проверьте, что сервер запущен.";
            list.append(note);
        }
    }

    loadFavorites();
})();
