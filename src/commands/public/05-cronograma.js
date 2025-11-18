const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('cronograma')
    .setDescription('Exibe seu cronograma e próximos ciclos (opcional: M.N para detalhes)')
    .addStringOption(option =>
      option.setName('ciclo')
        .setDescription('Mostra detalhes do ciclo no formato M.N')
        .setRequired(false)
    ),
  async execute(interaction, client) {
    const cycleArg = interaction.options.getString('ciclo');
    const userId = interaction.user.id;
    const member = interaction.member;
    const logManager = client.logManager;
    const { CYCLE_CONTENTS, TOTAL_CYCLES, cyclesLog } = logManager;

    if (!cyclesLog[userId]) {
      cyclesLog[userId] = { ciclos: {}, ultimoCicloCompleto: null };
    }

    const userCycles = cyclesLog[userId].ciclos;
    const firstCycle = client.getFirstCycle();
    let lastCompleted = cyclesLog[userId].ultimoCicloCompleto;
    let nextCycleKey = lastCompleted ? client.findNextCycle(lastCompleted) : firstCycle;

    let response = `🗓️ **CRONOGRAMA ANUAL DE ${member.displayName.toUpperCase()}**\n`;
    response += `*Você está no ciclo **${nextCycleKey || 'Finalizado'}** (${(Object.keys(userCycles).length)} de ${TOTAL_CYCLES}).*\n\n`;

    if (cycleArg) {
      const cycleKey = cycleArg.trim();
      if (!cycleKey.match(/^\d+\.\d+$/) || !CYCLE_CONTENTS[cycleKey]) {
        return interaction.reply({ content: `❌ O ciclo **${cycleKey}** é inválido ou não existe no cronograma. Use o formato **M.N**.`, ephemeral: true });
      }
      const content = CYCLE_CONTENTS[cycleKey];
      const data = userCycles[cycleKey] || { status: 'NÃO FEITO', tempoParaConclusaoMs: null };
      const timeTaken = require('../../classes/Utils').formatTime(data.tempoParaConclusaoMs);

      response = `** CICLO ${cycleKey} **\n`;
      response += `**Conteúdo:** ${content}\n`;
      response += `**Status:** ${data.status}\n`;
      if (data.status === 'COMPLETO') {
        response += `**Concluído em:** ${new Date(data.timestamp).toLocaleDateString('pt-BR')} ${new Date(data.timestamp).toLocaleTimeString('pt-BR')}\n`;
        response += `**Tempo de Conclusão (diferença):** ${timeTaken}`;
      }
      return interaction.reply({ content: response });
    }

    const nextCycles = [];
    let currentKey = nextCycleKey;
    for (let i = 0; i < 3 && currentKey; i++) {
      const content = CYCLE_CONTENTS[currentKey] || 'Conteúdo não definido.';
      const data = userCycles[currentKey] || { status: 'NÃO FEITO' };
      nextCycles.push(`• **Ciclo ${currentKey}:** ${content} **[Status: ${data.status}]**`);
      currentKey = client.findNextCycle(currentKey);
    }

    if (nextCycles.length > 0) response += `**PRÓXIMOS CICLOS:**\n${nextCycles.join('\n')}`;
    else response += `✅ Parabéns! Você completou todos os ${TOTAL_CYCLES} ciclos!`;

    return interaction.reply({ content: response });
  }
};
