// src/classes/BotClient.js

const { Client, GatewayIntentBits, Partials, Collection } = require("discord.js");
const fs = require('fs');
const path = require("path");
const { REST, Routes } = require('discord.js');

const LogManager = require("./LogManager");
const Utils = require("./Utils");
const FileUploader = require("./FileUploader");
const { prefixCommands, aliases } = require("../commands/prefix");
const { TaskScheduler } = require('../services/TaskScheduler');

class BotClient extends Client {
  constructor(token, options = {}) {
    super({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates,
      ],
      partials: [Partials.Channel, Partials.GuildMember, Partials.Message, Partials.User, Partials.Reaction],
    });
    this.TOKEN = token;

    this.logManager = new LogManager();
    this.fileUploader = new FileUploader();
    this.prefixCommands = prefixCommands || {};
    this.aliases = aliases || {};
    this.commands = new Collection();
    this.taskScheduler = new TaskScheduler(this);

    this.on("ready", () => {
      console.log(`Bot conectado como ${this.user?.tag}`);
    });

    this.on("messageCreate", (message) => this._handleMessage(message));
  }

  async _loadEvents() {
    const eventsPath = path.join(__dirname, '..', 'events');
    if (!fs.existsSync(eventsPath)) return;
    const eventFiles = fs.readdirSync(eventsPath).filter(f => f.endsWith('.js'));
    for (const file of eventFiles) {
      const event = require(path.join(eventsPath, file));
      if (!event || !event.name) continue;
      if (event.once) this.once(event.name, (...args) => event.execute(...args, this));
      else this.on(event.name, (...args) => event.execute(...args, this));
    }
  }

  async _loadSlashCommands() {
    const base = path.join(__dirname, '..', 'commands');
    const folders = ['admin', 'public'];
    const commandsArray = [];

    for (const folder of folders) {
      const folderPath = path.join(base, folder);
      if (!fs.existsSync(folderPath)) continue;
      const files = fs.readdirSync(folderPath).filter(f => f.endsWith('.js'));
      for (const file of files) {
        const cmd = require(path.join(folderPath, file));
        if (cmd && cmd.data) {
          this.commands.set(cmd.data.name, cmd);
          commandsArray.push(cmd.data.toJSON());
        }
      }
    }

    return commandsArray;
  }

  getFirstCycle() {
    const contents = this.logManager?.CYCLE_CONTENTS || {};
    const keys = Object.keys(contents);
    if (keys.length === 0) return null;
    keys.sort((a, b) => {
      const [aM, aN] = a.split('.').map(Number);
      const [bM, bN] = b.split('.').map(Number);
      if (aM !== bM) return aM - bM;
      return aN - bN;
    });
    return keys[0];
  }

  findNextCycle(currentKey) {
    const contents = this.logManager?.CYCLE_CONTENTS || {};
    const keys = Object.keys(contents);
    if (keys.length === 0) return null;
    keys.sort((a, b) => {
      const [aM, aN] = a.split('.').map(Number);
      const [bM, bN] = b.split('.').map(Number);
      if (aM !== bM) return aM - bM;
      return aN - bN;
    });
    const idx = keys.indexOf(currentKey);
    if (idx === -1) return null;
    return keys[idx + 1] || null;
  }

  async registerSlashCommands(commandsArray) {
    const clientId = process.env.CLIENT_ID;
    if (!clientId) {
      console.log('[CMD] CLIENT_ID não definido — pulando registro de comandos slash.');
      return;
    }

    try {
      const rest = new REST({ version: '10' }).setToken(this.TOKEN);
      console.log('[CMD] Registrando comandos slash via REST...');
      await rest.put(Routes.applicationCommands(clientId), { body: commandsArray });
      console.log('[CMD] Comandos slash registrados com sucesso.');
    } catch (err) {
      console.error('[CMD] Falha ao registrar comandos slash:', err);
    }
  }

  async _handleMessage(message) {
    try {
      if (!message || !message.content) return;
      if (message.author?.bot) return;

      const prefix = "!";
      if (!message.content.startsWith(prefix)) return;

      const parts = message.content.slice(prefix.length).trim().split(/\s+/);
      if (parts.length === 0) return;

      const invoked = parts.shift().toLowerCase();
      const commandName = this.aliases[invoked] || invoked;
      const command = this.prefixCommands[commandName];
      if (!command) return;

      const args = parts;
      await command(message, args, this);
    } catch (err) {
      console.error("Erro ao processar mensagem de prefixo:", err);
      try { await message.reply("❌ Ocorreu um erro ao executar o comando."); } catch (e) {}
    }
  }

  async start() {
    if (!this.TOKEN) {
      throw new Error('Token não foi definido para o BotClient');
    }
    // Carrega arquivos de configuração/logs antes de iniciar (config_log, voice_time, cycles)
    try { this.logManager.loadFiles(); } catch (e) { console.error('[BotClient] Falha ao carregar logs:', e); }

    // Carrega eventos e comandos locais
    await this._loadEvents();
    const commandsArray = await this._loadSlashCommands();

    // Registra comandos via REST quando possível
    await this.registerSlashCommands(commandsArray);

    // Inicia o login do bot
    await this.login(this.TOKEN);
  }
}

module.exports = BotClient;