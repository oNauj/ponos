const { SlashCommandBuilder } = require('discord.js');
const Utils = require('../../classes/Utils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('cumpri')
    .setDescription('Marca um ciclo como completo (no formato M.N)')
    .addStringOption(opt => opt.setName('ciclo').setDescription('Número do ciclo M.N').setRequired(true)),
  async execute(interaction, client) {
    const cycleKey = interaction.options.getString('ciclo');
    const userId = interaction.user.id;
    const member = interaction.member;
    const logManager = client.logManager;
    const { CYCLE_CONTENTS, cyclesLog } = logManager;

    if (!cycleKey || !cycleKey.match(/^\d+\.\d+$/)) {
      return interaction.reply({ content: '❌ Você precisa especificar o **número do ciclo** no formato **M.N** que você concluiu. Ex: `/cumpri 1.3`', ephemeral: true });
    }

    const cycleContent = CYCLE_CONTENTS[cycleKey];
    if (!cycleContent) return interaction.reply({ content: `❌ O ciclo **${cycleKey}** não está definido no cronograma.`, ephemeral: true });

    if (!cyclesLog[userId]) cyclesLog[userId] = { ciclos: {}, ultimoCicloCompleto: null };
    let userLog = cyclesLog[userId];

    const firstCycle = client.getFirstCycle();
    const lastCompleted = userLog.ultimoCicloCompleto;
    const nextExpected = lastCompleted ? client.findNextCycle(lastCompleted) : firstCycle;

    if (userLog.ciclos[cycleKey] && userLog.ciclos[cycleKey].status === 'COMPLETO') {
      return interaction.reply({ content: `✅ O ciclo **${cycleKey}** já foi marcado como completo em ${new Date(userLog.ciclos[cycleKey].timestamp).toLocaleDateString('pt-BR')}.`, ephemeral: true });
    }

    if (cycleKey !== nextExpected) {
      if (nextExpected) return interaction.reply({ content: `⚠️ Você só pode cumprir o próximo ciclo na sequência. O próximo esperado é o **${nextExpected}** (${CYCLE_CONTENTS[nextExpected]}).`, ephemeral: true });
      else return interaction.reply({ content: `🏆 Você já completou todos os ${logManager.TOTAL_CYCLES} ciclos!`, ephemeral: true });
    }

    const now = Date.now();
    let timeDifferenceMs = null;
    if (lastCompleted && userLog.ciclos[lastCompleted] && userLog.ciclos[lastCompleted].timestamp) {
      const lastCycleTimestamp = new Date(userLog.ciclos[lastCompleted].timestamp).getTime();
      timeDifferenceMs = now - lastCycleTimestamp;
    }

    userLog.ciclos[cycleKey] = {
      conteudo: cycleContent,
      status: 'COMPLETO',
      timestamp: new Date().toISOString(),
      tempoParaConclusaoMs: timeDifferenceMs
    };
    userLog.ultimoCicloCompleto = cycleKey;

    logManager.saveCyclesLog();

    const nextObjectiveKey = client.findNextCycle(cycleKey);
    let response = `🎉 Parabéns, **${member.displayName}**! O ciclo **${cycleKey}** (${cycleContent}) foi marcado como **COMPLETO**!\n\n`;
    if (timeDifferenceMs !== null) response += `⏱️ Você levou **${Utils.formatTime(timeDifferenceMs)}** para concluir este ciclo (contando a partir da conclusão do ciclo ${lastCompleted}).\n`;
    else response += '*Este é o primeiro ciclo que você conclui, o tempo não foi calculado.*\n';

    if (nextObjectiveKey) response += `\n➡️ Seu próximo objetivo é o **Ciclo ${nextObjectiveKey}: ${CYCLE_CONTENTS[nextObjectiveKey]}**!`;
    else response += `\n🏆 **Você completou o cronograma inteiro!**`;

    return interaction.reply({ content: response });
  }
};
