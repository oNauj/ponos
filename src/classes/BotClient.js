// src/classes/BotClient.js

// 🚨 NOVO: Importações para o sistema de Comandos de Barra (/) e Agendamento
const { Client, GatewayIntentBits, Partials, Collection, MessageFlags, REST, Routes } = require("discord.js");
const fs = require("fs"); 
const path = require("path"); // 🚨 NOVO: Para lidar com caminhos de arquivos de forma robusta
const { TaskScheduler } = require('../services/TaskScheduler'); // 🚨 NOVO: O serviço de agendamento

// Manutenção das suas classes existentes
const LogManager = require("./LogManager");
const Utils = require("./Utils");
const FileUploader = require("./FileUploader");

class BotClient extends Client {
    constructor(token) {
        super({
            intents: [
                GatewayIntentBits.Guilds,           // Necessário para comandos de barra e agendamento
                GatewayIntentBits.GuildMessages,    
                GatewayIntentBits.MessageContent, 
                GatewayIntentBits.GuildVoiceStates,
            ],
            // Mantendo sua configuração de cache e partials
            makeCache: (manager) => {
                switch (manager.name) {
                    case 'MessageManager': 
                    case 'UserManager':    
                        return new Map(); 
                    default:
                        return new Collection();
                }
            },
            partials: [Partials.Channel, Partials.GuildMember, Partials.Message, Partials.User, Partials.Reaction],
        });
        
        this.TOKEN = token;
        this.logManager = new LogManager(); 
        this.fileUploader = new FileUploader();
        
        // 🚨 NOVO: Coleção para armazenar os Comandos de Barra (/)
        this.commands = new Collection();
        
        // 🚨 NOVO: Inicializa o agendador de tarefas
        this.taskScheduler = new TaskScheduler(this);
    }
    
    // ------------------------------------
    // --- Métodos de Inicialização (NOVO) ---
    // ------------------------------------

    /**
     * Carrega todos os arquivos de evento da pasta /src/events.
     * Necessário para carregar ready.js (que inicia o agendador) e interactionCreate.js.
     */
    loadEvents() {
        const eventsPath = path.join(__dirname, '..', 'events');
        // Verifica se a pasta events existe
        if (!fs.existsSync(eventsPath)) {
            console.error("❌ Pasta 'src/events' não encontrada. Crie-a!");
            return;
        }

        const eventFiles = fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'));

        for (const file of eventFiles) {
            const filePath = path.join(eventsPath, file);
            const event = require(filePath);
            
            if (event.once) {
                this.once(event.name, (...args) => event.execute(...args, this));
            } else {
                this.on(event.name, (...args) => event.execute(...args, this));
            }
            console.log(`[EVENTO] ${event.name} carregado.`);
        }
    }

    /**
     * Carrega todos os comandos de barra (/) da pasta /src/commands
     */
    loadCommands() {
        const commands = [];
        const foldersPath = path.join(__dirname, '..', 'commands');
         // Verifica se a pasta commands existe
        if (!fs.existsSync(foldersPath)) {
            console.error("❌ Pasta 'src/commands' não encontrada. Crie as subpastas 'admin' e 'public' dentro dela!");
            return;
        }

        const commandFolders = fs.readdirSync(foldersPath); 

        for (const folder of commandFolders) {
            const commandsPath = path.join(foldersPath, folder);
            // Ignora se não for uma pasta
            if (!fs.lstatSync(commandsPath).isDirectory()) continue;
            
            const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
            
            for (const file of commandFiles) {
                const filePath = path.join(commandsPath, file);
                const command = require(filePath);
                
                if ('data' in command && 'execute' in command) {
                    this.commands.set(command.data.name, command); 
                    commands.push(command.data.toJSON()); 
                    console.log(`[COMANDO] /${command.data.name} carregado.`);
                } else {
                    console.warn(`[AVISO] O comando em ${filePath} está faltando "data" ou "execute".`);
                }
            }
        }
        this.registerCommands(commands);
    }

