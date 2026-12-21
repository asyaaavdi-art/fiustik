// Страница товара: данные из API по id из адреса, выбор размера,
// корзина, избранное, курс евро, подбор размера по меркам
(function () {
    const API = window.API_BASE;
    const token = localStorage.getItem("token");

    const params = new URLSearchParams(location.search);
    const costumeId = Number(params.get("id"));

    // ---------- Меню ----------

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

    const page = location.pathname.split("/").pop() || "index.html";
    document.querySelectorAll(".nav__list a").forEach(function (link) {
        const target = link.getAttribute("href").split("?")[0];
        if (target === page) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });

    // ---------- Утилиты ----------

    function authHeaders(extra) {
        const headers = { "Authorization": "Bearer " + token };
        if (extra) Object.assign(headers, extra);
        return headers;
    }

    function formatPrice(value) {
        return value.toLocaleString("ru-RU") + " ₽";
    }

    function rangeText(min, max, unit) {
        if (min === null || min === undefined) return "—";
        return min + "–" + max + (unit ? " " + unit : "");
    }

    function requireLogin() {
        if (!localStorage.getItem("token")) {
            window.location.href = "auth.html";
            return true;
        }
        return false;
    }

    // ---------- Состояние ----------

    let costume = null;
    let costumeSizes = [];      // размеры этого костюма
    let selectedSizeId = null;  // выбранный размер

    // ---------- Элементы ----------

    const titleElement = document.getElementById("product-title");
    const programElement = document.getElementById("product-program");
    const priceElement = document.getElementById("product-price");
    const currencyElement = document.getElementById("currency-price");
    const photoElement = document.getElementById("product-photo");
    const descriptionElement = document.getElementById("product-description");
    const crumbElement = document.getElementById("crumb-name");
    const specsBody = document.getElementById("specs-body");
    const sizeChartBody = document.getElementById("size-chart-body");
    const sizePicker = document.getElementById("size-picker");
    const sizeHint = document.getElementById("size-hint");
    const addButton = document.getElementById("add-to-cart");
    const favoriteButton = document.getElementById("favorite-button");
    const currencySelect = document.getElementById("currency-select");
    const galleryFrame = document.getElementById("product-images");
    const photoCount = document.getElementById("photo-count");
    const photoPrev = document.getElementById("photo-prev");
    const photoNext = document.getElementById("photo-next");

    let gallery = [];
    let galleryIndex = 0;
    let currencyRates = { RUB: 1 };

    // ---------- Курсы валют (внешний API ЦБ РФ) ----------

    async function loadCurrency() {
        currencyElement.textContent = "Загружаем курс ЦБ РФ…";
        try {
            const response = await fetch("https://www.cbr-xml-daily.ru/daily_json.js");
            if (!response.ok) throw new Error("Не удалось получить курсы");
            const data = await response.json();
            currencyRates = {
                RUB: 1,
                EUR: data.Valute.EUR.Value,
                USD: data.Valute.USD.Value,
            };
            updateCurrencyPrice();
        } catch (error) {
            console.error(error);
            currencyElement.textContent = "Курс временно недоступен. Цена указана в рублях.";
            if (currencySelect) currencySelect.value = "RUB";
        }
    }

    function updateCurrencyPrice() {
        const currency = currencySelect ? currencySelect.value : "RUB";
        const rate = currencyRates[currency];
        if (!rate) {
            currencyElement.textContent = "Курс временно недоступен";
            return;
        }
        if (currency === "RUB") {
            currencyElement.textContent = "Цена в рублях";
            return;
        }
        const converted = costume.price / rate;
        const symbols = { EUR: "€", USD: "$" };
        currencyElement.textContent =
            "≈ " + converted.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) +
            " " + symbols[currency] + " · курс ЦБ РФ";
    }

    if (currencySelect) {
        currencySelect.addEventListener("change", updateCurrencyPrice);
    }

    // ---------- Галерея: передний и задний вид ----------

    function showGalleryImage(index) {
        if (!gallery.length) return;
        galleryIndex = (index + gallery.length) % gallery.length;
        photoElement.src = gallery[galleryIndex].src;
        photoElement.alt = gallery[galleryIndex].alt;
        photoCount.textContent = (galleryIndex + 1) + " / " + gallery.length;
        photoPrev.disabled = gallery.length < 2;
        photoNext.disabled = gallery.length < 2;
        photoPrev.hidden = gallery.length < 2;
        photoNext.hidden = gallery.length < 2;
        photoCount.hidden = gallery.length < 2;
        document.querySelector(".product__gallery-hint").hidden = gallery.length < 2;
    }

    function setupGallery() {
        const front = costume.image_url;
        const back = "images/" + costume.slug + "-back.jpg";
        gallery = [
            { src: front, alt: "Костюм «" + costume.name + "», вид спереди" },
            { src: back, alt: "Костюм «" + costume.name + "», вид сзади" },
        ];
        // Если для конкретной модели нет заднего фото, оставляем только переднее.
        const backProbe = new Image();
        backProbe.onload = function () { showGalleryImage(0); };
        backProbe.onerror = function () {
            gallery = gallery.slice(0, 1);
            showGalleryImage(0);
        };
        backProbe.src = back;
        showGalleryImage(0);

        photoPrev.addEventListener("click", function () {
            showGalleryImage(galleryIndex - 1);
        });
        photoNext.addEventListener("click", function () {
            showGalleryImage(galleryIndex + 1);
        });
    }

    // ---------- Размеры ----------

    function renderSizes() {
        sizePicker.innerHTML = "";

        if (costumeSizes.length === 0) {
            sizeHint.hidden = false;
            sizeHint.textContent = "Размеры уточняйте у менеджера";
            addButton.disabled = true;
            return;
        }

        costumeSizes.forEach(function (size) {
            const label = document.createElement("label");
            label.className = "chip";

            const input = document.createElement("input");
            input.type = "radio";
            input.name = "product-size";
            input.className = "chip__input";
            input.value = size.id;

            const text = document.createElement("span");
            text.className = "chip__text";
            text.textContent = size.label + " · " +
                rangeText(size.height_min, size.height_max, "см") +
                " · осталось " + size.stock;

            input.addEventListener("change", function () {
                selectedSizeId = size.id;
                sizeHint.hidden = true;
            });

            label.append(input, text);
            sizePicker.append(label);
        });
    }

    function loadSizes() {
        costumeSizes = (costume.sizes || []).filter(function (size) {
            return Number(size.stock) > 0;
        });
        renderSizes();
        return Promise.resolve();
    }

    // ---------- Корзина ----------

    addButton.addEventListener("click", async function () {
        if (requireLogin()) return;
        if (!selectedSizeId) {
            sizeHint.hidden = false;
            return;
        }
        try {
            const response = await fetch(API + "/cart", {
                method: "POST",
                headers: authHeaders({ "Content-Type": "application/json" }),
                body: JSON.stringify({
                    costume_id: costumeId,
                    size_id: selectedSizeId,
                    quantity: 1,
                }),
            });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (response.ok) {
                addButton.textContent = "Добавлено ✓";
                setTimeout(function () {
                    addButton.textContent = "В корзину";
                }, 1500);
            } else {
                const errorData = await response.json().catch(function () { return {}; });
                sizeHint.hidden = false;
                sizeHint.textContent = errorData.detail || "Не удалось добавить костюм. Попробуйте ещё раз.";
            }
        } catch (error) {
            console.error(error);
            sizeHint.hidden = false;
            sizeHint.textContent = "Сервер недоступен. Проверьте подключение и повторите попытку.";
        }
    });

    // ---------- Избранное ----------

    function setFavorite(active) {
        favoriteButton.classList.toggle("is-active", active);
        favoriteButton.textContent = active ? "♥ В избранном" : "♡ В избранное";
    }

    favoriteButton.addEventListener("click", async function () {
        if (requireLogin()) return;
        const isActive = favoriteButton.classList.contains("is-active");
        try {
            const response = isActive
                ? await fetch(API + "/favorites/" + costumeId, {
                      method: "DELETE",
                      headers: authHeaders(),
                  })
                : await fetch(API + "/favorites", {
                      method: "POST",
                      headers: authHeaders({ "Content-Type": "application/json" }),
                      body: JSON.stringify({ costume_id: costumeId }),
                  });
            if (response.status === 401) {
                localStorage.removeItem("token");
                window.location.href = "auth.html";
                return;
            }
            if (response.ok || response.status === 409) {
                setFavorite(!isActive);
            }
        } catch (error) {
            console.error(error);
        }
    });

    function loadFavoriteState() {
        if (!token) return;
        fetch(API + "/favorites", { headers: authHeaders() })
            .then(function (response) {
                return response.ok ? response.json() : [];
            })
            .then(function (favorites) {
                if (favorites.some(function (f) { return f.id === costumeId; })) {
                    setFavorite(true);
                }
            })
            .catch(function (error) { console.error(error); });
    }

    // ---------- Отрисовка ----------

    function render() {
        document.title = costume.name + " — Фьюстик";
        crumbElement.textContent = costume.name;
        titleElement.textContent = costume.name;
        programElement.textContent =
            costume.type === "Зимняя сказка" ? costume.type : costume.type + " программа";
        priceElement.textContent = formatPrice(costume.price);
        setupGallery();
        descriptionElement.textContent = costume.description || "";

        // Характеристики из того, что есть в записи костюма
        specsBody.innerHTML = "";
        const specRows = [
            ["Коллекция", costume.collection || "Авторская коллекция"],
            ["Направление программы", costume.type],
            ["Материал", costume.fabric || "Эластичный сценический материал"],
            ["Декор", costume.decor || "Декоративная отделка"],
            ["Силуэт", costume.silhouette || "Приталенный сценический силуэт"],
            ["Цветовая гамма", costume.color || "Авторская цветовая гамма"],
            ["Уход", costume.care || "Бережная ручная стирка"],
            ["Цена", formatPrice(costume.price)],
            ["Размеров в наличии", String(costumeSizes.length)],
        ];
        // Если в таблице costumes есть другие поля (ткань, декор) —
        // добавьте их сюда по образцу: ["Ткань", costume.fabric]
        specRows.forEach(function (row) {
            const tr = document.createElement("tr");
            const th = document.createElement("th");
            th.textContent = row[0];
            const td = document.createElement("td");
            td.textContent = row[1];
            tr.append(th, td);
            specsBody.append(tr);
        });

        // Таблица размеров — только размеры этого костюма
        sizeChartBody.innerHTML = "";
        costumeSizes.forEach(function (size) {
            const tr = document.createElement("tr");
            tr.dataset.sizeId = size.id;
            const cells = [
                size.label,
                rangeText(size.height_min, size.height_max),
                rangeText(size.chest_min, size.chest_max),
                rangeText(size.waist_min, size.waist_max),
                rangeText(size.hips_min, size.hips_max),
                size.stock + " шт.",
            ];
            cells.forEach(function (value) {
                const td = document.createElement("td");
                td.textContent = value;
                tr.append(td);
            });
            sizeChartBody.append(tr);
        });

        loadCurrency();
    }

    function showError(message) {
        titleElement.textContent = message;
        descriptionElement.textContent = "";
        priceElement.textContent = "";
        programElement.textContent = "";
        addButton.disabled = true;
        favoriteButton.disabled = true;
        sizeHint.hidden = false;
        sizeHint.innerHTML = 'Вернитесь в каталог и выберите костюм: ' +
            '<a href="catalog.html">каталог</a>';
    }

    // ---------- Подбор размера по меркам ----------

    const fitForm = document.getElementById("fit-form");
    const fitResult = document.getElementById("fit-result");

    // Одна мерка: попала в диапазон или насколько промахнулась
    function measureMatch(min, max, value) {
        if (min === null || min === undefined || value === null) return null;
        if (value >= min && value <= max) return 0;
        return Math.min(Math.abs(value - min), Math.abs(value - max));
    }

    function findSize(values) {
        let best = null;
        let bestMatched = -1;
        let bestDeviation = Infinity;

        costumeSizes.forEach(function (size) {
            const deviations = [
                measureMatch(size.height_min, size.height_max, values.height),
                measureMatch(size.chest_min, size.chest_max, values.chest),
                measureMatch(size.waist_min, size.waist_max, values.waist),
                measureMatch(size.hips_min, size.hips_max, values.hips),
            ];
            let matched = 0;
            let deviation = 0;
            let used = 0;
            deviations.forEach(function (d) {
                if (d === null) return;   // поле не заполнено — не учитываем
                used += 1;
                if (d === 0) {
                    matched += 1;
                } else {
                    deviation += d;
                }
            });
            if (used === 0) return;

            // Больше попаданий — лучше; при равенстве меньше суммарный промах
            if (matched > bestMatched ||
                (matched === bestMatched && deviation < bestDeviation)) {
                best = size;
                bestMatched = matched;
                bestDeviation = deviation;
            }
        });

        return best;
    }

    fitForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const limits = {
            height: [100, 200],
            chest: [40, 160],
            waist: [40, 140],
            hips: [40, 180]
        };
        const values = {};
        let valid = true;
        ["height", "chest", "waist", "hips"].forEach(function (name) {
            const input = fitForm.querySelector('input[name="' + name + '"]');
            const error = fitForm.querySelector('[data-fit-error="' + name + '"]');
            const raw = input.value.trim();
            values[name] = raw === "" ? null : Number(raw);
            error.textContent = "";
            if (raw !== "" && (!Number.isFinite(values[name]) ||
                values[name] < limits[name][0] || values[name] > limits[name][1])) {
                error.textContent = "Допустимое значение: " + limits[name][0] + "–" + limits[name][1] + " см.";
                valid = false;
            }
        });

        if (!valid) {
            fitResult.hidden = true;
            return;
        }
        const hasAny = Object.values(values).some(function (value) {
            return value !== null && value > 0;
        });
        if (!hasAny) {
            fitResult.hidden = false;
            fitResult.classList.add("fit__result--warn");
            fitResult.textContent = "Введите хотя бы одну мерку.";
            return;
        }

        const best = findSize(values);
        if (!best) {
            fitResult.hidden = false;
            fitResult.classList.add("fit__result--warn");
            fitResult.textContent = "Для этой комбинации мерок нет подходящего доступного размера.";
            return;
        }

        sizeChartBody.querySelectorAll("tr").forEach(function (row) {
            row.classList.toggle("is-match", Number(row.dataset.sizeId) === best.id);
        });
        const radio = sizePicker.querySelector('input[value="' + best.id + '"]');
        if (radio) {
            radio.checked = true;
            selectedSizeId = best.id;
            sizeHint.hidden = true;
        }
        fitResult.hidden = false;
        fitResult.classList.remove("fit__result--warn");
        fitResult.textContent = "Ваш размер — " + best.label +
            ". Он выбран над кнопками, проверьте и добавляйте в корзину.";
    });

    // ---------- Загрузка ----------

    async function loadCostume() {
        if (!costumeId) {
            showError("Костюм не выбран");
            return;
        }
        try {
            const response = await fetch(API + "/costumes/" + costumeId);
            if (response.status === 404) {
                showError("Костюм не найден");
                return;
            }
            if (!response.ok) throw new Error("Статус " + response.status);
            costume = await response.json();
            await loadSizes();
            render();
            loadFavoriteState();
        } catch (error) {
            console.error(error);
            showError("Не удалось загрузить костюм");
        }
    }

    loadCostume();
})();
