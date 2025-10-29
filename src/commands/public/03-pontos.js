const { SlashCommandBuilder } = require('discord.js');
const db = require('../../lib/db');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('pontos')
        .setDescription('Verifica sua pontuação atual no desafio.'),
    async execute(interaction) {
        const users = db.read('users');
        const user = users[interaction.user.id];

        if (!user || !user.isParticipant) {
            return interaction.reply({ content: 'Você não está participando do desafio. Use `/participar`.', ephemeral: true });
        }

        const points = user.points || 0;
        await interaction.reply({ content: `Você tem **${points} pontos**!`, ephemeral: true });
    },
};