    /**
     * Registra os comandos de barra (/) na API do Discord
     * @param {Array} commands - Um array com o JSON de todos os comandos
     */
    async registerCommands(commands) {
        const clientId = process.env.CLIENT_ID; // Pega o CLIENT_ID do .env (deve ser configurado)
        if (!clientId) {
            console.error("ERRO: CLIENT_ID não encontrado no .env. Necessário para registrar comandos.");
            return;
        }

        const rest = new REST({ version: '10' }).setToken(this.TOKEN);

        try {
            console.log(`Iniciando registro de ${commands.length} comandos (/).`);
            
            await rest.put(
                Routes.applicationCommands(clientId),
                { body: commands },
            );

            console.log(`Sucesso! ${commands.length} comandos (/) registrados.`);
        } catch (error) {
            console.error("Erro ao registrar comandos:", error);
        }
    }
    
    // ------------------------------------
    // --- Métodos Auxiliares (EXISTENTES) ---
    // ------------------------------------
    
    _sortCycleKeys(keys) {
        return keys.sort((a, b) => {
            const aKey = String(a);
            const bKey = String(b);
            const [aM, aN] = aKey.split('.').map(Number);
            const [bM, bN] = bKey.split('.').map(Number); 
            if (aM !== bM) return aM - bM;
            return aN - bN;
        });
    }

    findNextCycle(currentCycle) {
        const cycleKeys = this._sortCycleKeys(Object.keys(this.logManager.CYCLE_CONTENTS));

        const currentIndex = cycleKeys.indexOf(currentCycle);
        if (currentIndex === -1 || currentIndex === cycleKeys.length - 1) {
            return null;
        }
        return cycleKeys[currentIndex + 1];
    }

    getFirstCycle() {
        const cycleKeys = Object.keys(this.logManager.CYCLE_CONTENTS);
        if (cycleKeys.length === 0) return null;
        
        return this._sortCycleKeys(cycleKeys)[0];
    }
        
    // ------------------------------------
    // --- Gerenciamento de Eventos (MODIFICADO) ---
    // ------------------------------------

    async start() {
        // 🚨 MODIFICADO: Removemos a ligação direta de onReady/onMessageCreate e usamos loadEvents
        this.loadEvents();   // 🚨 NOVO: Carrega todos os eventos (incluindo 'ready' e 'interactionCreate')
        this.loadCommands(); // 🚨 NOVO: Carrega os comandos de barra (/)
        
        // Mantemos a ligação dos seus eventos de voz e mensagens de prefixo (!)
        this.on('voiceStateUpdate', this.onVoiceStateUpdate.bind(this));
        this.on("messageCreate", this.onMessageCreate.bind(this));
        
        try {
             await this.login(this.TOKEN);
        } catch (e) {
            console.error("❌ Falha ao logar o bot. Verifique o TOKEN.", e);
        }
    }

    /**
     * ⚠️ O método onReady original foi **removido/substituído** pela lógica no arquivo src/events/ready.js.
     * A lógica de inicialização de rastreamento de voz agora será executada no 'ready.js',
     * mas por enquanto, para compatibilidade, o mantemos com uma pequena alteração.
     * * Sugiro remover esta função e mover sua lógica para src/events/ready.js.
     * Se você a mantiver, ela será chamada junto com o evento no arquivo.
     */
    onReady() {
        console.log(`✅ Bot conectado como ${this.user.tag}`);
        this.logManager.loadFiles(); 
        
        // Inicialização de rastreamento de voz (mantido o seu código)
        this.guilds.cache.forEach(async guild => {
            try {
                await guild.members.fetch({ force: true, time: 60000 }); 
            } catch (e) {
                console.error(`Falha ao buscar membros para a guild ${guild.id}: ${e.message}`);
            }
            
            guild.members.cache.forEach(member => {
                if (!member || !member.user || member.user.bot) return; 
                
                const state = member.voice;
                
                if (state && state.channelId && !this.logManager.userVoiceStates.has(member.id)) {
                    this.logManager.userVoiceStates.set(member.id, {
                        voiceStart: Date.now(),
                        screenStart: state.streaming ? Date.now() : null 
                    });
                }
            });
        });
        
        // 🚨 CHAMADA AO AGENDADOR: Se você mantiver esta função, adicione a chamada aqui
        // Mas o mais limpo é que o src/events/ready.js faça isso.
        this.taskScheduler.start();
        console.log('[AGENDADOR] Agendador de tarefas diárias iniciado.');
    }
    
