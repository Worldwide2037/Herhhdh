
const BOT_TOKEN = '1756629138:daqCivVAkbylUYNLOEzBExWMXjXJAfMfiy8';

const ADMIN_ID = 557163267;
const BALE_API = "https://tapi.bale.ai/bot";

const WEBHOOK_URL =
  "https://herhhdh.hrjtghugjyggthjgnnkhhjhgjy.workers.dev/webhook";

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

function isAdmin(id) {
  return String(id) === String(ADMIN_ID);
}

// ارتباط با API بله
async function bale(env, method, data = {}) {
  if (!BOT_TOKEN || BOT_TOKEN.startsWith("توکن_")) {
    throw new Error("BOT_TOKEN تنظیم نشده است.");
  }

  const response = await fetch(
    `${BALE_API}${BOT_TOKEN}/${method}`,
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

// ثبت Webhook
async function registerWebhook(env) {
  return bale(env, "setWebhook", {
    url: WEBHOOK_URL
  });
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
async function answerCallback(env, id, text = "") {
  return bale(env, "answerCallbackQuery", {
    callback_query_id: id,
    text
  });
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

// تاریخ امروز تهران
function tehranDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

// ثبت کاربر در KV
async function registerUser(env, user) {
  const now = Date.now();
  const key = `user:${user.id}`;

  const old = await env.KV.get(key, "json");

  const record = {
    user_id: user.id,
    first_seen: old?.first_seen || now,
    last_seen: now,
    name: user.first_name || old?.name || "کاربر"
  };

  await env.KV.put(key, JSON.stringify(record));
}

// دریافت اطلاعات کاربر
async function getUser(env, userId) {
  return env.KV.get(`user:${userId}`, "json");
}

// ذخیره لینک
async function saveSupportLink(env, key, url) {
  await env.KV.put(`link:${key}`, url);
}

// دریافت لینک‌ها
async function getSupportLinks(env) {
  const links = {};

  for (const key of Object.keys(LINK_NAMES)) {
    links[key] = await env.KV.get(`link:${key}`);
  }

  return links;
}

// ذخیره وضعیت مدیر
async function setPending(env, userId, key) {
  await env.KV.put(
    `pending:${userId}`,
    JSON.stringify({
      link_key: key,
      updated_at: Date.now()
    })
  );
}

// دریافت وضعیت مدیر
async function getPending(env, userId) {
  return env.KV.get(`pending:${userId}`, "json");
}

// حذف وضعیت مدیر
async function clearPending(env, userId) {
  await env.KV.delete(`pending:${userId}`);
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

// آمار کاربران
async function getStats(env) {
  const now = Date.now();
  const today = tehranDate();
  const activeLimit = now - 86400000;

  let total = 0;
  let active = 0;
  let todayUsers = 0;
  let cursor;

  do {
    const page = await env.KV.list({
      prefix: "user:",
      cursor,
      limit: 1000
    });

    for (const item of page.keys) {
      const user = await env.KV.get(item.name, "json");

      if (!user) continue;

      total++;

      if (Number(user.last_seen) >= activeLimit) {
        active++;
      }

      if (
        new Date(Number(user.first_seen))
          .toLocaleDateString("en-CA", {
            timeZone: "Asia/Tehran"
          }) === today
      ) {
        todayUsers++;
      }
    }

    cursor = page.list_complete
      ? undefined
      : page.cursor;

  } while (cursor);

  return {
    total,
    active,
    today: todayUsers
  };
}

// نمایش منوی پشتیبانی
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

  if (!buttons.length) {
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

// نمایش پروفایل
async function sendProfileCard(env, chatId, user) {
  const record = await getUser(env, user.id);

  const joinDate = record?.first_seen
    ? new Date(Number(record.first_seen))
        .toLocaleDateString("fa-IR", {
          timeZone: "Asia/Tehran"
        })
    : "نامشخص";

  await sendMessage(
    env,
    chatId,
    "👤 پروفایل کاربر\n\n" +
    `نام: ${user.first_name || "کاربر"}\n` +
    `شناسه: ${user.id}\n` +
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

  const isPrivate =
    message.chat.type === "private";

  if (isPrivate) {
    await registerUser(env, user);
  }

  // پروفایل در گروه
  if (!isPrivate && text === "پروفایل") {
    const target =
      message.reply_to_message?.from || user;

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

      await saveSupportLink(
        env,
        pending.link_key,
        text
      );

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
      isAdmin(userId)
        ? ADMIN_KEYBOARD
        : MAIN_KEYBOARD
    );

    return;
  }

  // پشتیبانی
  if (text === "📞 پشتیبانی") {
    await showSupport(env, chatId);
    return;
  }

  // پنل مدیریت
  if (
    text === "⚙️ پنل مدیریتی" &&
    isAdmin(userId)
  ) {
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

  if (!chatId) {
    await answerCallback(env, query.id);
    return;
  }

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

    // صفحه تست Worker
    if (
      request.method === "GET" &&
      url.pathname === "/"
    ) {
      // با باز کردن آدرس اصلی، وب‌هوک بله ثبت و نتیجه اعلام می‌شود.
      try {
        if (!env.KV) {
          throw new Error("KV binding missing");
        }

        const result = await registerWebhook(env);

        return Response.json({
          success: true,
          message: "NEXORA webhook registered.",
          result
        });
      } catch (error) {
        console.error("Automatic webhook registration error:", error);

        return Response.json({
          success: false,
          error: error.message
        }, {
          status: 500
        });
      }
    }

    // ثبت Webhook
    if (
      request.method === "GET" &&
      url.pathname === "/set-webhook"
    ) {
      try {
        if (!env.KV) {
          throw new Error("KV binding missing");
        }

        const result = await registerWebhook(env);

        return Response.json({
          success: true,
          result
        });

      } catch (error) {
        console.error("Webhook registration error:", error);

        return Response.json({
          success: false,
          error: error.message
        }, {
          status: 500
        });
      }
    }

    // فقط مسیر Webhook درخواست POST می‌پذیرد
    if (
      request.method !== "POST" ||
      url.pathname !== "/webhook"
    ) {
      return new Response("Not Found", {
        status: 404
      });
    }

    if (!env.KV) {
      return new Response("KV binding missing", {
        status: 500
      });
    }

    if (
      !BOT_TOKEN ||
      BOT_TOKEN.startsWith("توکن_")
    ) {
      return new Response("Bot token is not configured.", {
        status: 500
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
