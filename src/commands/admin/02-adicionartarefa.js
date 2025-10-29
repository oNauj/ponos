const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('../../lib/db');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('adicionartarefa')
        .setDescription('Adiciona uma nova tarefa diária configurável.')
        .addStringOption(option =>
            option.setName('id')
                .setDescription('Um ID único para a tarefa (ex: beber_agua)')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('texto')
                .setDescription('A descrição da tarefa (ex: Beber 2L de água)')
                .setRequired(true))
        .addIntegerOption(option =>
            option.setName('pontos')
                .setDescription('Quantos pontos esta tarefa vale')
                .setRequired(true))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    async execute(interaction) {
        const taskId = interaction.options.getString('id');
        const taskText = interaction.options.getString('texto');
        const taskPoints = interaction.options.getInteger('pontos');

        const tasks = db.read('tasks');

        if (tasks.find(t => t.id === taskId)) {
            return interaction.reply({ content: `Erro: Já existe uma tarefa com o ID \`${taskId}\`.`, ephemeral: true });
        }

        const newTask = {
            id: taskId,
            text: taskText,
            points: taskPoints
        };
        
        tasks.push(newTask);
        db.write('tasks', tasks);

        await interaction.reply({ content: `Tarefa \`${taskText}\` (ID: ${taskId}) adicionada valendo ${taskPoints} pontos!`, ephemeral: true });
    },
};
// Crie também um /removertarefa para complementar