    // O resto da lógica de onVoiceStateUpdate e onMessageCreate permanece inalterada
    // ... [SEU CÓDIGO DE onVoiceStateUpdate] ...
    onVoiceStateUpdate(oldState, newState) {
        const userId = oldState.id;
        const isBot = newState.member?.user.bot || oldState.member?.user.bot;
        if (isBot) return;

        const logManager = this.logManager;

        if (oldState.channelId && !newState.channelId) { // Saiu de um canal
            if (logManager.userVoiceStates.has(userId)) {
                const state = logManager.userVoiceStates.get(userId);
                
                logManager.calculateTime(userId, state); 
                
                logManager.userVoiceStates.delete(userId); 
                logManager.saveVoiceTimeLog(); 
            }
        } else if (!oldState.channelId && newState.channelId) { // Entrou em um canal
            if (logManager.userVoiceStates.has(userId)) {
                 logManager.userVoiceStates.delete(userId); 
            }
            logManager.userVoiceStates.set(userId, {
                voiceStart: Date.now(),
                screenStart: newState.streaming ? Date.now() : null
            });
        } else if (oldState.channelId && newState.channelId) { // Mudança de estado (stream, mute, canal)
            if (!logManager.userVoiceStates.has(userId)) {
                 logManager.userVoiceStates.set(userId, { voiceStart: Date.now(), screenStart: newState.streaming ? Date.now() : null });
                 return;
            }
            
            const state = logManager.userVoiceStates.get(userId);
            let changed = false;

            if (oldState.streaming !== newState.streaming) { // Mudança no Stream/Tela
                if (newState.streaming) {
                    state.screenStart = Date.now();
                    changed = true;
                } else {
                    if (state.screenStart) {
                       logManager.calculateTime(userId, { voiceStart: null, screenStart: state.screenStart }); 
                       logManager.saveVoiceTimeLog();
                    }
                    state.screenStart = null;
                    changed = true;
                }
            }

            if (oldState.channelId !== newState.channelId) { // Mudança de Canal
                logManager.calculateTime(userId, state); 
                if (state.screenStart) {
                    logManager.calculateTime(userId, { voiceStart: null, screenStart: state.screenStart }); 
                }
                
                state.voiceStart = Date.now();
                state.screenStart = newState.streaming ? Date.now() : null; 
                
                changed = true;
                logManager.saveVoiceTimeLog();
            }

            if (changed) {
                logManager.userVoiceStates.set(userId, state);
            }
        }
    }
    
