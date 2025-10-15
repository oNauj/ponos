const { Client, GatewayIntentBits, MessageFlags } = require("discord.js");
const fs = require("fs");

// --- MAPA DE CATEGORIAS DE QUESTÕES ---
const CATEGORY_MAP = {
    'f': 'Física ⚛️',
    'q': 'Química 🧪',
    'm': 'Matemática 🧮'
};
const VALID_CATEGORIES = Object.keys(CATEGORY_MAP);


// --- CAMINHOS DOS ARQUIVOS DE LOG ---
const configPath = "config_log.json";
const questionsLogPath = "questions_log.json";
const voiceTimePath = "voice_time.json";
const cyclesLogPath = "cycles_log.json";

// --- VARIÁVEIS GLOBAIS (Carregadas via reloadLog/watchFiles) ---
let botConfig = { cycleContents: {} };
let CYCLE_CONTENTS = {}; 
let questionsLog = [];
let voiceTimeLog = {}; 
let cyclesLog = {}; 
let TOTAL_CYCLES = 0; // Total de tópicos (M.N)

// Rastreamento em memória para o tempo de voz/tela
const userVoiceStates = new Map(); 

// --- FUNÇÕES DE CARREGAMENTO E MONITORAMENTO (MANTIDAS) ---

// Função para recarregar um log específico do disco para a memória
function reloadLog(path, logName) {
    console.log(`[WATCHER] Recarregando ${path}...`);
    try {
        const data = fs.readFileSync(path, "utf8");
        const parsed = JSON.parse(data);
        
        if (logName === 'config') {
            botConfig = parsed;
            CYCLE_CONTENTS = botConfig.cycleContents || {};
            // O total de ciclos agora é baseado no número de chaves do objeto (ex: "1.1", "1.2")
            TOTAL_CYCLES = Object.keys(CYCLE_CONTENTS).length; 
        } else if (logName === 'questions') {
            questionsLog = parsed;
        } else if (logName === 'voice') {
            voiceTimeLog = parsed;
        } else if (logName === 'cycles') {
            cyclesLog = parsed;
        }
        console.log(`[WATCHER] ${path} recarregado com sucesso. Total de Ciclos: ${TOTAL_CYCLES}`);
    } catch (e) {
        console.error(`[WATCHER] Erro ao recarregar ${path}:`, e.message);
        // Garante que as variáveis fiquem em um estado inicial caso o JSON esteja quebrado
        if (logName === 'config') { botConfig = { cycleContents: {} }; CYCLE_CONTENTS = {}; TOTAL_CYCLES = 0; }
        if (logName === 'questions') { questionsLog = []; }
        if (logName === 'voice') { voiceTimeLog = {}; }
        if (logName === 'cycles') { cyclesLog = {}; }
    }
}

// Função para monitorar os arquivos JSON
function watchFiles() {
    // Tenta carregar os arquivos na inicialização
    if (fs.existsSync(configPath)) reloadLog(configPath, 'config'); else saveConfig();
    if (fs.existsSync(questionsLogPath)) reloadLog(questionsLogPath, 'questions'); else saveQuestionsLog();
    if (fs.existsSync(voiceTimePath)) reloadLog(voiceTimePath, 'voice'); else saveVoiceTimeLog();
    if (fs.existsSync(cyclesLogPath)) reloadLog(cyclesLogPath, 'cycles'); else saveCyclesLog();
    
    // Configura os "watchers" para detectar alterações externas
    const paths = [
        { path: configPath, name: 'config' },
        { path: questionsLogPath, name: 'questions' },
        { path: voiceTimePath, name: 'voice' },
        { path: cyclesLogPath, name: 'cycles' },
    ];

    paths.forEach(({ path, name }) => {
        fs.watchFile(path, { interval: 1000 }, (curr, prev) => {
            if (curr.mtime.getTime() !== prev.mtime.getTime()) {
                reloadLog(path, name);
            }
        });
    });
}


// --- Funções Auxiliares de Salvar Logs (MANTIDAS) ---

