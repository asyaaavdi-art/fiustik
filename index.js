// Главная: популярные костюмы из API
(function () {
    const API = window.API_BASE;
    const grid = document.getElementById("featured-cards");

    // ---------- Меню ----------

    const token = localStorage.getItem("token");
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

    function formatPrice(value) {
        return value.toLocaleString("ru-RU") + " ₽";
    }

    function programLabel(type) {
        return type === "Зимняя сказка" ? type : type + " программа";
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
        return article;
    }

    function render(list) {
        grid.innerHTML = "";
        list.forEach(function (item) {
            grid.append(renderCard(item));
        });
    }

    function showError() {
        grid.innerHTML = "";
        const note = document.createElement("p");
        note.className = "cards__error";
        note.textContent = "Не удалось загрузить костюмы. Запустите сервер: uvicorn main:app --reload";
        grid.append(note);
    }

    // ---------- Загрузка ----------

    async function loadCostumes() {
        grid.innerHTML = '<p class="cards__loading">Загружаем костюмы…</p>';
        try {
            const response = await fetch(API + "/costumes");
            if (!response.ok) throw new Error("Статус " + response.status);
            const costumes = await response.json();
            render(costumes.slice(0, 4));
        } catch (error) {
            console.error(error);
            showError();
        }
    }

    loadCostumes();
})();
