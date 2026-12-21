"""Фьюстик API — серверная часть магазина костюмов для фигурного катания.

FastAPI + SQLite. Все запросы к базе — параметризованные (плейсхолдеры ?).
Пароли хранятся в виде хеша bcrypt, доступ к личному контенту — по JWT.
"""

import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

import bcrypt
import jwt
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from starlette.responses import Response
from pydantic import BaseModel, Field


# ------------------------------------------------------------
# Пути
# ------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent          # папка backend/
PROJECT_ROOT = BASE_DIR.parent                      # корень проекта
DB_PATH = Path(os.getenv("DATABASE_PATH", str(BASE_DIR / "app.db")))

# ------------------------------------------------------------
# Настройки токена
# ------------------------------------------------------------

SECRET_KEY = os.getenv("JWT_SECRET", "dev-only-change-this-secret-before-deploying")
APP_ENV = os.getenv("APP_ENV", "development").lower()
if APP_ENV == "production" and (
    SECRET_KEY == "dev-only-change-this-secret-before-deploying" or len(SECRET_KEY) < 32
):
    raise RuntimeError("Для production задайте JWT_SECRET длиной не менее 32 символов")
ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 60 * 24  # токен действует сутки

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/token")

app = FastAPI(title="Фьюстик API", version="1.0.0")

# Миграции выполняются при старте; новый пустой каталог автоматически заполняется.
from database import init_db
init_db()
_bootstrap = sqlite3.connect(DB_PATH)
_bootstrap.execute("PRAGMA foreign_keys = ON")
_has_costumes = _bootstrap.execute("SELECT COUNT(*) FROM costumes").fetchone()[0]
_bootstrap.close()
if _has_costumes == 0:
    from seed import seed
    seed()

_bootstrap = sqlite3.connect(DB_PATH)
_demo_email = "demo@fustik.ru"
if _bootstrap.execute("SELECT id FROM users WHERE email = ?", (_demo_email,)).fetchone() is None:
    _demo_hash = bcrypt.hashpw(b"FustikDemo2026!", bcrypt.gensalt()).decode("utf-8")
    _bootstrap.execute(
        "INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)",
        (_demo_email, _demo_hash, "Демо-покупатель"),
    )
    _bootstrap.commit()
_bootstrap.close()


from fastapi.middleware.cors import CORSMiddleware

# Локальный запуск разрешает file:// и localhost. На опубликованном сайте
# страницы и API работают с одного origin, поэтому широкое CORS-разрешение не нужно.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["null"],  # локальный запуск HTML-файлов через file://
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


# ------------------------------------------------------------
# Подключение к базе
# ------------------------------------------------------------

def get_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    try:
        yield conn
    finally:
        conn.close()


