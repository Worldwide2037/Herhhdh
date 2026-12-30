
const ADMIN_ID = 557163267;
const BALE_API = "https://tapi.bale.ai/bot";

const LINK_NAMES = {
  support: "پشتیبانی",
  channel: "کانال",
  group: "گروه گفتگو"
};

const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: "📞 پشتیبانی" }]
  ],
  resize_keyboard: true
};

const ADMIN_KEYBOARD = {
  keyboard: [
    [{ text: "📞 پشتیبانی" }],
    [{ text: "⚙️ پنل مدیریتی" }]
  ],
  resize_keyboard: true
};

// ساخت خودکار جداول دیتابیس
async function initDB(env) {
  const queries = [
    `CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY,
      first_seen INTEGER NOT NULL,
      last_seen INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS support_links (
      link_key TEXT PRIMARY KEY,
      url TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS pending_admin (
      user_id INTEGER PRIMARY KEY,
      link_key TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_users_last_seen
      ON users(last_seen)`,
    `CREATE INDEX IF NOT EXISTS idx_users_first_seen
      ON users(first_seen)`
  ];

  for (const query of queries) {
    await env.DB.prepare(query).run();
  }
}

// ارتباط با API بله
async function bale(env, method, data = {}) {
  const response = await fetch(
    `${BALE_API}${env.API_TOKEN}/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    }
  );

  const result = await response.json();

  if (!response.ok || result.ok === false) {
    throw new Error(
      result.description || `Bale API error: ${method}`
    );
  }

  return result.result;
}

// ارسال پیام
async function sendMessage(
  env,
  chatId,
  text,
  replyMarkup = undefined,
  replyToMessageId = undefined
) {
  const data = {
    chat_id: chatId,
    text
  };

  if (replyMarkup) {
    data.reply_markup = replyMarkup;
  }

  if (replyToMessageId) {
    data.reply_to_message_id = replyToMessageId;
  }

  return bale(env, "sendMessage", data);
}

// پاسخ به دکمه شیشه‌ای
async function answerCallback(env, callbackId, text = "") {
  return bale(env, "answerCallbackQuery", {
    callback_query_id: callbackId,
    text
  });
}

function isAdmin(userId) {
  return String(userId) === String(ADMIN_ID);
}

// فونت تزئینی
function fancyText(text) {
  const normal =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

  const fancy =
    "𝗔𝗕𝗖𝗗𝗘𝗙𝗚𝗛𝗜𝗝𝗞𝗟𝗠𝗡𝗢𝗣𝗤𝗥𝗦𝗧𝗨𝗩𝗪𝗫𝗬𝗭" +
    "𝗮𝗯𝗰𝗱𝗲𝗳𝗴𝗵𝗶𝗷𝗸𝗹𝗺𝗻𝗼𝗽𝗾𝗿𝘀𝘁𝘂𝘃𝘄𝘅𝘆𝘇" +
    "𝟬𝟭𝟮𝟯𝟰𝟱𝟲𝟳𝟴𝟵";

  const map = {};

  for (let i = 0; i < normal.length; i++) {
    map[normal[i]] = fancy[i];
  }

  return [...String(text)]
    .map(char => map[char] || char)
    .join("");
}

// ثبت کاربر
async function registerUser(env, userId) {
  const now = Date.now();

  await env.DB.prepare(`
    INSERT INTO users (user_id, first_seen, last_seen)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id)
    DO UPDATE SET last_seen = excluded.last_seen
  `).bind(userId, now, now).run();
}

// شروع روز در منطقه زمانی تهران
function tehranMidnight() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "numeric",
    day: "numeric"
  }).formatToParts(new Date());

  const values = {};

  for (const part of parts) {
    values[part.type] = Number(part.value);
  }

  return Date.UTC(
    values.year,
    values.month - 1,
    values.day
  ) - 3.5 * 60 * 60 * 1000;
}

// آمار ربات
async function getStats(env) {
  const now = Date.now();
  const today = tehranMidnight();

  const total = await env.DB.prepare(`
    SELECT COUNT(*) AS count FROM users
  `).first();

  const active = await env.DB.prepare(`
    SELECT COUNT(*) AS count
    FROM users
    WHERE last_seen >= ?
  `).bind(now - 86400000).first();

  const todayUsers = await env.DB.prepare(`
    SELECT COUNT(*) AS count
    FROM users
    WHERE first_seen >= ?
  `).bind(today).first();

  return {
    total: total?.count ?? 0,
    active: active?.count ?? 0,
    today: todayUsers?.count ?? 0
  };
}

// ذخیره لینک
async function saveSupportLink(env, key, url) {
  await env.DB.prepare(`
    INSERT INTO support_links (link_key, url)
    VALUES (?, ?)
    ON CONFLICT(link_key)
    DO UPDATE SET url = excluded.url
  `).bind(key, url).run();
}

// دریافت لینک‌ها
async function getSupportLinks(env) {
  const result = await env.DB.prepare(`
    SELECT link_key, url FROM support_links
  `).all();

  const links = {};

  for (const item of result.results || []) {
    links[item.link_key] = item.url;
  }

  return links;
}

// وضعیت انتظار مدیر
async function setPending(env, userId, key) {
  await env.DB.prepare(`
    INSERT INTO pending_admin (user_id, link_key, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id)
    DO UPDATE SET
      link_key = excluded.link_key,
      updated_at = excluded.updated_at
  `).bind(userId, key, Date.now()).run();
}

async function getPending(env, userId) {
  return env.DB.prepare(`
    SELECT link_key
    FROM pending_admin
    WHERE user_id = ?
  `).bind(userId).first();
}

async function clearPending(env, userId) {
  await env.DB.prepare(`
    DELETE FROM pending_admin WHERE user_id = ?
  `).bind(userId).run();
}

// اعتبارسنجی لینک
function validHttpUrl(value) {
  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" ||
      url.protocol === "http:"
    );
  } catch {
    return false;
  }
}

// منوی پشتیبانی
async function showSupport(env, chatId) {
  const links = await getSupportLinks(env);
  const buttons = [];

  for (const key of ["support", "channel", "group"]) {
    if (links[key]) {
      buttons.push([{
        text: `🔗 ${LINK_NAMES[key]}`,
        url: links[key]
      }]);
    }
  }

  if (buttons.length === 0) {
    await sendMessage(
      env,
      chatId,
      "در حال حاضر لینکی برای پشتیبانی تنظیم نشده است."
    );
    return;
  }

  await sendMessage(
    env,
    chatId,
    fancyText("亗 NEXORA 亗") +
      "\n\nبرای ارتباط، یکی از گزینه‌های زیر را انتخاب کنید:",
    {
      inline_keyboard: buttons
    }
  );
}

// پنل مدیریت
async function showAdminPanel(env, chatId) {
  await sendMessage(
    env,
    chatId,
    "⚙️ پنل مدیریتی NEXORA",
    {
      inline_keyboard: [
        [{
          text: "📊 آمار ربات",
          callback_data: "admin_stats"
        }],
        [{
          text: "🔗 تنظیم لینک‌ها",
          callback_data: "admin_links"
        }]
      ]
    }
  );
}

// تنظیم لینک‌ها
async function showLinkSettings(env, chatId) {
  await sendMessage(
    env,
    chatId,
    "کدام لینک را می‌خواهید تنظیم کنید؟",
    {
      inline_keyboard: [
        [{
          text: "📞 تنظیم پشتیبانی",
          callback_data: "set_support"
        }],
        [{
          text: "📢 تنظیم کانال",
          callback_data: "set_channel"
        }],
        [{
          text: "👥 تنظیم گروه",
          callback_data: "set_group"
        }],
        [{
          text: "🔙 بازگشت",
          callback_data: "admin_back"
        }]
      ]
    }
  );
}

// نمایش آمار
async function showStats(env, chatId) {
  const stats = await getStats(env);

  await sendMessage(
    env,
    chatId,
    "📊 آمار NEXORA\n\n" +
    `👥 کل کاربران: ${stats.total}\n` +
    `🟢 کاربران فعال در ۲۴ ساعت: ${stats.active}\n` +
    `🆕 کاربران جدید امروز: ${stats.today}`
  );
}

// پروفایل
async function sendProfileCard(env, chatId, user) {
  const userId = user.id;

  const record = await env.DB.prepare(`
    SELECT first_seen
    FROM users
    WHERE user_id = ?
  `).bind(userId).first();

  const joinDate = record?.first_seen
    ? new Date(record.first_seen).toLocaleDateString(
        "fa-IR",
        { timeZone: "Asia/Tehran" }
      )
    : "نامشخص";

  const name = user.first_name || "کاربر";

  await sendMessage(
    env,
    chatId,
    "👤 پروفایل کاربر\n\n" +
    `نام: ${name}\n` +
    `شناسه: ${userId}\n` +
    `تاریخ عضویت در ربات: ${joinDate}`
  );
}

// مدیریت پیام‌ها
async function handleMessage(env, message) {
  if (!message?.chat || !message?.from) return;

  const chatId = message.chat.id;
  const user = message.from;
  const userId = user.id;
  const text = (message.text || "").trim();

  const isPrivate = message.chat.type === "private";

  if (isPrivate) {
    await registerUser(env, userId);
  }

  // پروفایل در گروه
  if (!isPrivate && text.startsWith("پروفایل")) {
    const target = message.reply_to_message?.from || user;
    await sendProfileCard(env, chatId, target);
    return;
  }

  if (!isPrivate) return;

  // دریافت لینک توسط مدیر
  if (isAdmin(userId)) {
    const pending = await getPending(env, userId);

    if (pending) {
      if (text === "/cancel") {
        await clearPending(env, userId);

        await sendMessage(
          env,
          chatId,
          "عملیات لغو شد.",
          ADMIN_KEYBOARD
        );
        return;
      }

      if (!validHttpUrl(text)) {
        await sendMessage(
          env,
          chatId,
          "لطفاً یک لینک معتبر با http یا https ارسال کنید."
        );
        return;
      }

      await saveSupportLink(env, pending.link_key, text);
      await clearPending(env, userId);

      await sendMessage(
        env,
        chatId,
        `✅ لینک ${LINK_NAMES[pending.link_key]} ذخیره شد.`,
        ADMIN_KEYBOARD
      );
      return;
    }
  }

  // شروع ربات
  if (text === "/start") {
    await sendMessage(
      env,
      chatId,
      "亗 NEXORA 亗\n\n" +
      "به بازوی رسمی NEXORA خوش آمدید.\n\n" +
      "برای دسترسی به راه‌های ارتباطی، دکمه پشتیبانی را انتخاب کنید.",
      isAdmin(userId) ? ADMIN_KEYBOARD : MAIN_KEYBOARD
    );
    return;
  }

  if (text === "📞 پشتیبانی") {
    await showSupport(env, chatId);
    return;
  }

  if (text === "⚙️ پنل مدیریتی" && isAdmin(userId)) {
    await showAdminPanel(env, chatId);
    return;
  }
}

// مدیریت دکمه‌های شیشه‌ای
async function handleCallback(env, query) {
  if (!query?.from) return;

  const userId = query.from.id;
  const chatId = query.message?.chat?.id;
  const data = query.data || "";

  if (!chatId) return;

  if (!isAdmin(userId)) {
    await answerCallback(
      env,
      query.id,
      "این بخش مخصوص مدیر ربات است."
    );
    return;
  }

  await answerCallback(env, query.id);

  if (data === "admin_stats") {
    await showStats(env, chatId);
    return;
  }

  if (data === "admin_links") {
    await showLinkSettings(env, chatId);
    return;
  }

  if (data === "admin_back") {
    await showAdminPanel(env, chatId);
    return;
  }

  const selected = {
    set_support: "support",
    set_channel: "channel",
    set_group: "group"
  };

  const key = selected[data];

  if (key) {
    await setPending(env, userId, key);

    await sendMessage(
      env,
      chatId,
      `لینک جدید ${LINK_NAMES[key]} را ارسال کنید.\n\nبرای لغو /cancel را بفرستید.`
    );
  }
}

// پردازش آپدیت
async function handleUpdate(env, update) {
  if (update.message) {
    await handleMessage(env, update.message);
  }

  if (update.callback_query) {
    await handleCallback(env, update.callback_query);
  }
}

// ورودی Cloudflare Worker
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("NEXORA is running.");
    }

    if (
      request.method !== "POST" ||
      url.pathname !== "/webhook"
    ) {
      return new Response("Not Found", {
        status: 404
      });
    }

    if (!env.API_TOKEN || !env.DB) {
      return new Response("Configuration Error", {
        status: 500
      });
    }

    if (
      env.WEBHOOK_SECRET &&
      request.headers.get("x-webhook-secret") !==
        env.WEBHOOK_SECRET
    ) {
      return new Response("Unauthorized", {
        status: 401
      });
    }

    let update;

    try {
      update = await request.json();
    } catch {
      return new Response("Invalid JSON", {
        status: 400
      });
    }

    try {
      await initDB(env);
      await handleUpdate(env, update);
    } catch (error) {
      console.error("NEXORA Error:", error);

      return new Response("Internal Error", {
        status: 500
      });
    }

    return new Response("OK");
  }
};
