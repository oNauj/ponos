const { SlashCommandBuilder } = require('discord.js');
const db = require('../../lib/db');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('resgatar')
        .setDescription('Usa seus pontos para resgatar uma recompensa.')
        .addStringOption(option => 
            option.setName('id_recompensa')
            .setDescription('O ID da recompensa que você quer resgatar.')
            .setRequired(true)), // Você pode usar Autocomplete aqui
    async execute(interaction) {
        const users = db.read('users');
        const rewards = db.read('rewards');
        const userId = interaction.user.id;
        const rewardId = interaction.options.getString('id_recompensa');

        const user = users[userId];
        const reward = rewards.find(r => r.id === rewardId);

        if (!user || !user.isParticipant) {
            return interaction.reply({ content: 'Você não está participando do desafio.', ephemeral: true });
        }
        if (!reward) {
            return interaction.reply({ content: 'Essa recompensa não existe.', ephemeral: true });
        }
        if (user.points < reward.cost) {
            return interaction.reply({ content: `Você não tem pontos suficientes! Você precisa de ${reward.cost} pontos (você tem ${user.points}).`, ephemeral: true });
        }

        // Debita os pontos
        user.points -= reward.cost;
        db.write('users', users);
        
        // AQUI: Adicione a lógica para ENTREGAR a recompensa
        // Ex: Dar um cargo para o usuário
        // await interaction.member.roles.add('ID_DO_CARGO');

        await interaction.reply({ content: `Parabéns! Você resgatou a recompensa: **${reward.name}**! Seus pontos restantes: ${user.points}.`, ephemeral: true });
    },
};