# ------------------------------------------------------------
# Пароли и токены
# ------------------------------------------------------------

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def create_access_token(user_id: int) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=TOKEN_EXPIRE_MINUTES)
    payload = {"sub": str(user_id), "exp": expire}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user_id(token: str = Depends(oauth2_scheme),
                        db: sqlite3.Connection = Depends(get_db)) -> int:
    credentials_error = HTTPException(
        status_code=401,
        detail="Не авторизован",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub"))
    except (jwt.PyJWTError, TypeError, ValueError):
        raise credentials_error
    row = db.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
    if row is None:
        raise credentials_error
    return user_id


# ------------------------------------------------------------
# Схемы запросов (валидация входных данных)
# ------------------------------------------------------------

EMAIL_PATTERN = r"^[\w.+-]+@[\w-]+\.[\w.-]+$"


class RegisterIn(BaseModel):
    email: str = Field(min_length=5, max_length=100, pattern=EMAIL_PATTERN)
    name: str = Field(min_length=2, max_length=60)
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    email: str
    password: str


class MessageIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    email: str = Field(min_length=5, max_length=100, pattern=EMAIL_PATTERN)
    text: str = Field(min_length=10, max_length=2000)


class CartAddIn(BaseModel):
    costume_id: int = Field(gt=0)
    size_id: int = Field(gt=0)
    quantity: int = Field(default=1, ge=1, le=99)


class CartUpdateIn(BaseModel):
    quantity: int = Field(ge=1, le=99)


class FavoriteIn(BaseModel):
    costume_id: int = Field(gt=0)


class ProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    phone: str = Field(max_length=20)
    address: str = Field(max_length=300)


class OrderIn(BaseModel):
    comment: str = Field(default="", max_length=2000)


# ------------------------------------------------------------
# Регистрация и вход
# ------------------------------------------------------------

@app.post("/register", status_code=201)
def register(data: RegisterIn, db: sqlite3.Connection = Depends(get_db)):
    email = data.email.lower()
    existing = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Пользователь с таким email уже зарегистрирован")
    cur = db.execute(
        "INSERT INTO users (email, password_hash, name, created_at) VALUES (?, ?, ?, ?)",
        (email, hash_password(data.password), data.name, datetime.now(timezone.utc).isoformat()),
    )
    db.commit()
    return {"id": cur.lastrowid, "email": email, "name": data.name}


def _issue_token(db: sqlite3.Connection, email: str, password: str) -> dict:
    user = db.execute(
        "SELECT id, password_hash FROM users WHERE email = ?", (email.lower(),)
    ).fetchone()
    if user is None or not verify_password(password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    return {"access_token": create_access_token(user["id"]), "token_type": "bearer"}


@app.post("/login")
def login(data: LoginIn, db: sqlite3.Connection = Depends(get_db)):
    # Вход с сайта: сайт отправляет JSON
    return _issue_token(db, data.email, data.password)


@app.post("/token")
def token(form_data: OAuth2PasswordRequestForm = Depends(),
          db: sqlite3.Connection = Depends(get_db)):
    # Вход из Swagger: диалог авторизации отправляет форму,
    # в поле username приходит email пользователя
    return _issue_token(db, form_data.username, form_data.password)


# ------------------------------------------------------------
# Каталог
# ------------------------------------------------------------

@app.get("/costumes")
def get_costumes(type: Optional[str] = None, db: sqlite3.Connection = Depends(get_db)):
    if type:
        rows = db.execute(
            "SELECT id, name, slug, description, price, type, image_url, fabric, decor, silhouette, color, care, collection "
            "FROM costumes WHERE type = ? ORDER BY id",
            (type,),
        ).fetchall()
    else:
        rows = db.execute(
            "SELECT id, name, slug, description, price, type, image_url, fabric, decor, silhouette, color, care, collection "
            "FROM costumes ORDER BY id"
        ).fetchall()
    return [dict(r) for r in rows]


@app.get("/costumes/{costume_id}")
def get_costume(costume_id: int, db: sqlite3.Connection = Depends(get_db)):
    row = db.execute(
        "SELECT id, name, slug, description, price, type, image_url, fabric, decor, silhouette, color, care, collection, created_at "
        "FROM costumes WHERE id = ?",
        (costume_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Костюм не найден")
    costume = dict(row)
    sizes = db.execute(
        "SELECT id, label, chest_min, chest_max, waist_min, waist_max, "
        "hips_min, hips_max, height_min, height_max, stock "
        "FROM sizes WHERE costume_id = ? AND stock > 0 ORDER BY height_min",
        (costume_id,),
    ).fetchall()
    costume["sizes"] = [dict(s) for s in sizes]
    return costume


@app.get("/sizes")
def get_sizes(db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT id, costume_id, label, chest_min, chest_max, waist_min, waist_max, "
        "hips_min, hips_max, height_min, height_max, stock FROM sizes WHERE stock > 0 ORDER BY id"
    ).fetchall()
    return [dict(r) for r in rows]


# ------------------------------------------------------------
# Сообщения из формы обратной связи
# ------------------------------------------------------------

@app.post("/messages", status_code=201)
def create_message(data: MessageIn, db: sqlite3.Connection = Depends(get_db)):
    db.execute(
        "INSERT INTO messages (name, email, text, created_at) VALUES (?, ?, ?, ?)",
        (data.name, data.email.lower(), data.text, datetime.now(timezone.utc).isoformat()),
    )
    db.commit()
    return {"ok": True, "message": "Сообщение сохранено"}


# ------------------------------------------------------------
# Профиль
# ------------------------------------------------------------

@app.get("/me")
def get_me(user_id: int = Depends(get_current_user_id),
           db: sqlite3.Connection = Depends(get_db)):
    row = db.execute(
        "SELECT id, email, name, phone, address, created_at FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=401, detail="Не авторизован")
    return dict(row)


@app.patch("/me")
def update_me(data: ProfileIn, user_id: int = Depends(get_current_user_id),
              db: sqlite3.Connection = Depends(get_db)):
    db.execute(
        "UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?",
        (data.name, data.phone, data.address, user_id),
    )
    db.commit()
    row = db.execute(
        "SELECT id, email, name, phone, address, created_at FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    return dict(row)


# ------------------------------------------------------------
# Корзина
# ------------------------------------------------------------

@app.get("/cart")
def get_cart(user_id: int = Depends(get_current_user_id),
             db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT ci.id, ci.costume_id, ci.size_id, ci.quantity, ci.added_at, "
        "c.name, c.price, c.image_url, s.label, s.stock "
        "FROM cart_items ci "
        "JOIN costumes c ON c.id = ci.costume_id "
        "JOIN sizes s ON s.id = ci.size_id "
        "WHERE ci.user_id = ? ORDER BY ci.id",
        (user_id,),
    ).fetchall()
    return [dict(r) for r in rows]


@app.post("/cart", status_code=201)
def add_to_cart(data: CartAddIn, user_id: int = Depends(get_current_user_id),
                db: sqlite3.Connection = Depends(get_db)):
    costume = db.execute("SELECT id FROM costumes WHERE id = ?", (data.costume_id,)).fetchone()
    if costume is None:
        raise HTTPException(status_code=404, detail="Костюм не найден")
    size = db.execute(
        "SELECT id, stock FROM sizes WHERE id = ? AND costume_id = ?",
        (data.size_id, data.costume_id),
    ).fetchone()
    if size is None:
        raise HTTPException(status_code=422, detail="Выбранный размер не принадлежит этому костюму")
    if size["stock"] < data.quantity:
        raise HTTPException(status_code=409, detail=f"В наличии только {size['stock']} шт. выбранного размера")
    existing = db.execute(
        "SELECT id, quantity FROM cart_items WHERE user_id = ? AND costume_id = ? AND size_id = ?",
        (user_id, data.costume_id, data.size_id),
    ).fetchone()
    if existing is not None:
        new_qty = min(existing["quantity"] + data.quantity, 99)
        if new_qty > size["stock"]:
            raise HTTPException(status_code=409, detail=f"В наличии только {size['stock']} шт. выбранного размера")
        db.execute("UPDATE cart_items SET quantity = ? WHERE id = ?", (new_qty, existing["id"]))
        db.commit()
        return {"id": existing["id"], "quantity": new_qty, "merged": True}
    cur = db.execute(
        "INSERT INTO cart_items (user_id, costume_id, size_id, quantity, added_at) "
        "VALUES (?, ?, ?, ?, ?)",
        (user_id, data.costume_id, data.size_id, data.quantity, datetime.now(timezone.utc).isoformat()),
    )
    db.commit()
    return {"id": cur.lastrowid, "quantity": data.quantity, "merged": False}


@app.patch("/cart/{item_id}")
def update_cart_item(item_id: int, data: CartUpdateIn,
                     user_id: int = Depends(get_current_user_id),
                     db: sqlite3.Connection = Depends(get_db)):
    row = db.execute(
        "SELECT ci.id, s.stock FROM cart_items ci "
        "JOIN sizes s ON s.id = ci.size_id "
        "WHERE ci.id = ? AND ci.user_id = ?", (item_id, user_id)
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Позиция не найдена в корзине")
    if data.quantity > row["stock"]:
        raise HTTPException(status_code=409, detail=f"В наличии только {row['stock']} шт. выбранного размера")
    db.execute("UPDATE cart_items SET quantity = ? WHERE id = ?", (data.quantity, item_id))
    db.commit()
    return {"ok": True}


@app.delete("/cart/{item_id}")
def delete_cart_item(item_id: int, user_id: int = Depends(get_current_user_id),
                     db: sqlite3.Connection = Depends(get_db)):
    row = db.execute(
        "SELECT id FROM cart_items WHERE id = ? AND user_id = ?", (item_id, user_id)
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Позиция не найдена в корзине")
    db.execute("DELETE FROM cart_items WHERE id = ?", (item_id,))
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------
# Избранное
# ------------------------------------------------------------

@app.get("/favorites")
def get_favorites(user_id: int = Depends(get_current_user_id),
                  db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        "SELECT f.costume_id, c.name, c.type, c.price, c.image_url "
        "FROM favorites f JOIN costumes c ON c.id = f.costume_id "
        "WHERE f.user_id = ? ORDER BY f.id",
        (user_id,),
    ).fetchall()
    return [dict(r) for r in rows]


@app.post("/favorites", status_code=201)
def add_favorite(data: FavoriteIn, user_id: int = Depends(get_current_user_id),
                 db: sqlite3.Connection = Depends(get_db)):
    costume = db.execute("SELECT id FROM costumes WHERE id = ?", (data.costume_id,)).fetchone()
    if costume is None:
        raise HTTPException(status_code=404, detail="Костюм не найден")
    existing = db.execute(
        "SELECT id FROM favorites WHERE user_id = ? AND costume_id = ?",
        (user_id, data.costume_id),
    ).fetchone()
    if existing is not None:
        return {"ok": True, "already": True}
    db.execute(
        "INSERT INTO favorites (user_id, costume_id) VALUES (?, ?)",
        (user_id, data.costume_id),
    )
    db.commit()
    return {"ok": True, "already": False}


@app.delete("/favorites/{costume_id}")
def delete_favorite(costume_id: int, user_id: int = Depends(get_current_user_id),
                    db: sqlite3.Connection = Depends(get_db)):
    row = db.execute(
        "SELECT id FROM favorites WHERE user_id = ? AND costume_id = ?",
        (user_id, costume_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Костюма нет в избранном")
    db.execute("DELETE FROM favorites WHERE id = ?", (row["id"],))
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------
# Заказы
# ------------------------------------------------------------

@app.post("/orders", status_code=201)
def create_order(data: OrderIn, user_id: int = Depends(get_current_user_id),
                 db: sqlite3.Connection = Depends(get_db)):
    db.execute("BEGIN IMMEDIATE")
    user = db.execute(
        "SELECT name, email, phone, address FROM users WHERE id = ?", (user_id,)
    ).fetchone()

    if not user["phone"] or not user["address"]:
        raise HTTPException(
            status_code=400,
            detail="Заполните телефон и адрес доставки в профиле",
        )

    items = db.execute(
        "SELECT ci.costume_id, ci.size_id, ci.quantity, c.price, "
        "c.name AS costume_name, s.label AS size_label "
        "FROM cart_items ci "
        "JOIN costumes c ON c.id = ci.costume_id "
        "LEFT JOIN sizes s ON s.id = ci.size_id "
        "WHERE ci.user_id = ?",
        (user_id,),
    ).fetchall()

    if not items:
        raise HTTPException(status_code=400, detail="Корзина пуста")

    total = sum(row["price"] * row["quantity"] for row in items)

    try:
        # Все проверки и списание остатков выполняются в одной транзакции.
        cur = db.execute(
            "INSERT INTO orders (user_id, name, email, phone, address, comment, total, status) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, 'новый')",
            (user_id, user["name"], user["email"], user["phone"], user["address"],
             data.comment, total),
        )
        order_id = cur.lastrowid

        for row in items:
            stock_row = db.execute(
                "SELECT stock FROM sizes WHERE id = ?", (row["size_id"],)
            ).fetchone()
            if stock_row is None or stock_row["stock"] < row["quantity"]:
                raise HTTPException(
                    status_code=409,
                    detail=f"Недостаточно товара «{row['costume_name']}», размер {row['size_label']}. Обновите корзину."
                )
            db.execute(
                "INSERT INTO order_items (order_id, costume_id, size_id, quantity) "
                "VALUES (?, ?, ?, ?)",
                (order_id, row["costume_id"], row["size_id"], row["quantity"]),
            )
            db.execute(
                "UPDATE sizes SET stock = stock - ? WHERE id = ?",
                (row["quantity"], row["size_id"]),
            )

        db.execute("DELETE FROM cart_items WHERE user_id = ?", (user_id,))
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Не удалось оформить заказ")

    return {"id": order_id, "total": total}


@app.get("/orders")
def get_orders(user_id: int = Depends(get_current_user_id),
               db: sqlite3.Connection = Depends(get_db)):
    orders = db.execute(
        "SELECT id, name, phone, address, comment, total, status, created_at "
        "FROM orders WHERE user_id = ? ORDER BY id DESC",
        (user_id,),
    ).fetchall()

    result = []
    for order in orders:
        items = db.execute(
            "SELECT oi.quantity, c.name, c.image_url, s.label "
            "FROM order_items oi "
            "JOIN costumes c ON c.id = oi.costume_id "
            "LEFT JOIN sizes s ON s.id = oi.size_id "
            "WHERE oi.order_id = ?",
            (order["id"],),
        ).fetchall()
        result.append({
            "id": order["id"],
            "total": order["total"],
            "status": order["status"],
            "created_at": order["created_at"],
            "items": [dict(i) for i in items],
        })
    return result

@app.get("/health", include_in_schema=False)
def health_check():
    return {"status": "ok"}


class PublicStaticFiles(StaticFiles):
    """Не отдаёт внутренние файлы проекта через публичную статику."""

    async def get_response(self, path: str, scope):
        parts = Path(path).parts
        blocked = {"backend", "venv", ".venv", ".git", "__pycache__"}
        if any(part.startswith(".") or part in blocked for part in parts):
            return Response(status_code=404)
        return await super().get_response(path, scope)


# ------------------------------------------------------------
# Раздача статики (страницы, стили, скрипты, картинки)
# Монтируется в самом конце, чтобы не перехватывать API-маршруты.
# ------------------------------------------------------------

app.mount("/", PublicStaticFiles(directory=PROJECT_ROOT, html=True), name="static")
