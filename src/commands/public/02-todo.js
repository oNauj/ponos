const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const db = require('../../lib/db');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('todo')
        .setDescription('Mostra sua lista de tarefas diárias para completar.'),
    async execute(interaction) {
        const users = db.read('users');
        const tasks = db.read('tasks');
        const userId = interaction.user.id;
        const today = new Date().toISOString().split('T')[0];

        if (!users[userId] || !users[userId].isParticipant) {
            return interaction.reply({ content: 'Você precisa estar participando do desafio. Use `/participar` primeiro.', ephemeral: true });
        }

        if (tasks.length === 0) {
            return interaction.reply({ content: 'Nenhuma tarefa diária foi configurada pelo administrador ainda.', ephemeral: true });
        }
        
        const user = users[userId];
        
        // Garante que o usuário está no dia certo
        if (!user.daily || user.daily.date !== today) {
             user.daily = { date: today, completed: [] };
             db.write('users', users);
        }

        const embed = new EmbedBuilder()
            .setColor('#5865F2')
            .setTitle(`Lista To-Do de ${interaction.user.username}`)
            .setDescription('Complete as tarefas abaixo para ganhar pontos!')
            .setTimestamp();
        
        const rows = []; // Vamos agrupar os botões

        tasks.forEach(task => {
            const isCompleted = user.daily.completed.includes(task.id);
            
            // Adiciona a tarefa ao embed
            embed.addFields({
                name: `${isCompleted ? '✅' : '⬜️'} ${task.text} (+${task.points} pontos)`,
                value: isCompleted ? 'Completa!' : 'Pendente',
                inline: true
            });

            // Cria o botão
            const button = new ButtonBuilder()
                .setCustomId(`complete_task:${task.id}`)
                .setLabel(isCompleted ? 'Completo' : `Completar (+${task.points})`)
                .setStyle(isCompleted ? ButtonStyle.Success : ButtonStyle.Primary)
                .setDisabled(isCompleted);
            
            // Adiciona o botão a uma ActionRow (máximo de 5 botões por linha)
            // Este código simples coloca um botão por linha
            rows.push(new ActionRowBuilder().addComponents(button));
        });

        await interaction.reply({ embeds: [embed], components: rows, ephemeral: true });
    },
};