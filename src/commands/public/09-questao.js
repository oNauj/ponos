const { SlashCommandBuilder } = require('discord.js');
const fs = require('fs');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('questao')
    .setDescription('Registra uma questão. Use image_url ou envie imagem com !questao para anexos')
    .addStringOption(opt => opt.setName('categoria').setDescription('Categoria: f,q,m').setRequired(true))
    .addStringOption(opt => opt.setName('image_url').setDescription('URL da imagem (opcional)')),
  async execute(interaction, client) {
    const categoryArg = interaction.options.getString('categoria')?.toLowerCase();
    const imageUrl = interaction.options.getString('image_url');
    const VALID_CATEGORIES = ['f','q','m'];

    if (!VALID_CATEGORIES.includes(categoryArg)) {
      return interaction.reply({ content: '❌ Categoria inválida. Use: f (Física), q (Química), m (Matemática).', ephemeral: true });
    }

    // Se image_url for fornecida, registramos. Caso contrário, orientamos uso do comando prefix para anexos
    if (!imageUrl) {
      return interaction.reply({ content: 'Por favor, envie a imagem junto com o comando usando `!questao` ou informe a opção `image_url` neste comando.', ephemeral: true });
    }

    // Salva como entrada de questão com URL
    const logManager = client.logManager;
    const questionsLog = logManager.questionsLog;
    const nextQuestionNumber = questionsLog.filter(l => l.userId === interaction.user.id).length + 1;

    const newEntry = {
      userId: interaction.user.id,
      username: interaction.user.tag,
      questionNumber: nextQuestionNumber,
      attachmentUrl: imageUrl,
      category: categoryArg,
      categoryName: categoryArg === 'f' ? 'Física' : categoryArg === 'q' ? 'Química' : 'Matemática',
      timestamp: new Date().toISOString(),
    };

    questionsLog.push(newEntry);
    logManager.saveQuestionsLog();

    return interaction.reply({ content: `✅ **Questão ${nextQuestionNumber} (${newEntry.categoryName})** registrada por <@${interaction.user.id}>.`, ephemeral: true });
  }
};
