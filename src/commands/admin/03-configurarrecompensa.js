const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('../../lib/db'); // 🚨 Certifique-se de que este caminho está correto

module.exports = {
    // A propriedade 'data' define o comando de barra e seus argumentos
    data: new SlashCommandBuilder()
        .setName('configurarrecompensa')
        .setDescription('Adiciona, remove ou lista recompensas do sistema de pontos.')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(subcommand =>
            subcommand
                .setName('adicionar')
                .setDescription('Adiciona uma nova recompensa ao catálogo.')
                .addStringOption(option =>
                    option.setName('id')
                        .setDescription('ID único da recompensa (Ex: cargo_vip)')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('nome')
                        .setDescription('Nome de exibição da recompensa (Ex: Cargo VIP por 30 dias)')
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('custo')
                        .setDescription('O custo em pontos para resgatar esta recompensa.')
                        .setRequired(true)
                        .setMinValue(1)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('remover')
                .setDescription('Remove uma recompensa existente pelo ID.')
                .addStringOption(option =>
                    option.setName('id')
                        .setDescription('O ID da recompensa a ser removida.')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('listar')
                .setDescription('Lista todas as recompensas configuradas.')),

    // A função 'execute' lida com a execução do comando
    async execute(interaction) {
        const subcommand = interaction.options.getSubcommand();
        const rewards = db.read('rewards');

        if (subcommand === 'adicionar') {
            const id = interaction.options.getString('id').toLowerCase().replace(/\s/g, '_');
            const nome = interaction.options.getString('nome');
            const custo = interaction.options.getInteger('custo');

            if (rewards.find(r => r.id === id)) {
                return interaction.reply({ content: `❌ Já existe uma recompensa com o ID \`${id}\`.`, ephemeral: true });
            }

            const newReward = { id, nome, custo };
            rewards.push(newReward);
            db.write('rewards', rewards);

            return interaction.reply({ 
                content: `✅ Recompensa **"${nome}"** (ID: \`${id}\`) adicionada com sucesso! Custo: **${custo} pontos**.\n\nUse \`/resgatar ${id}\` para resgatar.`, 
                ephemeral: true 
            });
        }
        
        if (subcommand === 'remover') {
            const id = interaction.options.getString('id').toLowerCase().replace(/\s/g, '_');
            const initialLength = rewards.length;
            
            const filteredRewards = rewards.filter(r => r.id !== id);
            
            if (filteredRewards.length === initialLength) {
                return interaction.reply({ content: `❌ Recompensa com o ID \`${id}\` não encontrada.`, ephemeral: true });
            }
            
            db.write('rewards', filteredRewards);
            return interaction.reply({ content: `✅ Recompensa com o ID \`${id}\` removida com sucesso.`, ephemeral: true });
        }

        if (subcommand === 'listar') {
            if (rewards.length === 0) {
                return interaction.reply({ content: 'Não há recompensas configuradas no catálogo.', ephemeral: true });
            }

            let listContent = '🏆 **CATÁLOGO DE RECOMPENSAS** 🏆\n\n';
            rewards.forEach(r => {
                listContent += `• **${r.nome}**\n`;
                listContent += `  └ ID: \`${r.id}\` | Custo: **${r.custo} pontos**\n`;
            });

            return interaction.reply({ content: listContent, ephemeral: true });
        }

        return interaction.reply({ content: 'Subcomando inválido.', ephemeral: true });
    },
};