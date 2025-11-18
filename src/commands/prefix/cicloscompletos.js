const Utils = require('../../classes/Utils');

module.exports = {
    name: 'cicloscompletos',
    async execute(message, args, client) {
        const userId = message.author.id;
        const member = message.member;
        const logManager = client.logManager;
        const cyclesLog = logManager.cyclesLog;
        const TOTAL_CYCLES = logManager.TOTAL_CYCLES;

        if (!cyclesLog[userId] || !cyclesLog[userId].ciclos) {
            return message.reply('Você ainda não completou nenhum ciclo!');
        }

        const completedCycles = Object.entries(cyclesLog[userId].ciclos)
            .filter(([, data]) => data.status === 'COMPLETO');

        const sortedCompletedCycles = completedCycles.map(([num]) => num).sort((a, b) => {
            const [aM, aN] = a.split('.').map(Number);
            const [bM, bN] = b.split('.').map(Number);
            if (aM !== bM) return aM - bM; return aN - bN;
        }).map(num => [num, cyclesLog[userId].ciclos[num]]);

        if (sortedCompletedCycles.length === 0) return message.reply('Você ainda não completou nenhum ciclo!');

        let response = `✅ **CICLOS CONCLUÍDOS POR ${member.displayName.toUpperCase()}** (${sortedCompletedCycles.length} de ${TOTAL_CYCLES}):\n\n`;

        for (const [num, data] of sortedCompletedCycles) {
            const timeTaken = Utils.formatTime(data.tempoParaConclusaoMs);
            const date = new Date(data.timestamp).toLocaleDateString('pt-BR');
            response += `• **Ciclo ${num}:** ${data.conteudo}\n  └ *Concluído em: ${date} / Tempo: ${timeTaken}*\n`;
        }

        return message.channel.send({ content: response });
    }
};
