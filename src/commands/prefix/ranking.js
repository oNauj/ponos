const Utils = require('../../classes/Utils');
const fs = require('fs');

module.exports = {
    name: 'ranking',
    async execute(message, args, client) {
        const logManager = client.logManager;
        const questionsLog = logManager.questionsLog;
        const voiceTimeLog = logManager.voiceTimeLog;

        if (args.length > 0) {
            const targetArgument = args.join(' ');
            const targetMember = await Utils.findMember(message.guild, targetArgument);
            if (!targetMember) return message.reply(`❌ Não consegui encontrar o usuário **${targetArgument}** neste servidor.`);

            const targetUserId = targetMember.id;
            const targetUsername = targetMember.displayName;
            const voiceData = voiceTimeLog[targetUserId] || { totalScreenTimeMs: 0, totalVoiceTimeMs: 0 };

            let detailMessage = `📚 **HISTÓRICO DE ${targetUsername.toUpperCase()}**:\n\n`;
            detailMessage += `**⏱️ Tempo Total em Voz:** ${Utils.formatTime(voiceData.totalVoiceTimeMs)}\n`;
            detailMessage += `**💻 Tempo Total Compartilhando Tela:** ${Utils.formatTime(voiceData.totalScreenTimeMs)}\n`;

            const userHistory = questionsLog.filter(log => log.userId === targetUserId);
            const userCategoryCounts = userHistory.reduce((acc, log) => { const cat = log.categoryName || 'Não Classificado'; acc[cat] = (acc[cat] || 0) + 1; return acc; }, {});

            detailMessage += `\n--- QUESTÕES REGISTRADAS (${userHistory.length} Total) ---\n`;
            if (userHistory.length > 0) {
                const categorySummary = Object.entries(userCategoryCounts).map(([catName, count]) => `**${catName}**: ${count}`).join(' | ');
                detailMessage += `${categorySummary}\n\n`;

                const filesToSend = [];
                let missingFilesCount = 0;

                userHistory.sort((a, b) => a.questionNumber - b.questionNumber).forEach((question, index) => {
                    const filePath = question.attachmentUrl;
                    let fileStatus = 'Disponível';
                    if (index < 10 && filePath) {
                        if (fs.existsSync(filePath)) filesToSend.push(filePath);
                        else { missingFilesCount++; fileStatus = 'ARQUIVO PERDIDO (Ignorado)'; }
                    } else if (!filePath) fileStatus = 'URL AUSENTE';
                    detailMessage += `• **[Questão ${question.questionNumber}]** Status: ${fileStatus}\n`;
                });

                if (missingFilesCount > 0) detailMessage += `\n⚠️ **ATENÇÃO:** ${missingFilesCount} arquivo(s) foram ignorados pois não foram encontrados.`;

                const sendOptions = { content: detailMessage, files: filesToSend.length > 0 ? filesToSend : [] };
                return message.channel.send(sendOptions);
            } else {
                detailMessage += 'Nenhuma questão registrada.\n';
                return message.channel.send({ content: detailMessage });
            }
        }

        // Ranking geral
        const countsMap = questionsLog.reduce((acc, log) => {
            acc[log.userId] = (acc[log.userId] || { total: 0, categories: {} });
            acc[log.userId].total++;
            const cat = log.categoryName || 'Não Classificado';
            acc[log.userId].categories[cat] = (acc[log.userId].categories[cat] || 0) + 1;
            return acc;
        }, {});

        const rankingArray = Object.entries(countsMap);
        rankingArray.sort(([, a], [, b]) => b.total - a.total);

        if (rankingArray.length === 0 && Object.keys(voiceTimeLog).length === 0) {
            return message.channel.send({ content: 'Nenhum dado registrado ainda!' });
        }

        let rankingMessage = '🏆 **PLACAR GERAL DE QUESTÕES** 🏆\n\n';
        for (let i = 0; i < rankingArray.length; i++) {
            const [userId, data] = rankingArray[i];
            let member = message.guild.members.cache.get(userId);
            if (!member) { try { member = await message.guild.members.fetch(userId); } catch (e) { console.error(e); } }
            const userName = member ? member.displayName : `Usuário Desconhecido (ID: ${userId})`;
            const categorySummary = Object.entries(data.categories).map(([catName, count]) => `${catName.split(' ')[0]}: ${count}`).join(' | ');
            rankingMessage += `**#${i + 1}** - **${userName}**: ${data.total} questões (${categorySummary})\n`;
        }

        if (Object.keys(voiceTimeLog).length > 0) {
            rankingMessage += '\n--- RANKING DE TEMPO DE TELA ---\n';
            const screenRanking = Object.entries(voiceTimeLog).filter(([, data]) => data.totalScreenTimeMs > 0).sort(([, a], [, b]) => b.totalScreenTimeMs - a.totalScreenTimeMs);
            if (screenRanking.length > 0) {
                for (let i = 0; i < screenRanking.length; i++) {
                    const [userId, data] = screenRanking[i];
                    let member = message.guild.members.cache.get(userId);
                    if (!member) { try { member = await message.guild.members.fetch(userId); } catch (e) { console.error(e); } }
                    const userName = member ? member.displayName : `Usuário Desconhecido (ID: ${userId})`;
                    rankingMessage += `**#${i + 1}** - **${userName}**: ${Utils.formatTime(data.totalScreenTimeMs)}\n`;
                }
            } else rankingMessage += 'Nenhum tempo de tela registrado.\n';
        }

        return message.channel.send({ content: rankingMessage });
    }
};
