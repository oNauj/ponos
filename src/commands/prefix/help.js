module.exports = {
    name: 'help',
    async execute(message, args) {
        const helpMessage =
            '📋 **LISTA DE COMANDOS DO BOT**\n\n' +
            '**⚙️ Configuração (Admin)**\n' +
            '• **!ciclo criar MÓDULO 1: cont1, cont2 | MÓDULO 2: cont3, ...**\n' +
            '  → Define o cronograma em ciclos **M.N** e **reseta o progresso** (somente Administradores).\n\n' +
            '**🎯 Desafio Diário (To-Do Gamificado)**\n' +
            '  → Use comandos de barra (/ ) para as interações principais.\n\n' +
            '**🗓️ Gerenciamento de Cronograma (Ciclos M.N)**\n' +
            '• **!cronograma** / **!c** [M.N]\n' +
            '  → Exibe seu progresso e os próximos ciclos.\n' +
            '• **!cumpri** / **!done <M.N>**\n' +
            '  → Marca o próximo ciclo na sequência como **COMPLETO**.\n' +
            '• **!cicloscompletos** / **!cc**\n' +
            '  → Lista todos os ciclos que você já concluiu.\n\n' +
            '**✅ Registro de Questões**\n' +
            '• **!questao** / **!q <categoria>** (anexe uma imagem)\n\n' +
            '**🏆 Ranking**\n' +
            '• **!ranking** / **!r**\n';

        return message.channel.send({ content: helpMessage });
    }
};
