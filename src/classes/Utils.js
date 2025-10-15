// src/classes/Utils.js

class Utils {
    /**
     * Formata um valor em milissegundos para uma string de tempo legível (Xd Xh Xm Xs).
     * @param {number} ms - Tempo em milissegundos.
     * @returns {string} Tempo formatado.
     */
    static formatTime(ms) {
        if (ms === null || ms < 0) return "0s";
        
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        const s = seconds % 60;
        const m = minutes % 60;
        const h = hours % 24;

        let parts = [];
        if (days > 0) parts.push(`${days}d`);
        if (h > 0) parts.push(`${h}h`);
        if (m > 0) parts.push(`${m}m`);
        if (s > 0 || parts.length === 0) parts.push(`${s}s`);
        
        return parts.join(' ');
    }

    /**
     * Encontra um membro no servidor por menção, ID ou nome/apelido.
     * @param {import('discord.js').Guild} guild - O objeto Guild.
     * @param {string} argument - Argumento de busca.
     * @returns {Promise<import('discord.js').GuildMember | null>} O membro encontrado.
     */
    static async findMember(guild, argument) {
        if (!argument) return null;
        const mentionMatch = argument.match(/<@!?(\d+)>/);
        
        // 1. Busca por Menção ou ID
        if (mentionMatch) {
            const userId = mentionMatch[1];
            return guild.members.fetch(userId).catch(() => null);
        }
        
        if (argument.length >= 17 && !isNaN(argument)) {
            return guild.members.fetch(argument).catch(() => null);
        }

        // 2. Busca por Nome/Apelido
        try {
            await guild.members.fetch(); // Garante que o cache está populado (se necessário)
            const members = guild.members.cache;
            const searchNameLower = argument.toLowerCase(); 
            
            return members.find(member => 
                member.displayName.toLowerCase().includes(searchNameLower) || 
                member.user.username.toLowerCase().includes(searchNameLower)
            );
        } catch (e) {
            console.error("Erro ao buscar membro:", e);
            return null;
        }
    }
}

module.exports = Utils;