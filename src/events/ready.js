// src/events/ready.js
const { Events } = require('discord.js');

module.exports = {
    name: Events.ClientReady,
    once: true,
    execute(client) {
        console.log(`Pronto! Logado como ${client.user.tag}`);
        
        // Inicia o agendador de tarefas diárias
        client.taskScheduler.start();
        console.log('[AGENDADOR] Agendador de tarefas diárias iniciado.');
    },
};