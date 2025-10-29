// src/events/interactionCreate.js
const { Events } = require('discord.js');
const db = require('../lib/db');
const { handleTaskCompletion } = require('../services/TaskScheduler'); // Importa lógica

module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction, client) {
        
        // Lida com Comandos de Barra (/)
        if (interaction.isChatInputCommand()) {
            const command = client.commands.get(interaction.commandName);
            if (!command) return;

            try {
                await command.execute(interaction, client);
            } catch (error) {
                console.error(error);
                await interaction.reply({ content: 'Ocorreu um erro ao executar este comando!', ephemeral: true });
            }
        }
        
        // Lida com Botões
        if (interaction.isButton()) {
            const [action, ...args] = interaction.customId.split(':');

            // Se for um botão de completar tarefa
            if (action === 'complete_task') {
                const taskId = args[0];
                await handleTaskCompletion(interaction, taskId);
            }

            // Você pode adicionar mais handlers de botões aqui (ex: resgatar recompensa)
        }
    },
};