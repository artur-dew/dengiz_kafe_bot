const { Telegraf, Markup } = require('telegraf');
const express = require('express');

const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = process.env.ADMIN_ID;

if (!BOT_TOKEN) throw new Error('BOT_TOKEN topilmadi!');

const bot = new Telegraf(BOT_TOKEN);
const app = express();

app.get('/', (req, res) => res.send('Bot faol!'));
const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`Server ${PORT} portida ishga tushdi`));

let products = {
    'shrimp': { name: '🦐 Krevetkalar', price: 50000, unit: 'kg' },
    'fish': { name: '🐟 Baliq steyk', price: 80000, unit: 'dona' }
};

const userCarts = {};
const userState = {};
let tempProduct = {};

bot.start((ctx) => {
    userCarts[ctx.from.id] = [];
    ctx.reply('🌊 Dengiz kafesiga xush kelibsiz!', Markup.inlineKeyboard([
        [Markup.button.callback('🍤 Menyuni ko\'rish', 'show_menu')],
        [Markup.button.callback('🛒 Savatni ko\'rish', 'show_cart')]
    ]));
});

// Menyu dinamik bo'lishi uchun
bot.action('show_menu', async (ctx) => {
    let buttons = Object.keys(products).map(key => [
        Markup.button.callback(`${products[key].name} (${products[key].price}so'm/${products[key].unit})`, `select_${key}`)
    ]);
    buttons.push([Markup.button.callback('🔙 Orqaga', 'start')]);

    await ctx.editMessageText('🍽 Taomni tanlang:', Markup.inlineKeyboard(buttons));
});

bot.action(/select_(.+)/, async (ctx) => {
    const pId = ctx.match[1];
    userState[ctx.from.id] = { pId, step: 'quantity' };
    await ctx.editMessageText(`Necha ${products[pId].unit} kerak?`, Markup.inlineKeyboard([
        [Markup.button.callback('1', 'qty_1'), Markup.button.callback('2', 'qty_2')],
        [Markup.button.callback('3', 'qty_3'), Markup.button.callback('5', 'qty_5')],
        [Markup.button.callback('🔙 Orqaga', 'show_menu')]
    ]));
});

bot.action(/qty_(\d)/, async (ctx) => {
    const qty = parseInt(ctx.match[1]);
    const state = userState[ctx.from.id];
    if (!state) return ctx.answerCbQuery('Xatolik!');
    if (!userCarts[ctx.from.id]) userCarts[ctx.from.id] = [];
    userCarts[ctx.from.id].push({ ...products[state.pId], qty });
    userState[ctx.from.id] = null;
    await ctx.answerCbQuery('Qo\'shildi!');
    await ctx.editMessageText('Yana qo\'shasizmi?', Markup.inlineKeyboard([
        [Markup.button.callback('➕ Yana tanlash', 'show_menu')],
        [Markup.button.callback('🛒 Savatni ko\'rish', 'show_cart')]
    ]));
});

bot.action('show_cart', async (ctx) => {
    const cart = userCarts[ctx.from.id] || [];
    if (cart.length === 0) return ctx.answerCbQuery('Savat bo\'sh!');
    let text = '🛒 Sizning savatingiz:\n\n';
    let total = 0;
    cart.forEach((item, i) => { text += `${i + 1}. ${item.name}: ${item.qty} ${item.unit} = ${(item.price * item.qty).toLocaleString()} so\'m\n`; total += item.price * item.qty; });
    text += `\n💰 Jami: ${total.toLocaleString()} so\'m`;
    await ctx.editMessageText(text, Markup.inlineKeyboard([
        [Markup.button.callback('✅ Buyurtma berish', 'checkout')],
        [Markup.button.callback('🔙 Orqaga', 'start')]
    ]));
});

bot.action('checkout', async (ctx) => {
    userState[ctx.from.id] = { step: 'phone' };
    await ctx.editMessageText('📞 Telefon raqamingizni yozib yuboring (masalan: +998901234567):');
});

bot.command('addproduct', (ctx) => {
    if (ctx.from.id == ADMIN_ID) {
        ctx.reply('Mahsulot nomini yozing:');
        userState[ctx.from.id] = { step: 'add_name' };
    } else {
        ctx.reply('Bu buyruq faqat admin uchun!');
    }
});

// Yagona birlashtirilgan text hodisasi
bot.on('text', async (ctx) => {
    const userId = ctx.from.id;
    const state = userState[userId];

    if (state?.step === 'phone') {
        const phone = ctx.message.text.trim();
        const phoneRegex = /^(\+?998|8)\d{9}$/;
        if (!phoneRegex.test(phone.replace(/\s/g, ''))) return ctx.reply('❌ Noto\'g\'ri format!');
        userState[userId] = { step: 'location', phone: phone };
        await ctx.reply('📍 Manzilni yuboring:', Markup.keyboard([Markup.button.locationRequest('📍 Manzilni yuborish')]).oneTime().resize());
    }
    else if (state?.step === 'add_name') {
        tempProduct[userId] = { name: ctx.message.text };
        ctx.reply('Narxini yozing (faqat raqam):');
        userState[userId].step = 'add_price';
    }
    else if (state?.step === 'add_price') {
        const price = parseInt(ctx.message.text);
        if (isNaN(price)) return ctx.reply('Narxni raqam bilan yozing!');
        const id = 'prod_' + Date.now();
        products[id] = { name: tempProduct[userId].name, price: price, unit: 'dona' };
        ctx.reply(`✅ Muvaffaqiyatli qo'shildi!\nNomi: ${tempProduct[userId].name}`);
        userState[userId] = null;
    }
});

bot.on('location', async (ctx) => {
    if (userState[ctx.from.id]?.step === 'location') {
        const { phone } = userState[ctx.from.id];
        const { latitude, longitude } = ctx.message.location;
        const cart = userCarts[ctx.from.id];
        const total = cart.reduce((sum, i) => sum + (i.price * i.qty), 0);
        const adminMsg = `📦 **Yangi buyurtma!**\n\nMijoz: @${ctx.from.username || 'noma\'lum'}\n📞 Tel: ${phone}\n\n${cart.map(i => `${i.name} (${i.qty} ${i.unit})`).join('\n')}\n\n💰 Jami: ${total.toLocaleString()} so'm`;
        await bot.telegram.sendMessage(ADMIN_ID, adminMsg, { parse_mode: 'Markdown' });
        await bot.telegram.sendLocation(ADMIN_ID, latitude, longitude);
        await ctx.reply('✅ Buyurtma qabul qilindi!', Markup.removeKeyboard());
        userCarts[ctx.from.id] = [];
        userState[ctx.from.id] = null;
    }
});

bot.action('start', (ctx) => ctx.editMessageText('🌊 Xush kelibsiz!', Markup.inlineKeyboard([
    [Markup.button.callback('🍤 Menyuni ko\'rish', 'show_menu')],
    [Markup.button.callback('🛒 Savatni ko\'rish', 'show_cart')]
])));

bot.launch().then(() => console.log('Bot muvaffaqiyatli ishga tushdi!'));