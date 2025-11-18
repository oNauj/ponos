const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ciclo')
    .setDescription('Configura o cronograma de ciclos (admin)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(sub =>
      sub.setName('criar')
        .setDescription('Cria um novo cronograma a partir de texto formatado')
        .addStringOption(opt => opt.setName('conteudo').setDescription('Formato: MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3,...').setRequired(true))
    ),
  async execute(interaction, client) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'criar') {
      const rawContent = interaction.options.getString('conteudo');
      if (!rawContent || rawContent.trim().length === 0) return interaction.reply({ content: '❌ Formato inválido.', ephemeral: true });

      const modules = rawContent.split('|').map(s => s.trim()).filter(s => s.length > 0);
      const newCycleContents = {};
      let globalTopicCounter = 0;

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

      if (!validModules) return interaction.reply({ content: '❌ Erro de sintaxe: verifique o formato.', ephemeral: true });

      const logManager = client.logManager;
      logManager.CYCLE_CONTENTS = newCycleContents;
      logManager.TOTAL_CYCLES = globalTopicCounter;
      logManager.saveConfig();

      logManager.cyclesLog = {};
      logManager.saveCyclesLog();

      return interaction.reply({ content: `✅ **CRONOGRAMA CRIADO COM SUCESSO!**\nO bot agora possui **${logManager.TOTAL_CYCLES} ciclos (tópicos)**, começando em ${client.getFirstCycle()}.\n\n⚠️ **ATENÇÃO:** O progresso de todos os usuários foi **RESETADO**.` });
    }
    return interaction.reply({ content: '❌ Subcomando desconhecido.', ephemeral: true });
  }
};
