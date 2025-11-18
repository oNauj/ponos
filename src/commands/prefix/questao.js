const fs = require('fs');

module.exports = {
    name: 'questao',
    async execute(message, args, client) {
        const attachment = message.attachments.first();
        const categoryArg = args[0] ? args[0].toLowerCase() : null;
        const logManager = client.logManager;

        if (!attachment) return message.reply('❌ Você precisa enviar uma **imagem** junto com o comando **!questao**!');
        if (!categoryArg || !logManager.VALID_CATEGORIES.includes(categoryArg)) {
            return message.reply('❌ Categoria inválida ou não fornecida. Use: `!q f`, `!q q`, ou `!q m`.');
        }

        const categoryName = logManager.CATEGORY_MAP[categoryArg];
        const nextQuestionNumber = logManager.questionsLog.filter(log => log.userId === message.author.id).length + 1;

        const processingMsg = await message.channel.send('🔄 Processando e salvando imagem localmente...');

        try {
            const localPath = await client.fileUploader.downloadAndSave(attachment, categoryArg, nextQuestionNumber);
            await processingMsg.delete();
            if (!localPath) return message.reply('⚠️ Questão não registrada. Falha ao salvar a imagem localmente.');

            const newEntry = {
                userId: message.author.id,
                username: message.author.tag,
                questionNumber: nextQuestionNumber,
                attachmentUrl: localPath,
                category: categoryArg,
                categoryName: categoryName,
                timestamp: new Date().toISOString(),
            };

            logManager.questionsLog.push(newEntry);
            logManager.saveQuestionsLog();

            const responseContent = `✅ **Questão ${nextQuestionNumber} (${categoryName})** registrada por <@${message.author.id}>. (Salvamento Local)`;
            const sendOptions = { content: responseContent, files: [localPath] };
            await message.channel.send(sendOptions);
        } catch (e) {
            await processingMsg.delete();
            console.error('Erro no comando !questao:', e);
            return message.reply(`❌ Ocorreu um erro ao processar a questão. Tente novamente.`);
        }
    }
};