function saveConfig() {
    try {
        botConfig.cycleContents = CYCLE_CONTENTS;
        fs.writeFileSync(configPath, JSON.stringify(botConfig, null, 2));
    } catch (e) { console.error("Erro ao salvar config_log.json:", e); }
}

function saveQuestionsLog() {
    try { fs.writeFileSync(questionsLogPath, JSON.stringify(questionsLog, null, 2)); } catch (e) { console.error("Erro ao salvar questions_log.json:", e); }
}

function saveVoiceTimeLog() {
    try {
        userVoiceStates.forEach((state, userId) => { calculateTime(userId, state, true); });
        fs.writeFileSync(voiceTimePath, JSON.stringify(voiceTimeLog, null, 2));
    } catch (e) { console.error("Erro ao salvar voice_time.json:", e); }
}

function saveCyclesLog() {
    try {
        fs.writeFileSync(cyclesLogPath, JSON.stringify(cyclesLog, null, 2));
    } catch (e) { console.error("Erro ao salvar cycles_log.json:", e); }
}

// --- Funções de Tempo e Busca (MANTIDAS) ---

function formatTime(ms) {
    if (ms === null) return "N/A";
    if (ms < 0) ms = 0;
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    const s = seconds % 60;
    const m = minutes % 60;
    const h = hours % 24;

    let parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (h > 0) parts.push(`${h}h`);
    if (m > 0) parts.push(`${m}m`);
    if (s > 0 || parts.length === 0) parts.push(`${s}s`);
    
    return parts.join(' ');
}

function calculateTime(userId, oldState, isSavingAll = false) {
    const now = Date.now();
    let userState = userVoiceStates.get(userId) || { voiceStart: null, screenStart: null };
    
    if (!voiceTimeLog[userId]) {
        voiceTimeLog[userId] = { totalScreenTimeMs: 0, totalVoiceTimeMs: 0 };
    }
    
    if (oldState.voiceStart) {
        const timeSpent = now - oldState.voiceStart;
        voiceTimeLog[userId].totalVoiceTimeMs += timeSpent;
        userState.voiceStart = isSavingAll ? now : null; 
    }

     if (oldState.screenStart) {
        const timeSpent = now - oldState.screenStart;
        voiceTimeLog[userId].totalScreenTimeMs += timeSpent;
        userState.screenStart = isSavingAll ? now : null; 
    }
    
    userVoiceStates.set(userId, userState);
}

async function findMember(guild, argument) {
    const mentionMatch = argument.match(/<@!?(\d+)>/);
    if (mentionMatch) {
        const userId = mentionMatch[1];
        return guild.members.fetch(userId).catch(() => null);
    }
    
    if (argument.length >= 17 && !isNaN(argument)) {
        return guild.members.fetch(argument).catch(() => null);
    }

    const members = await guild.members.fetch();
    const searchNameLower = argument.toLowerCase(); 
    
    return members.find(member => 
        member.displayName.toLowerCase().includes(searchNameLower) || 
        member.user.username.toLowerCase().includes(searchNameLower)
    );
}

// --- Funções de Lógica de Ciclos ---

/**
 * Encontra o próximo ciclo na sequência "M.N".
 * @param {string} currentCycle O ciclo atual (ex: "1.3").
 * @returns {string | null} O próximo ciclo (ex: "2.1") ou null se for o último.
 */
function findNextCycle(currentCycle) {
    const cycleKeys = Object.keys(CYCLE_CONTENTS).sort((a, b) => {
        const [aM, aN] = a.split('.').map(Number);
        const [bM, bN] = b.split('.').map(Number);
        if (aM !== bM) return aM - bM;
        return aN - bN;
    });

    const currentIndex = cycleKeys.indexOf(currentCycle);
    
    if (currentIndex === -1 || currentIndex === cycleKeys.length - 1) {
        return null; // Ciclo atual não encontrado ou é o último
    }

    return cycleKeys[currentIndex + 1];
}

/**
 * Obtém o ciclo inicial do cronograma (o menor M.N).
 * @returns {string | null} Ex: "1.1"
 */
