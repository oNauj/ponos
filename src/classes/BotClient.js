const { Client, GatewayIntentBits, Partials, Collection, MessageFlags } = require("discord.js");
const LogManager = require("./LogManager");
const Utils = require("./Utils");
const FileUploader = require("./FileUploader");
const fs = require("fs"); // ✅ ADICIONADO: Importação do módulo File System

class BotClient extends Client {
    constructor(token) {
        super({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.MessageContent, 
                GatewayIntentBits.GuildVoiceStates,
            ],
            // ✅ CORREÇÃO: Usar a classe Collection correta para o cache padrão
            makeCache: (manager) => {
                switch (manager.name) {
                    case 'MessageManager': // Remove o cache de mensagens
                    case 'UserManager':    // Remove o cache de usuários
                        return new Map(); // Retorna um Map vazio
                    default:
                        // Para todos os outros Managers (Guilds, Channels, Roles, Emojis), 
                        // usa a Collection padrão.
                        return new Collection();
                }
            },
            partials: [Partials.Channel, Partials.GuildMember, Partials.Message, Partials.User, Partials.Reaction],
        });
        
        this.TOKEN = token;
        this.logManager = new LogManager(); 
        this.fileUploader = new FileUploader();
    }
    
    // --- Métodos Auxiliares ---

    // Função auxiliar para padronizar a lógica de ordenação de ciclos M.N
    _sortCycleKeys(keys) {
        return keys.sort((a, b) => {
            // Garante que a e b sejam strings antes de chamar split
            const aKey = String(a);
            const bKey = String(b);
            // Correção: b.split('.') para .map(Number) já estava ok, só padronizei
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
            return null; // Ciclo atual não encontrado ou é o último
        }
        return cycleKeys[currentIndex + 1];
    }

    getFirstCycle() {
        const cycleKeys = Object.keys(this.logManager.CYCLE_CONTENTS);
        if (cycleKeys.length === 0) return null;
        
        return this._sortCycleKeys(cycleKeys)[0];
    }
        
    // --- Gerenciamento de Eventos ---

    async start() {
        // ✅ CORREÇÃO DE DEPRECATION: Mudando 'ready' para 'clientReady'
        this.on("clientReady", this.onReady.bind(this)); 
        this.on('voiceStateUpdate', this.onVoiceStateUpdate.bind(this));
        this.on("messageCreate", this.onMessageCreate.bind(this));
        // ⚠️ MELHORIA: Captura de erro no login
        try {
             await this.login(this.TOKEN);
        } catch (e) {
            console.error("❌ Falha ao logar o bot. Verifique o TOKEN.", e);
        }
    }

    onReady() {
        console.log(`✅ Bot conectado como ${this.user.tag}`);
        // ✅ CORREÇÃO: Usando loadFiles()
        this.logManager.loadFiles(); 
        
        // Inicialização de rastreamento de voz
        // ⚠️ REFORÇO: Adicionando checagem de membro mais cautelosa
        this.guilds.cache.forEach(async guild => {
            // Garante que os membros estão em cache
            try {
                // Fetch com timeout para maior estabilidade
                await guild.members.fetch({ force: true, time: 60000 }); 
            } catch (e) {
                console.error(`Falha ao buscar membros para a guild ${guild.id}: ${e.message}`);
                // Não retorna, apenas segue com o que está no cache
            }
            
            guild.members.cache.forEach(member => {
                // ✅ REFORÇO: Checa se o membro e o user existem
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
    }

    
    onVoiceStateUpdate(oldState, newState) {
        const userId = oldState.id;
        // Tenta buscar o usuário no newState, ou usa o oldState (mais seguro).
        // ⚠️ MELHORIA: Verifica o id do usuário no newState caso oldState.member seja nulo.
        const isBot = newState.member?.user.bot || oldState.member?.user.bot;
        if (isBot) return;

        const logManager = this.logManager;

        if (oldState.channelId && !newState.channelId) { // Saiu de um canal
            if (logManager.userVoiceStates.has(userId)) {
                const state = logManager.userVoiceStates.get(userId);
                
                // ✅ CORREÇÃO: Chama calculateTime no contexto do logManager
                logManager.calculateTime(userId, state); 
                
                logManager.userVoiceStates.delete(userId); 
                logManager.saveVoiceTimeLog(); 
            }
        } else if (!oldState.channelId && newState.channelId) { // Entrou em um canal
            // Se o usuário já estiver no map (situação inesperada), remove o estado antigo.
            if (logManager.userVoiceStates.has(userId)) {
                 logManager.userVoiceStates.delete(userId); 
            }
            logManager.userVoiceStates.set(userId, {
                voiceStart: Date.now(),
                screenStart: newState.streaming ? Date.now() : null
            });
        } else if (oldState.channelId && newState.channelId) { // Mudança de estado (stream, mute, canal)
            // ⚠️ MELHORIA: Garante que só haja atualização se o usuário estiver no rastreamento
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
                    // ✅ CORREÇÃO: Chama calculateTime no contexto do logManager para o tempo de tela
                    // A correção original estava correta, mas garante que screenStart não seja null
                    if (state.screenStart) {
                       logManager.calculateTime(userId, { voiceStart: null, screenStart: state.screenStart }); 
                       logManager.saveVoiceTimeLog();
                    }
                    state.screenStart = null;
                    changed = true;
                }
            }

            if (oldState.channelId !== newState.channelId) { // Mudança de Canal
                // Finaliza o tempo no canal anterior
                // Inclui a checagem de stream que pode ter sido iniciada
                logManager.calculateTime(userId, state); 
                if (state.screenStart) {
                    logManager.calculateTime(userId, { voiceStart: null, screenStart: state.screenStart }); 
                }
                
                // Inicia o tempo no novo canal
                state.voiceStart = Date.now();
                state.screenStart = newState.streaming ? Date.now() : null; // Mantém o estado de stream
                
                changed = true;
                logManager.saveVoiceTimeLog();
            }

            if (changed) {
                logManager.userVoiceStates.set(userId, state);
            }
        }
    }

    // --- Gerenciamento de Comandos ---
    async onMessageCreate(message) {
        if (message.author.bot) return;

        // ⚠️ MELHORIA: Usa o prefixo do comando para filtrar
        const prefix = '!';
        if (!message.content.startsWith(prefix)) return;
        
        const contentArray = message.content.slice(prefix.length).trim().split(/\s+/);
        const command = contentArray[0].toLowerCase();
        const args = contentArray.slice(1); 
        
        // Desestruturação simplificada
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

                // 1. CRIA O NOVO CONTEÚDO no formato M.N
                let moduleNumber = 0;
                let validModules = true;
                
                modules.forEach((moduleBlock) => {
                    const moduleParts = moduleBlock.split(':');
                    if (moduleParts.length < 2) {
                        validModules = false;
                        return;
                    }
                    // Tenta extrair o nome/numero do módulo para fins de debug, mas o número M será o índice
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

                // ATUALIZA AS VARIÁVEIS GLOBAIS (via LogManager)
                this.logManager.CYCLE_CONTENTS = newCycleContents;
                this.logManager.TOTAL_CYCLES = globalTopicCounter;
                
                // 2. SALVA A CONFIGURAÇÃO
                saveConfig.call(this.logManager);
                
                // 3. RESETA O PROGRESSO DE TODOS OS USUÁRIOS (via LogManager)
                this.logManager.cyclesLog = {}; 
                saveCyclesLog.call(this.logManager);
                
                return message.channel.send(`✅ **CRONOGRAMA CRIADO COM SUCESSO!**\nO bot agora possui **${this.logManager.TOTAL_CYCLES} ciclos (tópicos)**, começando em ${this.getFirstCycle()}.\n\n⚠️ **ATENÇÃO:** O progresso de todos os usuários foi **RESETADO** para o Ciclo ${this.getFirstCycle()}.`);

            } else {
                return message.reply("❌ Subcomando desconhecido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`");
            }
        }


        // Verifica se os ciclos foram definidos (Apenas para comandos relacionados a ciclos/ranking)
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
            
            const firstCycle = this.getFirstCycle(); // Obtém o primeiro ciclo para inicialização
            let lastCompleted = cyclesLog[userId].ultimoCicloCompleto;
            let nextCycleKey = lastCompleted ? this.findNextCycle(lastCompleted) : firstCycle;

            let response = `🗓️ **CRONOGRAMA ANUAL DE ${member.displayName.toUpperCase()}**\n`;
            response += `*Você está no ciclo **${nextCycleKey || "Finalizado"}** (${(Object.keys(userCycles).length)} de ${TOTAL_CYCLES}).*\n\n`;

            // Busca de ciclo específico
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
                // ⚠️ CORREÇÃO DE BUG: Força o objeto de opções com 'content' para evitar BitFieldInvalid
                return message.channel.send({ content: response });
            }

            // Exibição dos próximos 3 ciclos na sequência
            const nextCycles = [];
            let currentKey = nextCycleKey;
            
            for (let i = 0; i < 3 && currentKey; i++) {
                const content = CYCLE_CONTENTS[currentKey] || "Conteúdo não definido.";
                const data = userCycles[currentKey] || { status: "NÃO FEITO" };
                nextCycles.push(`• **Ciclo ${currentKey}:** ${content} **[Status: ${data.status}]**`);
                
                currentKey = this.findNextCycle(currentKey); // Encontra o próximo na sequência
            }
            
            if (nextCycles.length > 0) {
                response += `**PRÓXIMOS CICLOS:**\n${nextCycles.join('\n')}`;
            } else {
                response += `✅ Parabéns! Você completou todos os ${TOTAL_CYCLES} ciclos!`;
            }
            
            // ⚠️ CORREÇÃO DE BUG: Força o objeto de opções com 'content' para evitar BitFieldInvalid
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
            
            const firstCycle = this.getFirstCycle(); // Garante que o primeiro ciclo é verificado
            const lastCompleted = userLog.ultimoCicloCompleto;
            const nextExpected = lastCompleted ? this.findNextCycle(lastCompleted) : firstCycle;

            if (userLog.ciclos[cycleKey] && userLog.ciclos[cycleKey].status === "COMPLETO") {
                return message.reply(`✅ O ciclo **${cycleKey}** já foi marcado como completo em ${new Date(userLog.ciclos[cycleKey].timestamp).toLocaleDateString('pt-BR')}.`);
            }
            
            if (cycleKey !== nextExpected) {
                 // ⚠️ MELHORIA: Sugere o ciclo correto
                if (nextExpected) {
                    return message.reply(`⚠️ Você só pode cumprir o próximo ciclo na sequência. O próximo esperado é o **${nextExpected}** (${CYCLE_CONTENTS[nextExpected]}).`);
                } else {
                     return message.reply(`🏆 Você já completou todos os ${TOTAL_CYCLES} ciclos!`);
                }
            }

            const now = Date.now();
            let timeDifferenceMs = null;
            
            // O tempo de conclusão é a diferença entre a conclusão atual e a conclusão anterior.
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

            // ⚠️ CORREÇÃO DE BUG: Força o objeto de opções com 'content' para evitar BitFieldInvalid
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
            
            // ✅ MUDANÇA PRINCIPAL: Processo de Upload Local
            
            const processingMsg = await message.channel.send("🔄 Processando e salvando imagem localmente...");
            
            try {
                const localPath = await this.fileUploader.downloadAndSave(
                    attachment, 
                    categoryArg, // Usar a sigla da categoria (f, q, m) no nome do arquivo
                    nextQuestionNumber
                );

                await processingMsg.delete(); // Remove a mensagem de processamento

                if (!localPath) {
                    return message.reply(`⚠️ Questão de ${categoryName} não registrada. **Falha ao salvar a imagem localmente**. Verifique as permissões de pasta ou espaço em disco.`);
                }

                const newEntry = {
                    userId: userId,
                    username: message.author.tag,
                    questionNumber: nextQuestionNumber,
                    // ✅ SALVA O CAMINHO LOCAL!
                    attachmentUrl: localPath, 
                    category: categoryArg, 
                    categoryName: categoryName, 
                    timestamp: new Date().toISOString(),
                };

                questionsLog.push(newEntry);
                saveQuestionsLog.call(this.logManager);
                
                // O bot responderá enviando a imagem que acabou de salvar
                const responseContent = `✅ **Questão ${nextQuestionNumber} (${categoryName})** registrada por <@${userId}>. (Salvamento Local)`;
                
                const sendOptions = { 
                    content: responseContent, 
                    files: [localPath], 
                };

                // Condiciona a flag se houver arquivo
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
            
            // MODO 2: Detalhe do Usuário
            if (args.length > 0) {
                const targetArgument = args.join(' '); 
                // Tenta encontrar o membro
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
                    
                    const filesToSend = [];
                    const questionLinks = [];
                    let missingFilesCount = 0; // Contador de arquivos não encontrados
                    
                    userHistory.sort((a, b) => a.questionNumber - b.questionNumber).forEach((question, index) => {
                        const catDisplay = question.categoryName ? `(${question.categoryName.split(' ')[0]})` : "";
                        const filePath = question.attachmentUrl;
                        
                        let fileStatus = "Disponível";
                        const fileName = filePath ? filePath.split('/').pop() : "Arquivo indisponível";

                        // ✅ ALTERAÇÃO: Verifica se o arquivo existe (máximo 10)
                        if (index < 10 && filePath) {
                            if (fs.existsSync(filePath)) {
                                filesToSend.push(filePath);
                            } else {
                                // ⚠️ Arquivo não encontrado - IGNORE-O, mas registre o erro
                                console.warn(`[RANKING] Arquivo não encontrado para o usuário ${targetUserId}: ${filePath}`);
                                missingFilesCount++;
                                fileStatus = "ARQUIVO PERDIDO (Ignorado)";
                            }
                        } else if (!filePath) {
                            fileStatus = "URL AUSENTE";
                        }
                        
                        questionLinks.push(`• **[Questão ${question.questionNumber} ${catDisplay}]** Status: ${fileStatus}`);
                    });

                    // Lista as questões
                    detailMessage += questionLinks.join('\n');
                    
                    if (missingFilesCount > 0) {
                         // ✅ MENSAGEM DE AVISO: Exibe no chat o aviso sobre arquivos perdidos
                         detailMessage += `\n\n⚠️ **ATENÇÃO:** ${missingFilesCount} arquivo(s) de imagem foram ignorados pois **não foram encontrados no caminho de salvamento local**.`;
                    }
                    
                    // Envia a mensagem de detalhes e, se houver arquivos, envia os primeiros 10
                    const sendOptions = { 
                        content: detailMessage, 
                        files: filesToSend.length > 0 ? filesToSend : [],
                    };
                    
                    // Condiciona a flag se houver arquivos para enviar
                    if (filesToSend.length > 0) {
                        sendOptions.flags = [MessageFlags.SuppressAttachmentEmbeds];
                    } else {
                         // Se não houver arquivos (mas tem histórico), suprime o embed para não dar BitFieldInvalid
                         sendOptions.flags = [MessageFlags.SuppressEmbeds]; 
                    }

                    await message.channel.send(sendOptions);
                    
                    return; // Retorna após enviar a mensagem detalhada
                } else {
                    detailMessage += "Nenhuma questão registrada.\n";
                }
                
                // ✅ CORREÇÃO DE BUG: Força o objeto de opções com 'content' para evitar BitFieldInvalid.
                return message.channel.send({ content: detailMessage, flags: [MessageFlags.SuppressEmbeds] });
            }

            // MODO 1: Placar Geral (Ranking principal)
            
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
                 // ⚠️ CORREÇÃO DE BUG: Força o objeto de opções com 'content' para evitar BitFieldInvalid
                return message.channel.send({ content: "Nenhum dado registrado ainda!" }); 
            }

            let rankingMessage = "🏆 **PLACAR GERAL DE QUESTÕES** 🏆\n\n";

            // RANKING DE QUESTÕES
            for (let i = 0; i < rankingArray.length; i++) {
                const [userId, data] = rankingArray[i];

                // ⚠️ MELHORIA: Usa try/catch para garantir que o loop não quebre se o fetch falhar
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

            // RANKING DE TEMPO DE TELA
            if (Object.keys(voiceTimeLog).length > 0) {
                rankingMessage += "\n--- RANKING DE TEMPO DE TELA ---\n";
                
                const screenRanking = Object.entries(voiceTimeLog)
                    .filter(([, data]) => data.totalScreenTimeMs > 0)
                    .sort(([, dataA], [, dataB]) => dataB.totalScreenTimeMs - dataA.totalScreenTimeMs);

                if (screenRanking.length > 0) {
                    for (let i = 0; i < screenRanking.length; i++) {
                        const [userId, data] = screenRanking[i];
                        
                        // ⚠️ MELHORIA: Usa try/catch para garantir que o loop não quebre se o fetch falhar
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
            
            // ⚠️ CORREÇÃO DE BUG: Força o objeto de opções com 'content' para evitar BitFieldInvalid
            return message.channel.send({ content: rankingMessage });
        }
    }
}

module.exports = BotClient;