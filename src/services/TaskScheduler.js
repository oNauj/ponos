// src/services/TaskScheduler.js
const cron = require('node-cron');
const db = require('../lib/db');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

class TaskScheduler {
    constructor(client) {
        this.client = client;
    }

    start() {
        // Roda todo dia à meia-noite (00:00)
        // (Formato cron: 'minuto hora dia-do-mes mes dia-da-semana')
        cron.schedule('0 0 * * *', () => {
            console.log('[CRON] Executando tarefas diárias de reset e postagem...');
            this.resetDailyTasks();
            this.postDailyMessage();
        }, {
            timezone: "America/Sao_Paulo" // Defina seu fuso horário!
        });
    }

    // 1. Reseta os pontos e tarefas de ontem
    resetDailyTasks() {
        const users = db.read('users');
        const today = new Date().toISOString().split('T')[0]; // Formato YYYY-MM-DD

        for (const userId in users) {
            const user = users[userId];
            if (!user.isParticipant) continue;

            const daily = user.daily || { completed: [] };

            // Penalidade: Se não completou NENHUMA tarefa no dia anterior
            if (daily.completed.length === 0 && daily.date !== today) {
                user.points = Math.max(0, user.points - 10); // Perde 10 pontos (mínimo 0)
            }

            // Reseta para o novo dia
            user.daily = {
                date: today,
                completed: [], // Zera a lista de tarefas completas
            };
        }
        db.write('users', users);
        console.log('[CRON] Pontos e tarefas diárias resetados.');
    }

    // 2. Posta a mensagem no canal configurado
    async postDailyMessage() {
        const config = db.read('config');
        if (!config.postChannelId) {
            console.warn('[CRON] Canal de postagem não configurado. Pulando postagem diária.');
            return;
        }

        try {
            const channel = await this.client.channels.fetch(config.postChannelId);
            if (!channel) return;

            const embed = new EmbedBuilder()
                .setColor('#5865F2')
                .setTitle('☀️ Novas Tarefas Diárias Disponíveis!')
                .setDescription('Sua lista de tarefas foi atualizada. Complete-as para ganhar pontos!\n\nUse `/todo` para ver suas tarefas de hoje.')
                .setTimestamp();
            
            await channel.send({ embeds: [embed] });
            console.log(`[CRON] Mensagem diária enviada para o canal ${channel.id}`);

        } catch (error) {
            console.error('Erro ao enviar mensagem diária:', error);
        }
    }
}

// Lógica de completar tarefa (chamada pelo interactionCreate)
async function handleTaskCompletion(interaction, taskId) {
    const users = db.read('users');
    const tasks = db.read('tasks');
    const userId = interaction.user.id;
    const today = new Date().toISOString().split('T')[0];

    if (!users[userId] || !users[userId].isParticipant) {
        return interaction.reply({ content: 'Você precisa estar participando do desafio. Use `/participar`.', ephemeral: true });
    }

    const user = users[userId];
    const task = tasks.find(t => t.id === taskId);

    if (!task) {
        return interaction.reply({ content: 'Tarefa não encontrada.', ephemeral: true });
    }
    
    // Garante que o objeto daily exista e seja de hoje
    if (!user.daily || user.daily.date !== today) {
         user.daily = { date: today, completed: [] };
    }

    if (user.daily.completed.includes(taskId)) {
        return interaction.reply({ content: 'Você já completou esta tarefa hoje!', ephemeral: true });
    }

    // Sucesso!
    user.daily.completed.push(taskId);
    user.points = (user.points || 0) + task.points;
    db.write('users', users);

    await interaction.reply({ 
        content: `🎉 Você completou a tarefa "**${task.text}**" e ganhou **${task.points} pontos**!\nSeu total é: ${user.points} pontos.`,
        ephemeral: true 
    });

    // Atualiza a mensagem original (o /todo) desabilitando o botão
    const newRow = ActionRowBuilder.from(interaction.message.components[0]);
    const buttonIndex = newRow.components.findIndex(b => b.customId === `complete_task:${taskId}`);
    
    if (buttonIndex > -1) {
        newRow.components[buttonIndex]
            .setDisabled(true)
            .setLabel(`Completo (+${task.points})`)
            .setStyle(ButtonStyle.Success);
            
        await interaction.message.edit({ components: [newRow] });
    }
}

module.exports = { TaskScheduler, handleTaskCompletion };