function getFirstCycle() {
    const cycleKeys = Object.keys(CYCLE_CONTENTS);
    if (cycleKeys.length === 0) return null;
    
    return cycleKeys.sort((a, b) => {
        const [aM, aN] = a.split('.').map(Number);
        const [bM, bN] = b.split('.').map(Number);
        if (aM !== bM) return aM - bM;
        return aN - bN;
    })[0];
}


// --- Inicialização do Cliente e Intents (MANTIDAS) ---
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent, 
        GatewayIntentBits.GuildVoiceStates,
    ],
});

// Seu token (Mantenha-o privado!)
const TOKEN ="MTQyNTE3Njc4MjA4ODQ0MTkwNg.G7Lj0b.C98l96tM8j3QxVckE5BhiK8AAVBpLdo4Hhszns"; // SUBSTITUA PELO SEU TOKEN REAL

client.once("ready", () => {
    console.log(`✅ Bot conectado como ${client.user.tag}`);
    // Inicia o monitoramento dos arquivos JSON
    watchFiles(); 
    
    // Inicialização de rastreamento de voz
    client.guilds.cache.forEach(guild => {
        guild.members.cache.forEach(member => {
            const state = member.voice;
            if (state && state.channelId && !userVoiceStates.has(member.id)) {
                 userVoiceStates.set(member.id, {
                    voiceStart: Date.now(),
                    screenStart: state.streaming ? Date.now() : null 
                });
            }
        });
    });
});

// --- EVENTO PRINCIPAL: VOICE STATE UPDATE (MANTIDO) ---
client.on('voiceStateUpdate', (oldState, newState) => {
    const userId = oldState.id;
    const isBot = oldState.member.user.bot;
    if (isBot) return;

    // Lógica de rastreamento de voz e tela (Mantida)
    if (oldState.channelId && !newState.channelId) {
        if (userVoiceStates.has(userId)) {
            const state = userVoiceStates.get(userId);
            calculateTime(userId, state);
            userVoiceStates.delete(userId); 
            saveVoiceTimeLog();
        }
    } else if (!oldState.channelId && newState.channelId) {
        userVoiceStates.set(userId, {
            voiceStart: Date.now(),
            screenStart: newState.streaming ? Date.now() : null
        });
    } else if (oldState.channelId && newState.channelId) {
        const state = userVoiceStates.get(userId) || { voiceStart: Date.now(), screenStart: null };
        let changed = false;

        if (oldState.streaming !== newState.streaming) {
            if (newState.streaming) {
                state.screenStart = Date.now();
                changed = true;
            } else {
                calculateTime(userId, { voiceStart: null, screenStart: state.screenStart });
                state.screenStart = null;
                changed = true;
                saveVoiceTimeLog();
            }
        }

        if (oldState.channelId !== newState.channelId) {
            calculateTime(userId, state);
            
            state.voiceStart = Date.now();
            state.screenStart = newState.streaming ? Date.now() : null; 
            
            changed = true;
            saveVoiceTimeLog();
        }

        if (changed) {
             userVoiceStates.set(userId, state);
        }
    }
});


