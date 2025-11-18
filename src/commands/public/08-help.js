const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Exibe a lista de comandos do bot'),
  async execute(interaction) {
    const helpMessage =
      "📋 **LISTA DE COMANDOS DO BOT**\n\n" +
      "**⚙️ Configuração (Admin)**\n" +
      `• **/ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, ...**\n` +
      "  → Define o cronograma em ciclos **M.N** e **reseta o progresso** (somente Administradores).\n\n" +
      "**🎯 Desafio Diário (To-Do Gamificado)**\n" +
      "  → Use os comandos de barra para estas funções:\n" +
      "  → **/configurarcanal**, **/adicionartarefa**, **/participar**, **/todo**, **/pontos**, **/resgatar**.\n\n" +
      "**🗓️ Gerenciamento de Cronograma (Ciclos M.N)**\n" +
      `• **/cronograma** [M.N]\n` +
      "  → Exibe seu progresso e os próximos ciclos.\n" +
      `• **/cumpri <M.N>**\n` +
      "  → Marca o próximo ciclo na sequência como **COMPLETO**.\n" +
      `• **/cicloscompletos**\n` +
      "  → Lista todos os ciclos que você já concluiu, com as datas e tempo de conclusão.\n\n" +
      "**✅ Registro de Questões**\n" +
      `• **/questao <categoria> [image_url]**\n` +
      "  → Use uma URL de imagem ou continue usando `!questao` para enviar anexos.\n\n" +
      "**🏆 Ranking**\n" +
      `• **/ranking [usuario]**\n` +
      "  → Exibe placares gerais ou histórico de um usuário.\n\n" +
      "**🛠 Outros Comandos**\n" +
      `• **/help**\n` +
      "  → Exibe esta lista.";

    return interaction.reply({ content: helpMessage });
  }
};
