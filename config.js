// Один адрес API для локального запуска и размещённой версии.
window.API_BASE = window.location.protocol === "file:"
    ? "http://127.0.0.1:8000"
    : "";
