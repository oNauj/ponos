const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const db = require('../../lib/db');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('participar')
        .setDescription('Aceita participar do desafio diário de To-Do!'),
    async execute(interaction) {
        const users = db.read('users');
        const userId = interaction.user.id;
        const today = new Date().toISOString().split('T')[0];

        if (users[userId] && users[userId].isParticipant) {
            return interaction.reply({ content: 'Você já está participando!', ephemeral: true });
        }

        users[userId] = {
            points: 0,
            isParticipant: true,
            daily: {
                date: today,
                completed: []
            }
        };
        db.write('users', users);
        
        const embed = new EmbedBuilder()
            .setColor('Green')
            .setTitle('Bem-vindo(a) ao Desafio! ✅')
            .setDescription('Você agora está participando do desafio de tarefas diárias!\n\n- Todo dia à meia-noite, você receberá uma nova lista.\n- Use `/todo` para ver e completar suas tarefas.\n- Se não completar nenhuma tarefa no dia, você perderá pontos!\n\nBoa sorte!')
            .setFooter({ text: `Use /pontos para ver sua pontuação.`});

        await interaction.reply({ embeds: [embed], ephemeral: true });
    },
};
// Crie também um /sair para o usuário poder parar de participar