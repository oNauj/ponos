const Utils = require('../../classes/Utils');

module.exports = {
    name: 'ciclo',
    async execute(message, args, client) {
        const member = message.member;
        if (!member || !member.permissions.has('ADMINISTRATOR')) {
            return message.reply('❌ Você precisa ser **Administrador** para usar o comando de configuração `!ciclo`.');
        }

        const subcommand = args[0] ? args[0].toLowerCase() : null;
        const rawContent = args.slice(1).join(' ').trim();

        if (subcommand === 'criar') {
            if (rawContent.length === 0) {
                return message.reply('❌ Formato inválido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`');
            }

            const modules = rawContent.split('|').map(s => s.trim()).filter(s => s.length > 0);
            const newCycleContents = {};
            let globalTopicCounter = 0;

            if (modules.length === 0) {
                return message.reply('❌ Formato inválido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`');
            }

            let moduleNumber = 0;
            let validModules = true;
            modules.forEach((moduleBlock) => {
                const moduleParts = moduleBlock.split(':');
                if (moduleParts.length < 2) { validModules = false; return; }
                moduleNumber++;
                const topics = moduleParts.slice(1).join(':').split(',').map(s => s.trim()).filter(s => s.length > 0);
                topics.forEach((topicName, nIndex) => {
                    const cycleKey = `${moduleNumber}.${nIndex + 1}`;
                    newCycleContents[cycleKey] = topicName;
                    globalTopicCounter++;
                });
            });

            if (!validModules) {
                return message.reply('❌ Erro de sintaxe: Um ou mais módulos não seguem o formato `MÓDULO X: cont1, cont2`.');
            }

            const logManager = client.logManager;
            logManager.CYCLE_CONTENTS = newCycleContents;
            logManager.TOTAL_CYCLES = globalTopicCounter;
            logManager.saveConfig();

            logManager.cyclesLog = {};
            logManager.saveCyclesLog();

            return message.channel.send(`✅ **CRONOGRAMA CRIADO COM SUCESSO!**\nO bot agora possui **${logManager.TOTAL_CYCLES} ciclos (tópicos)**, começando em ${client.getFirstCycle()}.\n\n⚠️ **ATENÇÃO:** O progresso de todos os usuários foi **RESETADO**.`);
        }

        return message.reply('❌ Subcomando desconhecido. Use: `!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, cont4`');
    }
};
