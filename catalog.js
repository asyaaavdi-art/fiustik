// Каталог: загрузка данных, фильтры, сортировка, поиск, избранное, корзина
(function () {
    const API = window.API_BASE;
    const token = localStorage.getItem("token");
    const grid = document.getElementById("cards");

    let allCostumes = [];    // все костюмы с сервера
    let sizesByCostume = {}; // id костюма -> [{ id, label }]
    let favoriteIds = [];    // id костюмов в избранном текущего пользователя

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

    // ---------- Утилиты ----------

    function authHeaders(extra) {
        const headers = { "Authorization": "Bearer " + token };
        if (extra) Object.assign(headers, extra);
        return headers;
    }

    function formatPrice(value) {
        return value.toLocaleString("ru-RU") + " ₽";
    }

    function programLabel(type) {
        return type === "Зимняя сказка" ? type : type + " программа";
    }

    function setActive(button, active) {
        button.classList.toggle("is-active", active);
        button.textContent = active ? "♥" : "♡";
    }

    // ---------- Фильтры ----------

    // Сопоставление значения чекбокса и слова в поле type из базы.
    // Если у вас в базе другие названия — поправьте здесь.
    const PROGRAM_WORDS = ["лирическая", "драматическая", "эпическая", "латинская", "классическая", "современная", "восточная"];

    function getFilters() {
        const programs = Array.from(
            document.querySelectorAll('input[name="program[]"]:checked')
        ).map(function (input) { return input.value; });

        const sizes = Array.from(
            document.querySelectorAll('input[name="size[]"]:checked')
        ).map(function (input) { return input.value; });

        const minInput = document.querySelector('input[name="price_min"]');
        const maxInput = document.querySelector('input[name="price_max"]');
        const priceMin = minInput.value === "" ? null : Number(minInput.value);
        const priceMax = maxInput.value === "" ? null : Number(maxInput.value);

        const sortInput = document.querySelector('input[name="sort"]:checked');
        const sort = sortInput ? sortInput.value : "popular";

        const query = document.querySelector('input[name="q"]').value.trim().toLowerCase();

        return { programs, sizes, priceMin, priceMax, sort, query };
    }

    function matchesPrograms(costume, selected) {
        if (selected.length === 0) return true;
        const type = (costume.type || "").toLowerCase();
        return selected.some(function (value) {
            return type.includes(value);
        });
    }

    function matchesSizes(costume, selected) {
        if (selected.length === 0) return true;
        const labels = (sizesByCostume[costume.id] || []).map(function (size) {
            return String(size.label).toLowerCase();
        });
        return selected.some(function (size) {
            return labels.includes(size);
        });
    }

    function filteredCostumes() {
        const f = getFilters();

        const list = allCostumes.filter(function (costume) {
            if (!matchesPrograms(costume, f.programs)) return false;
            if (!matchesSizes(costume, f.sizes)) return false;

            if (f.priceMin !== null && costume.price < f.priceMin) return false;
            if (f.priceMax !== null && costume.price > f.priceMax) return false;

            if (f.query) {
                const name = (costume.name || "").toLowerCase();
                const type = (costume.type || "").toLowerCase();
                if (!name.includes(f.query) && !type.includes(f.query)) return false;
            }

            return true;
        });

        if (f.sort === "price-asc") {
            list.sort(function (a, b) { return a.price - b.price; });
        } else if (f.sort === "price-desc") {
            list.sort(function (a, b) { return b.price - a.price; });
        }

        return list;
    }

    // ---------- Пагинация и плавающие кнопки ----------

    const PAGE_SIZE = 24;
    let shownCount = PAGE_SIZE; // сколько карточек сейчас показано

    function initCatalogUI() {
        const cards = Array.from(grid.querySelectorAll(".card"));

        const moreBtn = document.getElementById("showMoreBtn");
        const fab = document.querySelector(".fab-container");
        const upBtn = document.getElementById("scrollTopBtn");

        // Пагинация: показать первые 24, дальше — по кнопке
        if (moreBtn && cards.length > 0) {
            cards.forEach(function (c, i) {
                c.style.display = i < shownCount ? "" : "none";
            });

            function updateMoreBtn() {
                const left = cards.length - shownCount;
                if (left <= 0) {
                    moreBtn.style.display = "none";
                } else {
                    moreBtn.style.display = "";
                    moreBtn.textContent = "Показать ещё " ;
                }
            }
            updateMoreBtn();

            moreBtn.onclick = function () {
                cards.slice(shownCount, shownCount + PAGE_SIZE).forEach(function (c) {
                    c.style.display = "";
                });
                shownCount += PAGE_SIZE;
                updateMoreBtn();
                cards[shownCount - PAGE_SIZE].scrollIntoView({ behavior: "smooth", block: "start" });
            };
        } else if (moreBtn) {
            moreBtn.style.display = "none";
        }

        // Плавающие кнопки: появляются после прокрутки
        if (fab) {
            window.addEventListener("scroll", function () {
                fab.classList.toggle("visible", window.scrollY > 400);
            }, { passive: true });
        }

        // Стрелка вверх — плавный подъём к началу каталога
        if (upBtn) {
            upBtn.onclick = function () {
                window.scrollTo({ top: 0, behavior: "smooth" });
            };
        }
    }

    // ---------- Отрисовка ----------

    function renderCard(item) {
        const article = document.createElement("article");
        article.className = "card";

        const link = document.createElement("a");
        link.className = "card__link";
        link.href = "item.html?id=" + item.id;

        const img = document.createElement("img");
        img.className = "card__image";
        img.loading = "lazy";
        img.src = item.image_url;
        img.alt = "Костюм «" + item.name + "» для фигурного катания";

        const title = document.createElement("h3");
        title.className = "card__title";
        title.textContent = item.name;

        const program = document.createElement("p");
        program.className = "card__program";
        program.textContent = programLabel(item.type);

        const price = document.createElement("p");
        price.className = "card__price";
        price.textContent = formatPrice(item.price);

        link.append(img, title, program, price);
        article.append(link);

        // Сердечко избранного
        const heart = document.createElement("button");
        heart.type = "button";
        heart.className = "card__favorite";
        heart.setAttribute("aria-label", "Добавить в избранное");
        heart.textContent = "♡";
        if (favoriteIds.includes(item.id)) {
            setActive(heart, true);
        }

        heart.addEventListener("click", async function () {
            if (!localStorage.getItem("token")) {
                window.location.href = "auth.html";
                return;
            }
            const isActive = heart.classList.contains("is-active");
            try {
                const response = isActive
                    ? await fetch(API + "/favorites/" + item.id, {
                          method: "DELETE",
                          headers: authHeaders(),
                      })
                    : await fetch(API + "/favorites", {
                          method: "POST",
                          headers: authHeaders({ "Content-Type": "application/json" }),
                          body: JSON.stringify({ costume_id: item.id }),
                      });
                if (response.status === 401) {
                    localStorage.removeItem("token");
                    window.location.href = "auth.html";
                    return;
                }
                if (response.ok || response.status === 409) {
                    setActive(heart, !isActive);
                    favoriteIds = isActive
                        ? favoriteIds.filter(function (id) { return id !== item.id; })
                        : favoriteIds.concat(item.id);
                }
            } catch (error) {
                console.error(error);
            }
        });

        article.append(heart);

        // ---------- Размеры: всплывающая панель поверх карточки ----------

        let selectedSizeId = null;

        const sizeRow = document.createElement("div");
        sizeRow.className = "card__sizes";

        const sizeTitle = document.createElement("p");
        sizeTitle.className = "card__sizes-title";
        sizeTitle.textContent = "Выберите размер";
        sizeRow.append(sizeTitle);

        const sizeList = sizesByCostume[item.id] || [];

        sizeList.forEach(function (size) {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "card__size";
            chip.textContent = size.label;
            chip.addEventListener("click", async function () {
                selectedSizeId = size.id;
                sizeRow.querySelectorAll(".card__size").forEach(function (other) {
                    other.classList.remove("is-selected");
                });
                chip.classList.add("is-selected");
                await addToCart();
            });
            sizeRow.append(chip);
        });

        // ---------- Кнопка «В корзину» ----------

        const add = document.createElement("button");
        add.type = "button";
        add.className = "card__add";
        add.textContent = "В корзину";

        function closeSizes() {
            article.classList.remove("card--sizes-open");
        }

        async function addToCart() {
            if (!selectedSizeId) return false;
            try {
                const response = await fetch(API + "/cart", {
                    method: "POST",
                    headers: authHeaders({ "Content-Type": "application/json" }),
                    body: JSON.stringify({
                        costume_id: item.id,
                        size_id: selectedSizeId,
                        quantity: 1,
                    }),
                });
                if (response.status === 401) {
                    localStorage.removeItem("token");
                    window.location.href = "auth.html";
                    return false;
                }
                if (response.ok) {
                    closeSizes();
                    add.textContent = "Добавлено";
                    setTimeout(function () {
                        add.textContent = "В корзину";
                    }, 1500);
                    return true;
                }
            } catch (error) {
                console.error(error);
            }
            return false;
        }

        add.addEventListener("click", async function () {
            if (!localStorage.getItem("token")) {
                window.location.href = "auth.html";
                return;
            }
            // Размер уже выбран — добавляем сразу
            if (selectedSizeId) {
                await addToCart();
                return;
            }
            // Размера нет — раскрываем панель с размерами
            if (sizeList.length === 0) return;
            article.classList.add("card--sizes-open");
        });

        if (sizeList.length === 0) {
            add.disabled = true;
            add.textContent = "Уточните размер у менеджера";
        }

        article.append(add, sizeRow);
        return article;
    }

    function render(list) {
        grid.innerHTML = "";
        shownCount = PAGE_SIZE; // при новой отрисовке снова начинаем с первой страницы

        if (list.length === 0) {
            const note = document.createElement("p");
            note.className = "cards__empty";
            note.textContent = "Под эти фильтры ничего не нашлось. Попробуйте ослабить условия.";
            grid.append(note);
        } else {
            list.forEach(function (item) {
                grid.append(renderCard(item));
            });
        }

        // Пагинация и плавающие кнопки — после каждой отрисовки каталога
        initCatalogUI();
    }

    function showError() {
        grid.innerHTML = "";
        const note = document.createElement("p");
        note.className = "cards__error";
        note.textContent = "Не удалось загрузить каталог. Проверьте подключение и что запущен сервер: uvicorn main:app --reload";
        grid.append(note);
    }

    // ---------- Загрузка данных ----------

    async function loadCostumes() {
        grid.innerHTML = '<p class="cards__loading">Загружаем каталог…</p>';
        try {
            const response = await fetch(API + "/costumes");
            if (!response.ok) throw new Error("Статус " + response.status);
            allCostumes = await response.json();

            // Размеры — для фильтра по размеру и панели в карточках
            try {
                const sizesResponse = await fetch(API + "/sizes");
                if (sizesResponse.ok) {
                    const sizes = await sizesResponse.json();
                    sizesByCostume = {};
                    sizes.forEach(function (row) {
                        const key = row.costume_id;
                        if (!sizesByCostume[key]) sizesByCostume[key] = [];
                        sizesByCostume[key].push({ id: row.id, label: row.label });
                    });
                }
            } catch (error) {
                console.error(error);
            }

            // Избранное — для подсветки сердечек
            if (token) {
                try {
                    const favResponse = await fetch(API + "/favorites", { headers: authHeaders() });
                    if (favResponse.ok) {
                        const favorites = await favResponse.json();
                        favoriteIds = favorites.map(function (f) { return f.id; });
                    }
                } catch (error) {
                    console.error(error);
                }
            }

            render(filteredCostumes());
        } catch (error) {
            console.error(error);
            showError();
        }
    }

    // ---------- События фильтров ----------

    function refresh() {
        render(filteredCostumes());
    }

    document.querySelectorAll('input[name="program[]"]').forEach(function (input) {
        input.addEventListener("change", refresh);
    });

    document.querySelectorAll('input[name="size[]"]').forEach(function (input) {
        input.addEventListener("change", refresh);
    });

    document.querySelectorAll('input[name="sort"]').forEach(function (input) {
        input.addEventListener("change", refresh);
    });

    const applyButton = document.getElementById("apply-filters");
    if (applyButton) {
        applyButton.addEventListener("click", refresh);
    }

    const searchInput = document.querySelector('input[name="q"]');
    if (searchInput) {
        searchInput.addEventListener("input", refresh);
    }

    loadCostumes();
})();
