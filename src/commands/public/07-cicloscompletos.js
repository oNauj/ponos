const { SlashCommandBuilder } = require('discord.js');
const Utils = require('../../classes/Utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('cicloscompletos')
    .setDescription('Lista os ciclos que você completou'),
  async execute(interaction, client) {
    const userId = interaction.user.id;
    const member = interaction.member;
    const logManager = client.logManager;
    const cyclesLog = logManager.cyclesLog;
    const TOTAL_CYCLES = logManager.TOTAL_CYCLES;

    if (!cyclesLog[userId] || !cyclesLog[userId].ciclos) {
      return interaction.reply({ content: 'Você ainda não completou nenhum ciclo!', ephemeral: true });
    }

    const completedCycles = Object.entries(cyclesLog[userId].ciclos).filter(([, data]) => data.status === 'COMPLETO');
    const sortedCompletedCycles = completedCycles.map(([num]) => num).sort((a, b) => {
      const [aM, aN] = a.split('.').map(Number);
      const [bM, bN] = b.split('.').map(Number);
      if (aM !== bM) return aM - bM; return aN - bN;
    }).map(num => [num, cyclesLog[userId].ciclos[num]]);

    if (sortedCompletedCycles.length === 0) return interaction.reply({ content: 'Você ainda não completou nenhum ciclo!', ephemeral: true });

    let response = `✅ **CICLOS CONCLUÍDOS POR ${member.displayName.toUpperCase()}** (${sortedCompletedCycles.length} de ${TOTAL_CYCLES}):\n\n`;

    for (const [num, data] of sortedCompletedCycles) {
      const timeTaken = Utils.formatTime(data.tempoParaConclusaoMs);
      const date = new Date(data.timestamp).toLocaleDateString('pt-BR');
      response += `• **Ciclo ${num}:** ${data.conteudo}\n  └ *Concluído em: ${date} / Tempo: ${timeTaken}*\n`;
    }

    return interaction.reply({ content: response });
  }
};