    // ... [SEU CÓDIGO DE onMessageCreate, sem alterações] ...
    async onMessageCreate(message) {
        if (message.author.bot) return;

        const prefix = '!';
        if (!message.content.startsWith(prefix)) return;
        
        const contentArray = message.content.slice(prefix.length).trim().split(/\s+/);
        const command = contentArray[0].toLowerCase();
        const args = contentArray.slice(1); 
        
        const { 
            CYCLE_CONTENTS, TOTAL_CYCLES, questionsLog, cyclesLog, voiceTimeLog, 
            CATEGORY_MAP, VALID_CATEGORIES, saveConfig, saveQuestionsLog, saveCyclesLog 
        } = this.logManager;
        
        const userId = message.author.id;
        const member = message.member;

        // --- Comando: ciclo (CONFIGURAÇÃO) ---
        if (command === "ciclo") {
            if (!member || !member.permissions.has("ADMINISTRATOR")) {
                return message.reply("❌ Você precisa ser **Administrador** para usar o comando de configuração `!ciclo`.");
            }

            const subcommand = args[0] ? args[0].toLowerCase() : null;
            
            if (subcommand === "criar") {
                const rawContent = args.slice(1).join(' ').trim();
                
                if (rawContent.length === 0) {
                    return message.reply("❌ Formato inválido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`");
                }
                
                const modules = rawContent.split('|').map(s => s.trim()).filter(s => s.length > 0);
                const newCycleContents = {};
                let globalTopicCounter = 0;

                if (modules.length === 0) {
                    return message.reply("❌ Formato inválido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`");
                }

                let moduleNumber = 0;
                let validModules = true;
                
                modules.forEach((moduleBlock) => {
                    const moduleParts = moduleBlock.split(':');
                    if (moduleParts.length < 2) {
                        validModules = false;
                        return;
                    }
                    moduleNumber++;
                    const topics = moduleParts.slice(1).join(':').split(',').map(s => s.trim()).filter(s => s.length > 0);
                    
                    topics.forEach((topicName, nIndex) => {
                        const cycleKey = `${moduleNumber}.${nIndex + 1}`;
                        newCycleContents[cycleKey] = topicName;
                        globalTopicCounter++;
                    });
                });
                
                if (!validModules) {
                     return message.reply("❌ Erro de sintaxe: Um ou mais módulos não seguem o formato `MÓDULO X: cont1, cont2`. Certifique-se de usar `:` e `,` corretamente.");
                }

                this.logManager.CYCLE_CONTENTS = newCycleContents;
                this.logManager.TOTAL_CYCLES = globalTopicCounter;
                
                saveConfig.call(this.logManager);
                
                this.logManager.cyclesLog = {}; 
                saveCyclesLog.call(this.logManager);
                
                return message.channel.send(`✅ **CRONOGRAMA CRIADO COM SUCESSO!**\nO bot agora possui **${this.logManager.TOTAL_CYCLES} ciclos (tópicos)**, começando em ${this.getFirstCycle()}.\n\n⚠️ **ATENÇÃO:** O progresso de todos os usuários foi **RESETADO** para o Ciclo ${this.getFirstCycle()}.`);

            } else {
                return message.reply("❌ Subcomando desconhecido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`");
            }
        }


        const cycleCommands = ["c", "crono", "cronograma", "cc", "cicloscompletos", "cumpri", "done"];
        if (TOTAL_CYCLES === 0 && cycleCommands.includes(command)) {
             return message.reply("⚠️ O cronograma de ciclos ainda não foi configurado. Um administrador precisa usar o comando `!ciclo criar MÓDULO 1: cont1, cont2 | ...` primeiro.");
        }
        
        // --- Comando: cicloscompletos / cc ---
        if (command === "cicloscompletos" || command === "cc") {
            if (!cyclesLog[userId] || !cyclesLog[userId].ciclos) {
                return message.reply("Você ainda não completou nenhum ciclo!");
            }

            const completedCycles = Object.entries(cyclesLog[userId].ciclos)
                .filter(([, data]) => data.status === "COMPLETO");
            
            const sortedCompletedCycles = this._sortCycleKeys(completedCycles.map(([num]) => num))
                .map(num => [num, cyclesLog[userId].ciclos[num]]);
                

            if (sortedCompletedCycles.length === 0) {
                return message.reply("Você ainda não completou nenhum ciclo!");
            }

            let response = `✅ **CICLOS CONCLUÍDOS POR ${member.displayName.toUpperCase()}** (${sortedCompletedCycles.length} de ${TOTAL_CYCLES}):\n\n`;

            for (const [num, data] of sortedCompletedCycles) {
                const timeTaken = Utils.formatTime(data.tempoParaConclusaoMs);
                const date = new Date(data.timestamp).toLocaleDateString('pt-BR');
                
                response += `• **Ciclo ${num}:** ${data.conteudo}\n`;
                response += `  └ *Concluído em: ${date} / Tempo: ${timeTaken}*\n`;
            }

            return message.channel.send({ content: response });
        }

        // --- Comando: cronograma / crono / c ---
        if (command === "cronograma" || command === "crono" || command === "c") {
            if (!cyclesLog[userId]) {
                cyclesLog[userId] = { ciclos: {}, ultimoCicloCompleto: null };
            }
            const userCycles = cyclesLog[userId].ciclos;
            
            const firstCycle = this.getFirstCycle(); 
            let lastCompleted = cyclesLog[userId].ultimoCicloCompleto;
            let nextCycleKey = lastCompleted ? this.findNextCycle(lastCompleted) : firstCycle;

            let response = `🗓️ **CRONOGRAMA ANUAL DE ${member.displayName.toUpperCase()}**\n`;
            response += `*Você está no ciclo **${nextCycleKey || "Finalizado"}** (${(Object.keys(userCycles).length)} de ${TOTAL_CYCLES}).*\n\n`;

            if (args.length > 0) {
                const cycleKey = args[0].trim();
                
                if (!cycleKey.match(/^\d+\.\d+$/) || !CYCLE_CONTENTS[cycleKey]) {
                    return message.reply(`❌ O ciclo **${cycleKey}** é inválido ou não existe no cronograma. Use o formato **M.N**.`);
                }
                
                const content = CYCLE_CONTENTS[cycleKey];
                const data = userCycles[cycleKey] || { status: "NÃO FEITO", tempoParaConclusaoMs: null };
                const timeTaken = Utils.formatTime(data.tempoParaConclusaoMs);

                response = `** CICLO ${cycleKey} **\n`;
                response += `**Conteúdo:** ${content}\n`;
                response += `**Status:** ${data.status}\n`;
                if (data.status === "COMPLETO") {
                    response += `**Concluído em:** ${new Date(data.timestamp).toLocaleDateString('pt-BR')} ${new Date(data.timestamp).toLocaleTimeString('pt-BR')}\n`;
                    response += `**Tempo de Conclusão (diferença):** ${timeTaken}`;
                }
                return message.channel.send({ content: response });
            }

            const nextCycles = [];
            let currentKey = nextCycleKey;
            
            for (let i = 0; i < 3 && currentKey; i++) {
                const content = CYCLE_CONTENTS[currentKey] || "Conteúdo não definido.";
                const data = userCycles[currentKey] || { status: "NÃO FEITO" };
                nextCycles.push(`• **Ciclo ${currentKey}:** ${content} **[Status: ${data.status}]**`);
                
                currentKey = this.findNextCycle(currentKey); 
            }
            
            if (nextCycles.length > 0) {
                response += `**PRÓXIMOS CICLOS:**\n${nextCycles.join('\n')}`;
            } else {
                response += `✅ Parabéns! Você completou todos os ${TOTAL_CYCLES} ciclos!`;
            }
            
            return message.channel.send({ content: response }); 
        }

        // --- Comando: cumpri / done ---
        if (command === "cumpri" || command === "done") {
            const cycleKey = args[0] ? args[0].trim() : null;

            if (!cycleKey || !cycleKey.match(/^\d+\.\d+$/)) {
                return message.reply("❌ Você precisa especificar o **número do ciclo** no formato **M.N** que você concluiu. Ex: `!cumpri 1.3`");
            }

            const cycleContent = CYCLE_CONTENTS[cycleKey];

            if (!cycleContent) {
                return message.reply(`❌ O ciclo **${cycleKey}** não está definido no cronograma.`);
            }
            
            if (!cyclesLog[userId]) {
                cyclesLog[userId] = { ciclos: {}, ultimoCicloCompleto: null };
            }
            let userLog = cyclesLog[userId];
            
            const firstCycle = this.getFirstCycle(); 
            const lastCompleted = userLog.ultimoCicloCompleto;
            const nextExpected = lastCompleted ? this.findNextCycle(lastCompleted) : firstCycle;

            if (userLog.ciclos[cycleKey] && userLog.ciclos[cycleKey].status === "COMPLETO") {
                return message.reply(`✅ O ciclo **${cycleKey}** já foi marcado como completo em ${new Date(userLog.ciclos[cycleKey].timestamp).toLocaleDateString('pt-BR')}.`);
            }
            
            if (cycleKey !== nextExpected) {
                if (nextExpected) {
                    return message.reply(`⚠️ Você só pode cumprir o próximo ciclo na sequência. O próximo esperado é o **${nextExpected}** (${CYCLE_CONTENTS[nextExpected]}).`);
                } else {
                     return message.reply(`🏆 Você já completou todos os ${TOTAL_CYCLES} ciclos!`);
                }
            }

            const now = Date.now();
            let timeDifferenceMs = null;
            
            if (lastCompleted && userLog.ciclos[lastCompleted] && userLog.ciclos[lastCompleted].timestamp) {
                const lastCycleTimestamp = new Date(userLog.ciclos[lastCompleted].timestamp).getTime();
                timeDifferenceMs = now - lastCycleTimestamp;
            }

            userLog.ciclos[cycleKey] = {
                conteudo: cycleContent,
                status: "COMPLETO",
                timestamp: new Date().toISOString(),
                tempoParaConclusaoMs: timeDifferenceMs 
            };
            userLog.ultimoCicloCompleto = cycleKey; 
            
            saveCyclesLog.call(this.logManager);

            const nextObjectiveKey = this.findNextCycle(cycleKey);
            let response = `🎉 Parabéns, **${member.displayName}**! O ciclo **${cycleKey}** (${cycleContent}) foi marcado como **COMPLETO**!\n\n`;
            
            if (timeDifferenceMs !== null) {
                response += `⏱️ Você levou **${Utils.formatTime(timeDifferenceMs)}** para concluir este ciclo (contando a partir da conclusão do ciclo ${lastCompleted}).\n`;
            } else {
                response += `*Este é o primeiro ciclo que você conclui, o tempo não foi calculado.*\n`;
            }
            
            if (nextObjectiveKey) {
                response += `\n➡️ Seu próximo objetivo é o **Ciclo ${nextObjectiveKey}: ${CYCLE_CONTENTS[nextObjectiveKey]}**!`;
            } else {
                response += `\n🏆 **Você completou o cronograma inteiro!**`;
            }

            return message.channel.send({ content: response });
        }

        // --- Comando: help / ajuda ---
        if (command === "help" || command === "ajuda") {
            const helpMessage = 
                "📋 **LISTA DE COMANDOS DO BOT**\n\n" +
                "**⚙️ Configuração (Admin)**\n" +
                `• **!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, ...**\n` +
                "  → Define o cronograma em ciclos **M.N** e **reseta o progresso** (somente Administradores).\n\n" +
                // 🚨 NOVO: Incluindo os comandos de barra na ajuda
                "**🎯 Desafio Diário (To-Do Gamificado)**\n" +
                "  → Use comandos de barra (/**) para estas funções:\n" +
                "  → **/configurar_canal**, **/adicionar_tarefa**, **/participar**, **/todo**, **/pontos**, **/resgatar**.\n\n" +
                "**🗓️ Gerenciamento de Cronograma (Ciclos M.N)**\n" +
                `• **!cronograma** / **!c** [M.N]\n` +
                "  → Exibe seu progresso e os próximos ciclos.\n" +
                `• **!cumpri** / **!done <M.N>**\n` +
                "  → Marca o próximo ciclo na sequência como **COMPLETO** (Ex: `!cumpri 1.3`).\n" +
                `• **!cicloscompletos** / **!cc**\n` +
                "  → Lista todos os ciclos que você já concluiu, com as datas e tempo de conclusão.\n\n" +
                "**✅ Registro de Questões**\n" +
                `• **!questao** / **!q <categoria>**\n` +
                "  → *Ex: **!q f** (Física). Use **junto com uma imagem anexada**.*\n" +
                "  → **Categorias:** `f` (Física), `q` (Química), `m` (Matemática).\n\n" +
                "**🏆 Ranking**\n" +
                `• **!ranking** / **!r**\n` +
                "  → Exibe placares gerais ou histórico de um usuário (`!r @nome`).\n\n" +
                "**🛠 Outros Comandos**\n" +
                `• **!help** / **!ajuda**\n` +
                "  → Exibe esta lista.";

            message.channel.send({ content: helpMessage });
            return;
        }

        // --- Comando: questao / q / questoes ---
        if (command === "questao" || command === "q" || command === "questoes") {
            const attachment = message.attachments.first();
            const categoryArg = args[0] ? args[0].toLowerCase() : null;
            
            if (!attachment) {
                return message.reply("❌ Você precisa enviar uma **imagem** junto com o comando **!questao**!");
            }
            
            if (!categoryArg || !VALID_CATEGORIES.includes(categoryArg)) {
                return message.reply(`❌ Categoria inválida ou não fornecida. Use: \`!q f\`, \`!q q\`, ou \`!q m\`.\n**Categorias:** \`f\` (Física), \`q\` (Química), \`m\` (Matemática).`);
            }

            const categoryName = CATEGORY_MAP[categoryArg];
            const nextQuestionNumber = questionsLog.filter(log => log.userId === userId).length + 1;
            
            const processingMsg = await message.channel.send("🔄 Processando e salvando imagem localmente...");
            
            try {
                const localPath = await this.fileUploader.downloadAndSave(
                    attachment, 
                    categoryArg, 
                    nextQuestionNumber
                );

                await processingMsg.delete(); 

                if (!localPath) {
                    return message.reply(`⚠️ Questão de ${categoryName} não registrada. **Falha ao salvar a imagem localmente**. Verifique as permissões de folder ou espaço em disco.`);
                }

                const newEntry = {
                    userId: userId,
                    username: message.author.tag,
                    questionNumber: nextQuestionNumber,
                    attachmentUrl: localPath, 
                    category: categoryArg, 
                    categoryName: categoryName, 
                    timestamp: new Date().toISOString(),
                };

                questionsLog.push(newEntry);
                saveQuestionsLog.call(this.logManager);
                
                const responseContent = `✅ **Questão ${nextQuestionNumber} (${categoryName})** registrada por <@${userId}>. (Salvamento Local)`;
                
                const sendOptions = { 
                    content: responseContent, 
                    files: [localPath], 
                };

                if (localPath) {
                    sendOptions.flags = [MessageFlags.SuppressAttachmentEmbeds];
                }

                await message.channel.send(sendOptions); 

            } catch (e) {
                 await processingMsg.delete();
                 console.error("Erro no comando !questao:", e);
                 return message.reply(`❌ Ocorreu um erro ao processar a questão. Tente novamente ou verifique o log: ${e.message}`);
            }
            return;
        }

        // --- Comando: ranking / r / rank ---
        if (command === "ranking" || command === "r" || command === "rank") {
            
            if (args.length > 0) {
                const targetArgument = args.join(' '); 
                const targetMember = await Utils.findMember(message.guild, targetArgument); 
                
                if (!targetMember) {
                    return message.reply(`❌ Não consegui encontrar o usuário **${targetArgument}** neste servidor.`);
                }

                const targetUserId = targetMember.id;
                const targetUsername = targetMember.displayName;
                
                const voiceData = voiceTimeLog[targetUserId] || { totalScreenTimeMs: 0, totalVoiceTimeMs: 0 };
                
                const totalVoiceTime = Utils.formatTime(voiceData.totalVoiceTimeMs);
                const totalScreenTime = Utils.formatTime(voiceData.totalScreenTimeMs);
                
                let detailMessage = `📚 **HISTÓRICO DE ${targetUsername.toUpperCase()}**:\n\n`;
                detailMessage += `**⏱️ Tempo Total em Voz:** ${totalVoiceTime}\n`;
                detailMessage += `**💻 Tempo Total Compartilhando Tela:** ${totalScreenTime}\n`;
                
                const userHistory = questionsLog.filter(log => log.userId === targetUserId);
                
                const userCategoryCounts = userHistory.reduce((acc, log) => {
                    const cat = log.categoryName || "Não Classificado";
                    acc[cat] = (acc[cat] || 0) + 1;
                    return acc;
                }, {});

                detailMessage += `\n--- QUESTÕES REGISTRADAS (${userHistory.length} Total) ---\n`;
                
                if (userHistory.length > 0) {
                    const categorySummary = Object.entries(userCategoryCounts).map(([catName, count]) => 
                        `**${catName}**: ${count}`
                    ).join(' | ');
                    detailMessage += `${categorySummary}\n\n`;
                    
                    const filesToSend = [];
                    const questionLinks = [];
                    let missingFilesCount = 0; 
                    
                    userHistory.sort((a, b) => a.questionNumber - b.questionNumber).forEach((question, index) => {
                        const catDisplay = question.categoryName ? `(${question.categoryName.split(' ')[0]})` : "";
                        const filePath = question.attachmentUrl;
                        
                        let fileStatus = "Disponível";
                        const fileName = filePath ? filePath.split('/').pop() : "Arquivo indisponível";

                        if (index < 10 && filePath) {
                            if (fs.existsSync(filePath)) {
                                filesToSend.push(filePath);
                            } else {
                                console.warn(`[RANKING] Arquivo não encontrado para o usuário ${targetUserId}: ${filePath}`);
                                missingFilesCount++;
                                fileStatus = "ARQUIVO PERDIDO (Ignorado)";
                            }
                        } else if (!filePath) {
                            fileStatus = "URL AUSENTE";
                        }
                        
                        questionLinks.push(`• **[Questão ${question.questionNumber} ${catDisplay}]** Status: ${fileStatus}`);
                    });

                    detailMessage += questionLinks.join('\n');
                    
                    if (missingFilesCount > 0) {
                         detailMessage += `\n\n⚠️ **ATENÇÃO:** ${missingFilesCount} arquivo(s) de imagem foram ignorados pois **não foram encontrados no caminho de salvamento local**.`;
                    }
                    
                    const sendOptions = { 
                        content: detailMessage, 
                        files: filesToSend.length > 0 ? filesToSend : [],
                    };
                    
                    if (filesToSend.length > 0) {
                        sendOptions.flags = [MessageFlags.SuppressAttachmentEmbeds];
                    } else {
                         sendOptions.flags = [MessageFlags.SuppressEmbeds]; 
                    }

                    await message.channel.send(sendOptions);
                    
                    return; 
                } else {
                    detailMessage += "Nenhuma questão registrada.\n";
                }
                
                return message.channel.send({ content: detailMessage, flags: [MessageFlags.SuppressEmbeds] });
            }

            // MODO 1: Placar Geral (Ranking principal)
            
            const countsMap = questionsLog.reduce((acc, log) => {
                acc[log.userId] = (acc[log.userId] || { total: 0, categories: {} });
                acc[log.userId].total++;
                const cat = log.categoryName || "Não Classificado";
                acc[log.userId].categories[cat] = (acc[cat].categories[cat] || 0) + 1;
                return acc;
            }, {});

            const rankingArray = Object.entries(countsMap);
            rankingArray.sort(([, dataA], [, dataB]) => dataB.total - dataA.total);

            if (rankingArray.length === 0 && Object.keys(voiceTimeLog).length === 0) {
                return message.channel.send({ content: "Nenhum dado registrado ainda!" }); 
            }

            let rankingMessage = "🏆 **PLACAR GERAL DE QUESTÕES** 🏆\n\n";

            for (let i = 0; i < rankingArray.length; i++) {
                const [userId, data] = rankingArray[i];

                let member = message.guild.members.cache.get(userId);
                if (!member) {
                    try { member = await message.guild.members.fetch(userId); } catch (error) { 
                        console.error(`Falha ao buscar membro ${userId}: ${error.message}`);
                    }
                }

                const userName = member ? member.displayName : `Usuário Desconhecido (ID: ${userId})`;
                
                const categorySummary = Object.entries(data.categories).map(([catName, count]) => 
                    `${catName.split(' ')[0]}: ${count}`
                ).join(' | ');
                
                rankingMessage += `**#${i + 1}** - **${userName}**: ${data.total} questões (${categorySummary})\n`;
            }

            if (Object.keys(voiceTimeLog).length > 0) {
                rankingMessage += "\n--- RANKING DE TEMPO DE TELA ---\n";
                
                const screenRanking = Object.entries(voiceTimeLog)
                    .filter(([, data]) => data.totalScreenTimeMs > 0)
                    .sort(([, dataA], [, dataB]) => dataB.totalScreenTimeMs - dataA.totalScreenTimeMs);

                if (screenRanking.length > 0) {
                    for (let i = 0; i < screenRanking.length; i++) {
                        const [userId, data] = screenRanking[i];
                        
                        let member = message.guild.members.cache.get(userId);
                            if (!member) {
                                try { member = await message.guild.members.fetch(userId); } catch (error) {
                                    console.error(`Falha ao buscar membro ${userId}: ${error.message}`);
                                }
                            }
                        const userName = member ? member.displayName : `Usuário Desconhecido (ID: ${userId})`;
                        
                        rankingMessage += `**#${i + 1}** - **${userName}**: ${Utils.formatTime(data.totalScreenTimeMs)}\n`;
                    }
                } else {
                    rankingMessage += "Nenhum tempo de tela registrado.\n";
                }
            }
            
            return message.channel.send({ content: rankingMessage });
        }
    }
}

module.exports = BotClient;