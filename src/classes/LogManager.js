const fs = require("fs");
const path = require("path");

class LogManager {
    constructor() {
        // --- MAPA DE CATEGORIAS DE QUESTÕES ---
        this.CATEGORY_MAP = {
            'f': 'Física ⚛️',
            'q': 'Química 🧪',
            'm': 'Matemática 🧮'
        };
        this.VALID_CATEGORIES = Object.keys(this.CATEGORY_MAP);

        // --- CAMINHOS DOS ARQUIVOS DE LOG ---
        this.configPath = path.resolve(__dirname, '../../config_log.json');
        this.questionsLogPath = path.resolve(__dirname, '../../questions_log.json');
        this.voiceTimePath = path.resolve(__dirname, '../../voice_time.json');
        this.cyclesLogPath = path.resolve(__dirname, '../../cycles_log.json');

        // --- VARIÁVEIS DE ESTADO (Carregadas) ---
        this.botConfig = { cycleContents: {} };
        this.CYCLE_CONTENTS = {}; 
        this.questionsLog = [];
        this.voiceTimeLog = {}; 
        this.cyclesLog = {}; 
        this.TOTAL_CYCLES = 0;
        
        // Rastreamento em memória para o tempo de voz/tela
        this.userVoiceStates = new Map(); 
        
        // URL interna do Discord (ex: webhook ou endpoint usado internamente)
        // Agora armazenamos em memória e persistimos em `config_log.json` quando atualizado.
        this.discordWebhookUrl = null;
    }

    // --- MÉTODOS DE CARREGAMENTO ---

    reloadLog(filePath, logName) {
        // Mudado o log de [WATCHER] para [LOG_MANAGER] já que não é mais um watcher contínuo
        console.log(`[LOG_MANAGER] Recarregando ${filePath}...`);
        try {
            const data = fs.readFileSync(filePath, "utf8");
            const parsed = JSON.parse(data);
            
            if (logName === 'config') {
                this.botConfig = parsed;
                this.CYCLE_CONTENTS = this.botConfig.cycleContents || {};
                this.TOTAL_CYCLES = Object.keys(this.CYCLE_CONTENTS).length; 
                // Carrega a URL do Discord, se estiver na configuração
                this.discordWebhookUrl = this.botConfig.discordWebhookUrl || null;
            } else if (logName === 'questions') {
                this.questionsLog = parsed;
            } else if (logName === 'voice') {
                this.voiceTimeLog = parsed;
            } else if (logName === 'cycles') {
                this.cyclesLog = parsed;
            }
            console.log(`[LOG_MANAGER] ${filePath.split('/').pop()} recarregado. Total de Ciclos: ${this.TOTAL_CYCLES}`);
        } catch (e) {
            console.error(`[LOG_MANAGER] Erro ao recarregar ${filePath.split('/').pop()}:`, e.message);
            // Garante estado inicial em caso de erro
            if (logName === 'config') { this.botConfig = { cycleContents: {} }; this.CYCLE_CONTENTS = {}; this.TOTAL_CYCLES = 0; }
            if (logName === 'questions') { this.questionsLog = []; }
            if (logName === 'voice') { this.voiceTimeLog = {}; }
            if (logName === 'cycles') { this.cyclesLog = {}; }
        }
    }

    /**
     * Carrega todos os arquivos de log na inicialização. Substitui watchFiles().
     * A partir de agora, o bot depende apenas das funções saveXxxLog() para persistir dados.
     */
    loadFiles() {
        const paths = [
            { path: this.configPath, name: 'config' },
            { path: this.questionsLogPath, name: 'questions' },
            { path: this.voiceTimePath, name: 'voice' },
            { path: this.cyclesLogPath, name: 'cycles' },
        ];

        // Tenta carregar ou cria o arquivo se não existir
        paths.forEach(({ path, name }) => {
            if (fs.existsSync(path)) {
                this.reloadLog(path, name);
            } else {
                // Cria o arquivo com conteúdo inicial baseado no tipo de log
                this[`save${name.charAt(0).toUpperCase() + name.slice(1)}Log`]();
                this.reloadLog(path, name);
            }
        });
        
        // 🛑 REMOVIDO: Toda a lógica de fs.watchFile para economizar memória e CPU.
    }

    // --- MÉTODOS DE SALVAMENTO ---

    saveConfig() {
        try {
            this.botConfig.cycleContents = this.CYCLE_CONTENTS;
            // Garante que o bot está salvando a contagem de ciclos na configuração.
            this.botConfig.totalCycles = this.TOTAL_CYCLES; 
            // Persiste a URL do Discord internamente
            if (this.discordWebhookUrl) this.botConfig.discordWebhookUrl = this.discordWebhookUrl;
            else delete this.botConfig.discordWebhookUrl;
            fs.writeFileSync(this.configPath, JSON.stringify(this.botConfig, null, 2));
        } catch (e) { console.error("Erro ao salvar config_log.json:", e); }
    }

    // --- Gerenciamento da URL do Discord (interno) ---
    setDiscordWebhookUrl(url) {
        this.discordWebhookUrl = url || null;
        // Salva imediatamente para persistência
        this.saveConfig();
    }

    getDiscordWebhookUrl() {
        return this.discordWebhookUrl;
    }

    saveQuestionsLog() {
        try { fs.writeFileSync(this.questionsLogPath, JSON.stringify(this.questionsLog, null, 2)); } catch (e) { console.error("Erro ao salvar questions_log.json:", e); }
    }

    saveVoiceTimeLog() {
        try {
            // A lógica de cálculo final do tempo de voz para os usuários ATIVOS é feita ANTES de salvar.
            this.userVoiceStates.forEach((state, userId) => { 
                this.calculateTime(userId, state, true); // true para isSavingAll
            });
            fs.writeFileSync(this.voiceTimePath, JSON.stringify(this.voiceTimeLog, null, 2));
        } catch (e) { console.error("Erro ao salvar voice_time.json:", e); }
    }

    saveCyclesLog() {
        try {
            fs.writeFileSync(this.cyclesLogPath, JSON.stringify(this.cyclesLog, null, 2));
        } catch (e) { console.error("Erro ao salvar cycles_log.json:", e); }
    }

    // --- LÓGICA DE TEMPO DE VOZ ---

    /**
      * Calcula o tempo de voz/tela gasto e atualiza os logs.
      * @param {string} userId - ID do usuário.
      * @param {object} oldState - Estado anterior com voiceStart/screenStart.
      * @param {boolean} isSavingAll - Se é o loop de salvamento final (deve reiniciar o start time).
      */
    calculateTime(userId, oldState, isSavingAll = false) {
        const now = Date.now();
        // Garante que o estado seja recuperável mesmo se for null
        let userState = this.userVoiceStates.get(userId) || { voiceStart: null, screenStart: null };
        
        if (!this.voiceTimeLog[userId]) {
            this.voiceTimeLog[userId] = { totalScreenTimeMs: 0, totalVoiceTimeMs: 0 };
        }
        
        if (oldState.voiceStart) {
            const timeSpent = now - oldState.voiceStart;
            this.voiceTimeLog[userId].totalVoiceTimeMs += timeSpent;
            userState.voiceStart = isSavingAll ? now : null; 
        }

        if (oldState.screenStart) {
            const timeSpent = now - oldState.screenStart;
            this.voiceTimeLog[userId].totalScreenTimeMs += timeSpent;
            userState.screenStart = isSavingAll ? now : null; 
        }
        
        // Atualiza o Map apenas se não for o loop de salvamento
        if (!isSavingAll) {
             this.userVoiceStates.set(userId, userState);
        }
    }
}

module.exports = LogManager;