// --- EVENTO messageCreate (Comandos) ---
client.on("messageCreate", async (message) => {
    if (message.author.bot) return;

    const contentArray = message.content.trim().split(/\s+/);
    const command = contentArray[0].toLowerCase();
    const args = contentArray.slice(1);          
    
    const userId = message.author.id;
    const member = message.member;

    // --- Comando: !ciclo (CONFIGURAÇÃO) (NOVA LÓGICA DE GERAÇÃO) ---
    if (command === "!ciclo") {
        if (!member.permissions.has("ADMINISTRATOR")) {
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

            // 1. CRIA O NOVO CONTEÚDO no formato M.N
            modules.forEach((moduleBlock, mIndex) => {
                const moduleNumber = mIndex + 1;
                const topics = moduleBlock.split(':').slice(1).join(':').split(',').map(s => s.trim()).filter(s => s.length > 0);
                
                topics.forEach((topicName, nIndex) => {
                    const cycleKey = `${moduleNumber}.${nIndex + 1}`;
                    newCycleContents[cycleKey] = topicName;
                    globalTopicCounter++;
                });
            });


            // ATUALIZA AS VARIÁVEIS GLOBAIS
            CYCLE_CONTENTS = newCycleContents;
            TOTAL_CYCLES = globalTopicCounter;
            
            // 2. SALVA A CONFIGURAÇÃO
            saveConfig();
            
            // 3. RESETA O PROGRESSO DE TODOS OS USUÁRIOS
            cyclesLog = {}; // Zera o progresso em memória
            saveCyclesLog(); // Salva o arquivo cycles_log.json vazio
            
            return message.channel.send(`✅ **CRONOGRAMA CRIADO COM SUCESSO!**\nO bot agora possui **${TOTAL_CYCLES} ciclos (tópicos)**, começando em ${getFirstCycle()}.\n\n⚠️ **ATENÇÃO:** O progresso de todos os usuários foi **RESETADO** para o Ciclo ${getFirstCycle()}.`);

        } else {
            return message.reply("❌ Subcomando desconhecido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`");
        }
    }

    // Verifica se os ciclos foram definidos
    const firstCycle = getFirstCycle();
    if (TOTAL_CYCLES === 0 && command !== "!ciclo" && command !== "!help" && command !== "!ajuda" && 
        command !== "!questao" && command !== "!q" && command !== "!questoes" && command !== "!ranking" && command !== "!r" && command !== "!rank") {
        return message.reply("⚠️ O cronograma de ciclos ainda não foi configurado. Um administrador precisa usar o comando `!ciclo criar MÓDULO 1: cont1, cont2 | ...` primeiro.");
    }
    
    // --- Comando: !cicloscompletos / !cc (AJUSTADO PARA FORMATO STRING) ---
    if (command === "!cicloscompletos" || command === "!cc") {
        if (!cyclesLog[userId] || !cyclesLog[userId].ciclos) {
             return message.reply("Você ainda não completou nenhum ciclo!");
        }

        // Filtra e ordena as chaves (strings M.N)
        const completedCycles = Object.entries(cyclesLog[userId].ciclos)
            .filter(([, data]) => data.status === "COMPLETO")
            .sort(([numA], [numB]) => {
                const [aM, aN] = numA.split('.').map(Number);
                const [bM, bN] = numB.split('.').map(Number);
                if (aM !== bM) return aM - bM;
                return aN - bN;
            });

        if (completedCycles.length === 0) {
            return message.reply("Você ainda não completou nenhum ciclo!");
        }

        let response = `✅ **CICLOS CONCLUÍDOS POR ${member.displayName.toUpperCase()}** (${completedCycles.length} de ${TOTAL_CYCLES}):\n\n`;

        for (const [num, data] of completedCycles) {
            const timeTaken = formatTime(data.tempoParaConclusaoMs);
            const date = new Date(data.timestamp).toLocaleDateString('pt-BR');
            
            response += `• **Ciclo ${num}:** ${data.conteudo}\n`;
            response += `  └ *Concluído em: ${date} / Tempo: ${timeTaken}*\n`;
        }

        return message.channel.send(response);
    }

    // --- Comando: !cronograma / !crono / !c (AJUSTADO PARA FORMATO STRING) ---
    if (command === "!cronograma" || command === "!crono" || command === "!c") {
        
        if (!cyclesLog[userId]) {
            cyclesLog[userId] = { ciclos: {}, ultimoCicloCompleto: null };
        }
        const userCycles = cyclesLog[userId].ciclos;
        
        let lastCompleted = cyclesLog[userId].ultimoCicloCompleto;
        let nextCycleKey = lastCompleted ? findNextCycle(lastCompleted) : firstCycle;

        let response = `🗓️ **CRONOGRAMA ANUAL DE ${member.displayName.toUpperCase()}**\n`;
        response += `*Você está no ciclo **${nextCycleKey || "Finalizado"}** (${(Object.keys(userCycles).length)} de ${TOTAL_CYCLES}).*\n\n`;

        // Busca de ciclo específico
        if (args.length > 0) {
            const cycleKey = args[0].trim();
            
            if (!CYCLE_CONTENTS[cycleKey]) {
                 return message.reply(`❌ O ciclo **${cycleKey}** é inválido ou não existe no cronograma.`);
            }
            
            const content = CYCLE_CONTENTS[cycleKey];
            const data = userCycles[cycleKey] || { status: "NÃO FEITO", tempoParaConclusaoMs: null };
            const timeTaken = formatTime(data.tempoParaConclusaoMs);

            response = `** CICLO ${cycleKey} **\n`;
            response += `**Conteúdo:** ${content}\n`;
            response += `**Status:** ${data.status}\n`;
            if (data.status === "COMPLETO") {
                response += `**Concluído em:** ${new Date(data.timestamp).toLocaleDateString('pt-BR')} ${new Date(data.timestamp).toLocaleTimeString('pt-BR')}\n`;
                response += `**Tempo de Conclusão (diferença):** ${timeTaken}`;
            }
            return message.channel.send(response);
        }

        // Exibição dos próximos 3 ciclos na sequência
        const nextCycles = [];
        let currentKey = nextCycleKey;
        
        for (let i = 0; i < 3 && currentKey; i++) {
            const content = CYCLE_CONTENTS[currentKey] || "Conteúdo não definido.";
            const data = userCycles[currentKey] || { status: "NÃO FEITO" };
            nextCycles.push(`• **Ciclo ${currentKey}:** ${content} **[Status: ${data.status}]**`);
            
            currentKey = findNextCycle(currentKey); // Encontra o próximo na sequência
        }
        
        if (nextCycles.length > 0) {
            response += `**PRÓXIMOS CICLOS:**\n${nextCycles.join('\n')}`;
        } else {
             response += `✅ Parabéns! Você completou todos os ${TOTAL_CYCLES} ciclos!`;
        }
        
        message.channel.send(response);
        return;
    }
    
    // --- Comando: !cumpri / !done (NOVA LÓGICA DE SEQUÊNCIA) ---
    if (command === "!cumpri" || command === "!done") {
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
        
        const lastCompleted = userLog.ultimoCicloCompleto;
        const nextExpected = lastCompleted ? findNextCycle(lastCompleted) : firstCycle;

        if (userLog.ciclos[cycleKey] && userLog.ciclos[cycleKey].status === "COMPLETO") {
             return message.reply(`✅ O ciclo **${cycleKey}** já foi marcado como completo em ${new Date(userLog.ciclos[cycleKey].timestamp).toLocaleDateString('pt-BR')}.`);
        }
        
        if (cycleKey !== nextExpected) {
            return message.reply(`⚠️ Você só pode cumprir o próximo ciclo na sequência. O próximo esperado é o **${nextExpected}**.`);
        }

        const now = Date.now();
        let timeDifferenceMs = null;
        
        if (lastCompleted) {
            const lastCycleTimestamp = new Date(userLog.ciclos[lastCompleted].timestamp).getTime();
            timeDifferenceMs = now - lastCycleTimestamp;
        }

        userLog.ciclos[cycleKey] = {
            conteudo: cycleContent,
            status: "COMPLETO",
            timestamp: new Date().toISOString(),
            tempoParaConclusaoMs: timeDifferenceMs 
        };
        userLog.ultimoCicloCompleto = cycleKey; // Salva o ciclo concluído como M.N string
        
        saveCyclesLog();

        const nextObjectiveKey = findNextCycle(cycleKey);
        let response = `🎉 Parabéns, **${member.displayName}**! O ciclo **${cycleKey}** (${cycleContent}) foi marcado como **COMPLETO**!\n\n`;
        
        if (timeDifferenceMs !== null) {
            response += `⏱️ Você levou **${formatTime(timeDifferenceMs)}** para concluir este ciclo (contando a partir da conclusão do ciclo ${lastCompleted}).\n`;
        } else {
             response += `*Este é o primeiro ciclo que você conclui, o tempo não foi calculado.*\n`;
        }
        
        if (nextObjectiveKey) {
            response += `\n➡️ Seu próximo objetivo é o **Ciclo ${nextObjectiveKey}: ${CYCLE_CONTENTS[nextObjectiveKey]}**!`;
        } else {
            response += `\n🏆 **Você completou o cronograma inteiro!**`;
        }

        return message.channel.send(response);
    }
    

    // --- Comando: !help / !ajuda (ATUALIZADO) ---
    if (command === "!help" || command === "!ajuda") {
        const helpMessage = 
            "📋 **LISTA DE COMANDOS DO BOT**\n\n" +
            "**⚙️ Configuração (Admin)**\n" +
            `• **!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, ...**\n` +
            "  → Define o cronograma em ciclos **M.N** e **reseta o progresso** (somente Administradores).\n\n" +
            "**🗓️ Gerenciamento de Cronograma (Ciclos M.N)**\n" +
            `• **!cronograma** / **!c** [M.N]\n` +
            "  → Exibe seu progresso e os próximos ciclos.\n" +
            `• **!cumpri** / **!done <M.N>**\n` +
            "  → Marca o próximo ciclo na sequência como **COMPLETO** (Ex: `!cumpri 1.3`).\n" +
            `• **!cicloscompletos** / **!cc**\n` +
            "  → Lista todos os ciclos que você já concluiu, com as datas e tempo de conclusão.\n\n" +
            "**✅ Registro de Questões**\n" +
            `• **!questao** / **!q <categoria>**\n` +
            "  → *Ex: **!q f** (Física). Use **junto com uma imagem anexada**.*\n" +
            "  → **Categorias:** `f` (Física), `q` (Química), `m` (Matemática).\n\n" +
            "**🏆 Ranking**\n" +
            `• **!ranking** / **!r**\n` +
            "  → Exibe placares gerais ou histórico de um usuário (`!r @nome`).\n\n" +
            "**🛠 Outros Comandos**\n" +
            `• **!help** / **!ajuda**\n` +
            "  → Exibe esta lista.";

        message.channel.send(helpMessage);
        return;
    }


    // --- Comando: !questao / !q / !questoes (MANTIDO) ---
    if (command === "!questao" || command === "!q" || command === "!questoes") {
        const attachment = message.attachments.first();
        const categoryArg = args[0] ? args[0].toLowerCase() : null;
        
        if (!attachment) {
            return message.reply("❌ Você precisa enviar uma **imagem** junto com o comando **!questao**!");
        }
        
        if (!categoryArg || !VALID_CATEGORIES.includes(categoryArg)) {
             return message.reply(`❌ Categoria inválida ou não fornecida. Use: \`!q f\`, \`!q q\`, ou \`!q m\`.\n**Categorias:** \`f\` (Física), \`q\` (Química), \`m\` (Matemática).`);
        }

        const categoryName = CATEGORY_MAP[categoryArg];
        const userQuestions = questionsLog.filter(log => log.userId === userId);
        const nextQuestionNumber = userQuestions.length + 1;

        const newEntry = {
            userId: userId,
            username: message.author.tag,
            questionNumber: nextQuestionNumber,
            attachmentUrl: attachment.url,
            category: categoryArg, // 'f', 'q', ou 'm'
            categoryName: categoryName, // 'Física ⚛️', 'Química 🧪', 'Matemática 🧮'
            timestamp: new Date().toISOString(),
        };

        questionsLog.push(newEntry);
        saveQuestionsLog();
        
        const responseContent = `**[Questão ${nextQuestionNumber} (${categoryName}) - CLIQUE AQUI](${attachment.url})** registrada por <@${userId}>!`;
        
        // ENVIA A RESPOSTA COM suppressEmbeds: true (remove a pré-visualização)
        await message.channel.send({ content: responseContent, flags: [MessageFlags.SuppressEmbeds] });
        return;
    }

    // --- Comando: !ranking / !r / !rank (MANTIDO) ---
    if (command === "!ranking" || command === "!r" || command === "!rank") {
        
        // MODO 2: Detalhe do Usuário
        if (args.length > 0) {
            const targetArgument = args.join(' '); 
            const targetMember = await findMember(message.guild, targetArgument);
            
            if (!targetMember) {
                return message.reply(`❌ Não consegui encontrar o usuário **${targetArgument}** neste servidor.`);
            }

            const targetUserId = targetMember.id;
            const targetUsername = targetMember.displayName;
            
            const voiceData = voiceTimeLog[targetUserId] || { totalScreenTimeMs: 0, totalVoiceTimeMs: 0 };
            
            const totalVoiceTime = formatTime(voiceData.totalVoiceTimeMs);
            const totalScreenTime = formatTime(voiceData.totalScreenTimeMs);
            
            let detailMessage = `📚 **HISTÓRICO DE ${targetUsername.toUpperCase()}**:\n\n`;
            detailMessage += `**⏱️ Tempo Total em Voz:** ${totalVoiceTime}\n`;
            detailMessage += `**💻 Tempo Total Compartilhando Tela:** ${totalScreenTime}\n`;
            
            const userHistory = questionsLog.filter(log => log.userId === targetUserId);
            
            // Contagem por categoria para o histórico detalhado
            const userCategoryCounts = userHistory.reduce((acc, log) => {
                const cat = log.categoryName || "Não Classificado";
                acc[cat] = (acc[cat] || 0) + 1;
                return acc;
            }, {});

            detailMessage += `\n--- QUESTÕES REGISTRADAS (${userHistory.length} Total) ---\n`;
            
            if (userHistory.length > 0) {
                // Exibe o resumo por categoria
                const categorySummary = Object.entries(userCategoryCounts).map(([catName, count]) => 
                    `**${catName}**: ${count}`
                ).join(' | ');
                detailMessage += `${categorySummary}\n\n`;

                // Exibe a lista completa de questões com link clicável
                userHistory.sort((a, b) => a.questionNumber - b.questionNumber).forEach(question => {
                    const catDisplay = question.categoryName ? `(${question.categoryName.split(' ')[0]})` : "";
                    
                    detailMessage += `• **[Questão ${question.questionNumber} ${catDisplay} - CLIQUE AQUI](${question.attachmentUrl})**\n`;
                });
            } else {
                 detailMessage += "Nenhuma questão registrada.\n";
            }
            
            // ENVIA A RESPOSTA COM suppressEmbeds: true (remove a pré-visualização)
            return message.channel.send({ content: detailMessage, flags: [MessageFlags.SuppressEmbeds] });
        }

        // MODO 1: Placar Geral (Ranking principal - sem links diretos)
        
        // 1. Contagem total de questões por usuário
        const countsMap = questionsLog.reduce((acc, log) => {
            acc[log.userId] = (acc[log.userId] || { total: 0, categories: {} });
            acc[log.userId].total++;
            const cat = log.categoryName || "Não Classificado";
            acc[log.userId].categories[cat] = (acc[log.userId].categories[cat] || 0) + 1;
            return acc;
        }, {});

        const rankingArray = Object.entries(countsMap);
        rankingArray.sort(([, dataA], [, dataB]) => dataB.total - dataA.total);

        if (rankingArray.length === 0 && Object.keys(voiceTimeLog).length === 0) {
            return message.channel.send("Nenhum dado registrado ainda!");
        }

        let rankingMessage = "🏆 **PLACAR GERAL DE QUESTÕES** 🏆\n\n";

        for (let i = 0; i < rankingArray.length; i++) {
            const [userId, data] = rankingArray[i];

            let member = message.guild.members.cache.get(userId);
            if (!member) {
                try { member = await message.guild.members.fetch(userId); } catch (error) {}
            }

            const userName = member ? member.displayName : `Usuário Desconhecido (ID: ${userId})`;
            
            // Cria a string de resumo por categoria para o ranking geral
            const categorySummary = Object.entries(data.categories).map(([catName, count]) => 
                `${catName.split(' ')[0]}: ${count}` // Exibe apenas o nome da matéria (ex: Física: 5)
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
                        try { member = await message.guild.members.fetch(userId); } catch (error) {}
                    }
                    const userName = member ? member.displayName : `Usuário Desconhecido (ID: ${userId})`;
                    
                    rankingMessage += `**#${i + 1}** - **${userName}**: ${formatTime(data.totalScreenTimeMs)}\n`;
                }
            } else {
                rankingMessage += "Nenhum tempo de tela registrado.\n";
            }
        }
        
        return message.channel.send(rankingMessage);
    }
});

client.login(TOKEN);