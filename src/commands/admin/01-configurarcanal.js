const { SlashCommandBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');
const db = require('../../lib/db');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('configurarcanal')
        .setDescription('Define o canal para postar as mensagens diárias.')
        .addChannelOption(option =>
            option.setName('canal')
                .setDescription('O canal de texto para onde as mensagens serão enviadas')
                .addChannelTypes(ChannelType.GuildText)
                .setRequired(true))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    async execute(interaction) {
        const channel = interaction.options.getChannel('canal');
        
        const config = db.read('config');
        config.postChannelId = channel.id;
        db.write('config', config);

        await interaction.reply({ content: `Canal de postagens definido para ${channel}!`, ephemeral: true });
    },
};