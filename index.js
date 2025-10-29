// src/index.js
require('dotenv').config(); 

const BotClient = require("./src/classes/BotClient");

// Lendo o token da variável de ambiente DISCORD_BOT_TOKEN
const TOKEN = process.env.DISCORD_BOT_TOKEN; 

if (!TOKEN) {
    console.error("ERRO: O token do bot não foi encontrado. Verifique se a variável DISCORD_BOT_TOKEN está configurada no arquivo .env.");
    process.exit(1);
}

const bot = new BotClient(TOKEN);
bot.start();